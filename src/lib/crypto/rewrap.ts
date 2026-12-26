import type { SupabaseClient } from "@supabase/supabase-js";
import type { KeyProvider } from "./key-provider";

/**
 * Moves the teachers' keys from the old master key to the new one. Only the wrapping changes: the keys
 * themselves, and everything they encrypt, stay as they are. A key is replaced only after the new wrapping was
 * opened and gave back the same key, and only if nobody changed the row meanwhile. Safe to run again.
 */
export async function rewrapKeys(db: SupabaseClient, from: KeyProvider, to: KeyProvider): Promise<{ moved: number; failed: number }> {
  const { data, error } = await db.from("teacher_keys").select("user_id, wrapped_key").eq("key_provider", from.name).limit(500);
  if (error) throw new Error("keys_read_failed");
  let moved = 0, failed = 0;
  for (const row of data) {
    try {
      const key = await from.unwrap(row.wrapped_key);
      const wrapped = await to.wrap(key);
      if (!(await to.unwrap(wrapped)).equals(key)) throw new Error("mismatch");
      const saved = await db.from("teacher_keys").update({ wrapped_key: wrapped, key_provider: to.name }).eq("user_id", row.user_id).eq("wrapped_key", row.wrapped_key).select("user_id");
      if (saved.error || saved.data.length !== 1) throw new Error("not_saved");
      moved++;
    } catch {
      failed++; // the old wrapping is still there and still works
    }
  }
  return { moved, failed };
}
