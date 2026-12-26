import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DecryptCommand, EncryptCommand } from "@aws-sdk/client-kms";
import { generateDataKey } from "@/lib/crypto/envelope";
import { AwsKmsKeyProvider, EnvKeyProvider } from "@/lib/crypto/key-provider";
import { rewrapKeys } from "@/lib/crypto/rewrap";
import { fakeRest } from "./fake-rest";

const env = { KMS_KEY_ARN: "arn:aws:kms:il-central-1:111122223333:key/abc", KMS_ACCESS_KEY_ID: "id", KMS_SECRET_ACCESS_KEY: "secret" };
/** Stands in for AWS: turns the bytes over, and like AWS refuses a different context. */
function fakeKms(opts: { fail?: (n: number) => boolean } = {}) {
  let n = 0;
  const contexts: unknown[] = [];
  const flip = (b: Uint8Array) => Uint8Array.from(b, (x) => x ^ 0xff);
  const send = async (cmd: unknown) => {
    if (opts.fail?.(++n)) throw new Error("AccessDeniedException");
    if (cmd instanceof EncryptCommand) { contexts.push(cmd.input.EncryptionContext); return { CiphertextBlob: flip(cmd.input.Plaintext as Uint8Array) }; }
    if (cmd instanceof DecryptCommand) { contexts.push(cmd.input.EncryptionContext); return { Plaintext: flip(cmd.input.CiphertextBlob as Uint8Array) }; }
    throw new Error("unexpected");
  };
  return { provider: new AwsKmsKeyProvider(env, { send } as never), contexts };
}
const old = new EnvKeyProvider(randomBytes(32).toString("base64"), { realTeachersOpen: false });

describe("AWS KMS", () => {
  it("wraps and opens a key, always with the same purpose", async () => {
    const { provider, contexts } = fakeKms();
    const key = generateDataKey(), wrapped = await provider.wrap(key);
    expect(wrapped).toMatch(/^kms1:/);
    expect(wrapped).not.toContain(key.toString("base64"));
    expect((await provider.unwrap(wrapped)).equals(key)).toBe(true);
    expect(contexts).toEqual([{ purpose: "teacher-data-key" }, { purpose: "teacher-data-key" }]);
  });
  it("refuses a missing setting, a key outside Tel Aviv, and a value of the old kind", async () => {
    expect(() => new AwsKmsKeyProvider({ ...env, KMS_SECRET_ACCESS_KEY: "" })).toThrow(/must be set/);
    expect(() => new AwsKmsKeyProvider({ ...env, KMS_KEY_ARN: env.KMS_KEY_ARN.replace("il-central-1", "eu-central-1") })).toThrow(/Tel Aviv/);
    await expect(fakeKms().provider.unwrap(await old.wrap(generateDataKey()))).rejects.toThrow();
  });
});

describe("moving the teachers' keys", () => {
  const rows = async (keys: Buffer[]) => Promise.all(keys.map(async (k, i) => ({ id: i, user_id: `t${i}`, wrapped_key: await old.wrap(k), key_provider: "env" })));

  it("changes the wrapping and not the keys, and has nothing to do the second time", async () => {
    const keys = [generateDataKey(), generateDataKey(), generateDataKey()], table = await rows(keys);
    const { db } = fakeRest(table), { provider } = fakeKms();
    expect(await rewrapKeys(db, old, provider)).toEqual({ moved: 3, failed: 0 });
    for (const [i, r] of table.entries()) {
      expect(r.key_provider).toBe("aws-kms");
      expect((await provider.unwrap(r.wrapped_key)).equals(keys[i])).toBe(true);
    }
    expect(await rewrapKeys(db, old, provider)).toEqual({ moved: 0, failed: 0 });
  });

  it("a key that failed stays exactly as it was, and the others move", async () => {
    const keys = [generateDataKey(), generateDataKey()], table = await rows(keys), before = table[0].wrapped_key;
    const { db } = fakeRest(table);
    expect(await rewrapKeys(db, old, fakeKms({ fail: (n) => n === 1 }).provider)).toEqual({ moved: 1, failed: 1 });
    expect([table[0].wrapped_key, table[0].key_provider]).toEqual([before, "env"]);
    expect(table[1].key_provider).toBe("aws-kms");
  });
});
