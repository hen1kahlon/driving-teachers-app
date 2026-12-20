import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Wraps and unwraps per-teacher data keys with a master key.
 *
 * Two providers:
 *   - "env":     master key in a server-only environment variable (Vercel secret).
 *                Allowed ONLY while building with invented data.
 *   - "aws-kms": AWS KMS in il-central-1 (Tel Aviv). Mandatory before any real
 *                teacher uploads a document. Not implemented yet: open task
 *                `kms_tel_aviv` in docs/open-tasks.md and in the launch_gates table.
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

export class AwsKmsKeyProvider implements KeyProvider {
  readonly name = "aws-kms" as const;
  async wrap(): Promise<string> {
    throw new Error("AWS KMS provider is an open task (kms_tel_aviv). Not implemented yet.");
  }
  async unwrap(): Promise<Buffer> {
    throw new Error("AWS KMS provider is an open task (kms_tel_aviv). Not implemented yet.");
  }
}

export function keyProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  opts: { realTeachersOpen: boolean },
): KeyProvider {
  const choice = env.ENCRYPTION_KEY_PROVIDER ?? "env";
  if (choice === "aws-kms") return new AwsKmsKeyProvider();
  if (choice === "env") return new EnvKeyProvider(env.ENCRYPTION_MASTER_KEY, opts);
  throw new Error(`Unknown ENCRYPTION_KEY_PROVIDER: ${choice}`);
}
