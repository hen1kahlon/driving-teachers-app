import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * How long a video is kept after the last thing that happened to it.
 * The database sets the dates and decides what goes (`videos_set_expiry`, `video_posts_keep_video`, `expire_videos`); this file explains them and removes the files.
 */
export const ORIGINAL_DAYS = 30;
export const EDITED_DAYS = 90;
/** At least this long after a post, also when it was planned for after the 90 days. */
export const POST_DAYS = 14;
const WEEK_MS = 7 * 86_400_000;

export type KeptVideo = { status: string; edited_path: string | null; raw_expires_at: string | null; raw_deleted_at: string | null; edited_expires_at: string | null };
export type KeptPost = { status: string };

/** The same rule as `video_in_use` in the database. */
export function inUse(posts: KeptPost[]): boolean {
  return posts.some((p) => ["queued", "publishing", "unknown"].includes(p.status));
}

/** When the teacher loses the video, or null: it is being worked on, a post still needs it, or it is already gone. */
export function goesAt(v: KeptVideo, posts: KeptPost[]): string | null {
  if (inUse(posts)) return null;
  return v.edited_path ? v.edited_expires_at : v.raw_expires_at;
}

/** Less than a week left: this is when the teacher is told on the home page. */
export function goesSoon(v: KeptVideo, posts: KeptPost[], now = Date.now()): boolean {
  const at = goesAt(v, posts);
  return at !== null && Date.parse(at) - now < WEEK_MS;
}

/** The last full day the file is here (the moment itself is the midnight that follows). */
export const lastDay = (at: string) => new Date(Date.parse(at) - 1).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" });

export function keepLines(v: KeptVideo, posts: KeptPost[]): string[] {
  if (v.status === "expired") return ["הקבצים של הסרטון נמחקו כי עבר זמן השמירה. כדי להשתמש בו שוב, מעלים אותו מחדש."];
  const at = goesAt(v, posts);
  if (!v.edited_path) return at ? [`אם הסרטון לא ייערך עד ${lastDay(at)}, הוא יימחק.`] : [];
  const lines: string[] = [];
  if (at) lines.push(`הסרטון הערוך נשמר עד ${lastDay(at)}. כדאי להוריד אותו לפני כן.`);
  else if (v.edited_expires_at) lines.push(`יש פרסום שעוד לא הסתיים, לכן הסרטון הערוך יישמר לפחות ${POST_DAYS} יום אחריו.`);
  if (v.status !== "approved") {
    if (v.raw_deleted_at) lines.push("הקובץ המקורי כבר נמחק, לכן אי אפשר לערוך מחדש.");
    else if (v.raw_expires_at) lines.push(`אפשר לערוך מחדש עד ${lastDay(v.raw_expires_at)}.`);
  }
  return lines;
}

/** Marks what is due, then removes the waiting files, including those an earlier run could not remove. */
export async function removeExpiredVideos(db: SupabaseClient, bucket: string): Promise<{ videos: number; files: number }> {
  const marked = await db.rpc("expire_videos");
  if (marked.error) throw new Error("expire_failed");
  let files = 0;
  for (let round = 0; round < 20; round++) {
    const waiting = await db.from("video_file_deletions").select("path").order("created_at").order("path").limit(50);
    if (waiting.error) throw new Error("expire_list_failed");
    const paths = waiting.data.map((r) => r.path as string);
    if (!paths.length) break;
    const removed = await db.storage.from(bucket).remove(paths);
    if (removed.error) throw new Error("expire_storage_failed"); // they stay on the list for the next run
    const done = await db.from("video_file_deletions").delete().in("path", paths);
    if (done.error) throw new Error("expire_list_failed");
    files += paths.length;
  }
  return { videos: Number(marked.data ?? 0), files };
}
