import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decryptWithKey, encryptWithKey, generateDataKey } from "@/lib/crypto/envelope";
import { AwsKmsKeyProvider, EnvKeyProvider, keyProviderFromEnv } from "@/lib/crypto/key-provider";

const ctx = { teacherId: "11111111-1111-4111-8111-111111111111", field: "national_id" };

describe("envelope encryption", () => {
  it("round-trips and never contains the plain value", () => {
    const key = generateDataKey();
    const enc = encryptWithKey(key, "039337423", ctx);
    expect(enc.startsWith("v1:")).toBe(true);
    expect(enc).not.toContain("039337423");
    expect(decryptWithKey(key, enc, ctx)).toBe("039337423");
  });

  it("uses a fresh IV every time", () => {
    const key = generateDataKey();
    expect(encryptWithKey(key, "x", ctx)).not.toBe(encryptWithKey(key, "x", ctx));
  });

  it("fails when the ciphertext is moved to another teacher or field", () => {
    const key = generateDataKey();
    const enc = encryptWithKey(key, "039337423", ctx);
    expect(() => decryptWithKey(key, enc, { ...ctx, teacherId: "22222222-2222-4222-8222-222222222222" })).toThrow();
    expect(() => decryptWithKey(key, enc, { ...ctx, field: "accountant_email" })).toThrow();
  });

  it("fails with the wrong key", () => {
    const enc = encryptWithKey(generateDataKey(), "secret", ctx);
    expect(() => decryptWithKey(generateDataKey(), enc, ctx)).toThrow();
  });
});

describe("key providers", () => {
  const master = randomBytes(32).toString("base64");

  it("env provider wraps and unwraps a data key", async () => {
    const p = new EnvKeyProvider(master, { realTeachersOpen: false });
    const dek = generateDataKey();
    const wrapped = await p.wrap(dek);
    expect(wrapped).not.toContain(dek.toString("base64"));
    expect((await p.unwrap(wrapped)).equals(dek)).toBe(true);
  });

  it("env provider refuses to run once real teachers are open", () => {
    expect(() => new EnvKeyProvider(master, { realTeachersOpen: true })).toThrow(/KMS/);
  });

  it("env provider refuses a short or missing master key", () => {
    expect(() => new EnvKeyProvider(undefined, { realTeachersOpen: false })).toThrow();
    expect(() => new EnvKeyProvider(randomBytes(16).toString("base64"), { realTeachersOpen: false })).toThrow();
  });

  it("AWS KMS provider is an explicit open task, not a silent fallback", async () => {
    await expect(new AwsKmsKeyProvider().wrap()).rejects.toThrow(/open task/);
    expect(keyProviderFromEnv({ ENCRYPTION_KEY_PROVIDER: "aws-kms" } as unknown as NodeJS.ProcessEnv, { realTeachersOpen: false }).name).toBe("aws-kms");
  });
});
