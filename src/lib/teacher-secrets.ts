import "server-only";
import { decryptWithKey, encryptWithKey, generateDataKey } from "@/lib/crypto/envelope";
import { keyProviderFromEnv } from "@/lib/crypto/key-provider";
import { createServiceClient } from "@/lib/supabase/server";

export type SecretField =
  | "national_id" // the business number: dealer number, or ח.פ for a company
  | "owner_id" // the ת.ז of the person who files
  | "business_name"
  | "business_street"
  | "business_city"
  | "business_zip"
  | "tax_file"
  | "accountant_name"
  | "accountant_email";

// Per-line fields of income reports use their own context: `${field}:${lineKey}`.

async function realTeachersOpen(): Promise<boolean> {
  const svc = createServiceClient();
  const { data, error } = await svc.rpc("real_teachers_open");
  if (error) throw new Error("could not read launch gates");
  return Boolean(data);
}

/**
 * Returns the data key of the signed-in teacher, creating it on first use.
 * `teacherId` must come from the verified session, never from the request body.
 */
export async function getOrCreateDataKey(teacherId: string): Promise<Buffer> {
  const provider = keyProviderFromEnv(process.env, { realTeachersOpen: await realTeachersOpen() });
  const svc = createServiceClient();

  const { data: row, error } = await svc
    .from("teacher_keys")
    .select("wrapped_key, key_provider")
    .eq("user_id", teacherId)
    .maybeSingle();
  if (error) throw new Error("could not read teacher key");

  if (row) {
    if (row.key_provider !== provider.name) {
      throw new Error("teacher key was made by a different key provider; run the key migration");
    }
    return provider.unwrap(row.wrapped_key);
  }

  const dek = generateDataKey();
  const wrapped = await provider.wrap(dek);
  const { error: insErr } = await svc
    .from("teacher_keys")
    .insert({ user_id: teacherId, wrapped_key: wrapped, key_provider: provider.name });
  if (insErr) {
    // Another request created it first; use that one.
    const { data: again } = await svc
      .from("teacher_keys")
      .select("wrapped_key")
      .eq("user_id", teacherId)
      .single();
    if (!again) throw new Error("could not store teacher key");
    return provider.unwrap(again.wrapped_key);
  }
  return dek;
}

export async function encryptFields(
  teacherId: string,
  values: Partial<Record<SecretField, string | null | undefined>>,
): Promise<Partial<Record<SecretField, string | null>>> {
  const key = await getOrCreateDataKey(teacherId);
  const out: Partial<Record<SecretField, string | null>> = {};
  for (const [field, value] of Object.entries(values) as [SecretField, string | null | undefined][]) {
    out[field] = value ? encryptWithKey(key, value, { teacherId, field }) : null;
  }
  return out;
}

export async function decryptFields(
  teacherId: string,
  values: Partial<Record<SecretField, string | null | undefined>>,
): Promise<Partial<Record<SecretField, string | null>>> {
  const key = await getOrCreateDataKey(teacherId);
  const out: Partial<Record<SecretField, string | null>> = {};
  for (const [field, value] of Object.entries(values) as [SecretField, string | null | undefined][]) {
    out[field] = value ? decryptWithKey(key, value, { teacherId, field }) : null;
  }
  return out;
}
