import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Envelope encryption for sensitive teacher fields.
 *
 * - Every teacher has a random 256-bit data key (DEK).
 * - The DEK is stored in the database only "wrapped" (encrypted) by a master key
 *   that lives outside the database (see key-provider.ts).
 * - Field values are encrypted with AES-256-GCM. The teacher id and field name are
 *   bound in as additional authenticated data, so a ciphertext copied to another
 *   teacher or another field fails to decrypt.
 *
 * Stored format: v1:<iv base64>:<tag base64>:<ciphertext base64>
 */

const VERSION = "v1";

export function generateDataKey(): Buffer {
  return randomBytes(32);
}

function aad(teacherId: string, field: string): Buffer {
  return Buffer.from(`${teacherId}|${field}`, "utf8");
}

export function encryptWithKey(
  key: Buffer,
  plaintext: string,
  context: { teacherId: string; field: string },
): string {
  if (key.length !== 32) throw new Error("data key must be 32 bytes");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(context.teacherId, context.field));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function decryptWithKey(
  key: Buffer,
  payload: string,
  context: { teacherId: string; field: string },
): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error("unsupported ciphertext format");
  const [, ivB64, tagB64, ctB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAAD(aad(context.teacherId, context.field));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
}

/**
 * Encrypts a whole file (an original report) with the teacher's key.
 * Layout: "DTA1" | iv (12) | tag (16) | ciphertext. Bound to teacher and file id.
 */
export function encryptBytes(key: Buffer, data: Uint8Array, context: { teacherId: string; field: string }): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(context.teacherId, context.field));
  const ct = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([Buffer.from("DTA1"), iv, cipher.getAuthTag(), ct]);
}

export function decryptBytes(key: Buffer, blob: Uint8Array, context: { teacherId: string; field: string }): Buffer {
  const buf = Buffer.from(blob);
  if (buf.subarray(0, 4).toString("latin1") !== "DTA1") throw new Error("unsupported file format");
  const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(4, 16));
  decipher.setAAD(aad(context.teacherId, context.field));
  decipher.setAuthTag(buf.subarray(16, 32));
  return Buffer.concat([decipher.update(buf.subarray(32)), decipher.final()]);
}
