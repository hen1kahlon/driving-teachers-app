import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Takes the video that has waited longest in `from` and moves it to `to`.
 * The row is picked first and then updated by its id: the API ignores or refuses `limit` on an update,
 * so "update ... limit 1" would mark every waiting video while only one is worked on.
 * The update still checks the old status, so two workers never take the same video.
 */
export async function claimNextVideo<T>(db: SupabaseClient, from: string, to: string, columns: string): Promise<T | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const next = await db.from("videos").select("id").eq("status", from).order("updated_at").order("id").limit(1).maybeSingle();
    if (next.error) throw new Error("queue_read_failed");
    if (!next.data) return null;
    const claimed = await db.from("videos").update({ status: to }).eq("id", next.data.id).eq("status", from).select(columns).maybeSingle();
    if (claimed.error) throw new Error("queue_claim_failed");
    if (claimed.data) return claimed.data as T;
    // Another worker took it between the two calls: try the next one.
  }
  return null;
}
