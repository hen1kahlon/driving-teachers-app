import "server-only";
import { decryptWithKey, encryptWithKey } from "@/lib/crypto/envelope";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

const ctx = (teacherId: string, kind: "access" | "refresh") => ({ teacherId, field: `social_${kind}` });

export async function sealToken(teacherId: string, kind: "access" | "refresh", value: string): Promise<string> {
  return encryptWithKey(await getOrCreateDataKey(teacherId), value, ctx(teacherId, kind));
}
export async function openToken(teacherId: string, kind: "access" | "refresh", sealed: string): Promise<string> {
  return decryptWithKey(await getOrCreateDataKey(teacherId), sealed, ctx(teacherId, kind));
}
