import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DecryptCommand, EncryptCommand, KMSClient } from "@aws-sdk/client-kms";

/**
 * Wraps and unwraps per-teacher data keys with a master key.
 *
 * Two providers:
 *   - "env":     master key in a server-only environment variable (Vercel secret).
 *                Allowed ONLY while building with invented data.
 *   - "aws-kms": AWS KMS in il-central-1 (Tel Aviv). Mandatory before any real
 *                teacher uploads a document (gate `kms_tel_aviv` in docs/open-tasks.md).
 *                The master key never leaves AWS: it is only asked to wrap and unwrap.
 */
export interface KeyProvider {
  readonly name: "env" | "aws-kms";
  wrap(dataKey: Buffer): Promise<string>;
  unwrap(wrapped: string): Promise<Buffer>;
}

export class EnvKeyProvider implements KeyProvider {
  readonly name = "env" as const;
  private readonly masterKey: Buffer;

  constructor(masterKeyBase64: string | undefined, opts: { realTeachersOpen: boolean }) {
    if (opts.realTeachersOpen) {
      throw new Error(
        "The env key provider is for invented data only. Move to AWS KMS (open task kms_tel_aviv) before opening to real teachers.",
      );
    }
    if (!masterKeyBase64) throw new Error("ENCRYPTION_MASTER_KEY is not set");
    const key = Buffer.from(masterKeyBase64, "base64");
    if (key.length !== 32) throw new Error("ENCRYPTION_MASTER_KEY must be 32 bytes, base64-encoded");
    this.masterKey = key;
  }

  async wrap(dataKey: Buffer): Promise<string> {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.masterKey, iv);
    cipher.setAAD(Buffer.from("teacher-data-key", "utf8"));
    const ct = Buffer.concat([cipher.update(dataKey), cipher.final()]);
    return ["env1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
  }

  async unwrap(wrapped: string): Promise<Buffer> {
    const [ver, ivB64, tagB64, ctB64] = wrapped.split(":");
    if (ver !== "env1") throw new Error("wrapped key was not made by the env provider");
    const decipher = createDecipheriv("aes-256-gcm", this.masterKey, Buffer.from(ivB64, "base64"));
    decipher.setAAD(Buffer.from("teacher-data-key", "utf8"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]);
  }
}

const KMS_REGION = "il-central-1";
/** Part of every request: a value wrapped for another use cannot be opened here. */
const KMS_CONTEXT = { purpose: "teacher-data-key" };

export class AwsKmsKeyProvider implements KeyProvider {
  readonly name = "aws-kms" as const;
  private readonly keyArn: string;
  private readonly client: Pick<KMSClient, "send">;

  constructor(env: Record<string, string | undefined>, client?: Pick<KMSClient, "send">) {
    const { KMS_KEY_ARN, KMS_ACCESS_KEY_ID, KMS_SECRET_ACCESS_KEY } = env;
    if (!KMS_KEY_ARN || !KMS_ACCESS_KEY_ID || !KMS_SECRET_ACCESS_KEY) throw new Error("KMS_KEY_ARN, KMS_ACCESS_KEY_ID and KMS_SECRET_ACCESS_KEY must be set");
    if (!KMS_KEY_ARN.startsWith(`arn:aws:kms:${KMS_REGION}:`)) throw new Error("the KMS key must be in il-central-1 (Tel Aviv)");
    this.keyArn = KMS_KEY_ARN;
    this.client = client ?? new KMSClient({
      region: KMS_REGION,
      credentials: { accessKeyId: KMS_ACCESS_KEY_ID, secretAccessKey: KMS_SECRET_ACCESS_KEY },
      requestHandler: { connectionTimeout: 5_000, requestTimeout: 10_000 },
    });
  }

  async wrap(dataKey: Buffer): Promise<string> {
    const { CiphertextBlob } = await this.client.send(new EncryptCommand({ KeyId: this.keyArn, Plaintext: dataKey, EncryptionContext: KMS_CONTEXT }));
    if (!CiphertextBlob) throw new Error("kms_no_answer");
    return `kms1:${Buffer.from(CiphertextBlob).toString("base64")}`;
  }

  async unwrap(wrapped: string): Promise<Buffer> {
    if (!wrapped.startsWith("kms1:")) throw new Error("wrapped key was not made by the KMS provider");
    const { Plaintext } = await this.client.send(new DecryptCommand({ KeyId: this.keyArn, CiphertextBlob: Buffer.from(wrapped.slice(5), "base64"), EncryptionContext: KMS_CONTEXT }));
    if (!Plaintext || Plaintext.length !== 32) throw new Error("kms_no_answer");
    return Buffer.from(Plaintext);
  }
}

export function keyProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  opts: { realTeachersOpen: boolean },
): KeyProvider {
  const choice = env.ENCRYPTION_KEY_PROVIDER ?? "env";
  if (choice === "aws-kms") return new AwsKmsKeyProvider(env);
  if (choice === "env") return new EnvKeyProvider(env.ENCRYPTION_MASTER_KEY, opts);
  throw new Error(`Unknown ENCRYPTION_KEY_PROVIDER: ${choice}`);
}
