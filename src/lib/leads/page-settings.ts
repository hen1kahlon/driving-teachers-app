import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Saves the teacher's inquiry page. Update first, insert only when there is no row yet: teachers may not write the
 * teacher_id column of an existing row, and an upsert tries to, so the database refused it every time.
 */
export async function saveLeadPage(supabase: SupabaseClient, teacherId: string, s: { enabled: boolean; retentionDays: number }): Promise<boolean> {
  const row = { enabled: s.enabled, retention_days: s.retentionDays };
  const upd = await supabase.from("lead_pages").update(row).eq("teacher_id", teacherId).select("teacher_id");
  if (upd.error) return false;
  if (upd.data.length) return true;
  const ins = await supabase.from("lead_pages").insert({ teacher_id: teacherId, ...row });
  if (!ins.error) return true;
  if (ins.error.code !== "23505") return false;
  // Two taps at once: the other one just created the row.
  const again = await supabase.from("lead_pages").update(row).eq("teacher_id", teacherId).select("teacher_id");
  return !again.error && again.data.length === 1;
}
