import type { SupabaseClient } from "@supabase/supabase-js";
import { monthStart, type PlanLimits, type Used } from "./rules";

export type PlanState = { active: boolean; planId: string; planName: string; limits: PlanLimits; used: Used };

/** Reads the teacher's package and this month's use. Pass a server-side (service) client. */
export async function planState(db: SupabaseClient, teacherId: string, now: Date = new Date(), excludeVideoId?: string): Promise<PlanState | null> {
  // An unread number must not look like "nothing used" or "no plan", so every read error is thrown.
  const { data: sub, error: e1 } = await db.from("subscriptions").select("status, plan_id").eq("user_id", teacherId).maybeSingle();
  if (e1) throw new Error("plan_read_failed");
  if (!sub) return null;
  const { data: plan, error: e2 } = await db.from("plans").select("id, name_he, edit_minutes, posts").eq("id", sub.plan_id).maybeSingle();
  if (e2) throw new Error("plan_read_failed");
  if (!plan) return null;
  const since = monthStart(now).toISOString();
  let vq = db.from("videos").select("duration_seconds").eq("teacher_id", teacherId).gte("created_at", since).not("duration_seconds", "is", null);
  if (excludeVideoId) vq = vq.neq("id", excludeVideoId);
  const [{ data: vids, error: e3 }, { count, error: e4 }] = await Promise.all([
    vq,
    db.from("video_posts").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId).gte("created_at", since).not("status", "in", "(cancelled,failed)"),
  ]);
  if (e3 || e4) throw new Error("plan_read_failed");
  const editSeconds = (vids ?? []).reduce((a, v) => a + Number(v.duration_seconds ?? 0), 0);
  return {
    active: sub.status !== "canceled",
    planId: plan.id,
    planName: plan.name_he,
    limits: { editMinutes: plan.edit_minutes, posts: plan.posts },
    used: { editSeconds, posts: count ?? 0 },
  };
}
