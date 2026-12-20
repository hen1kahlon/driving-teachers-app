import { createHmac, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const URL = process.env.SUPABASE_URL ?? "http://127.0.0.1:54321";
export const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
export const SECRET = process.env.SUPABASE_SECRET_KEY ?? "sb_secret_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz";

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const service = () => createClient(URL, SECRET, opts);
export const anon = () => createClient(URL, PUBLISHABLE, opts);

export function testEmail(tag: string) {
  return `t-${tag}-${randomBytes(4).toString("hex")}@example.com`;
}

export async function allowEmails(emails: string[]) {
  const svc = service();
  const { data } = await svc.from("app_settings").select("value").eq("key", "test_signup_allowlist").single();
  const list = new Set([...(data!.value as string[]), ...emails]);
  await svc.from("app_settings").update({ value: [...list] }).eq("key", "test_signup_allowlist");
}

export async function signUp(email: string, password = "Passw0rd!x"): Promise<{ client: SupabaseClient; id: string }> {
  const client = anon();
  const { data, error } = await client.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error("no user");
  if (!data.session) await client.auth.signInWithPassword({ email, password });
  return { client, id: data.user.id };
}

export async function deleteUsers(ids: string[]) {
  const svc = service();
  for (const id of ids) await svc.auth.admin.deleteUser(id);
}

/** RFC 6238 TOTP, so tests can complete two-factor sign-in for the admin. */
export function totp(base32Secret: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of base32Secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const h = createHmac("sha1", bytes).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
  return code;
}
