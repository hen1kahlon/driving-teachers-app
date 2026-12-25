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

const BEAT_MS = 60_000;
const LOST_MS = 15 * 60_000;

/** Runs a job and marks the video as alive once a minute (`updated_at`), so a long edit is not taken for a lost one. */
export async function withHeartbeat<T>(db: SupabaseClient, id: string, status: string, job: () => Promise<T>): Promise<T> {
  // Only while the video is still in this status: a late beat never undoes the result.
  const beat = () => void db.from("videos").update({ status }).eq("id", id).eq("status", status).then(() => undefined, () => undefined);
  const timer = setInterval(beat, BEAT_MS);
  try { return await job(); } finally { clearInterval(timer); }
}

/**
 * Videos whose worker stopped in the middle (crash, restart, power): no sign of life for 15 minutes.
 * They become "failed", so the teacher gets the usual "try again", and the minutes go back.
 * They do not return to the queue alone: a file that crashes the worker would crash it again and again.
 */
export async function failLostJobs(db: SupabaseClient, now = Date.now()): Promise<number> {
  const { data, error } = await db.from("videos")
    .update({ status: "failed", error_code: "interrupted" })
    .in("status", ["transcribing", "rendering"])
    .lt("updated_at", new Date(now - LOST_MS).toISOString())
    .select("id");
  if (error) throw new Error("lost_jobs_failed");
  for (const v of data) await db.rpc("refund_video_minutes", { p_video: v.id });
  return data.length;
}
