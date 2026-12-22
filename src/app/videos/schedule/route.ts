import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { checkPosts } from "@/lib/plans/rules";
import { planState } from "@/lib/plans/usage";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/** Schedules an approved video on the chosen accounts. Nothing is sent now; the scheduler sends at the chosen time. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const b = (await request.json().catch(() => null)) as { videoId?: unknown; accountIds?: unknown; caption?: unknown; at?: unknown } | null;
  const caption = typeof b?.caption === "string" ? b.caption.trim().slice(0, 2200) : "";
  const at = typeof b?.at === "string" ? new Date(b.at) : null;
  const ids = Array.isArray(b?.accountIds) ? (b!.accountIds as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 8) : [];
  if (!at || Number.isNaN(at.getTime()) || at.getTime() < Date.now() - 60_000) return NextResponse.json({ error: "bad_time" }, { status: 400 });
  if (at.getTime() > Date.now() + 90 * 86_400_000) return NextResponse.json({ error: "too_far" }, { status: 400 });
  if (!ids.length) return NextResponse.json({ error: "no_accounts" }, { status: 400 });
  const supabase = await createClient(); // Row Level Security: only this teacher's rows are visible
  const [{ data: video }, { data: accounts }] = await Promise.all([
    supabase.from("videos").select("id, status").eq("id", typeof b?.videoId === "string" ? b.videoId : "").maybeSingle(),
    supabase.from("social_accounts").select("id, status").in("id", ids),
  ]);
  if (!video) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (video.status !== "approved") return NextResponse.json({ error: "not_approved" }, { status: 409 });
  const ok = (accounts ?? []).filter((a) => a.status === "active");
  if (!ok.length) return NextResponse.json({ error: "no_accounts" }, { status: 400 });
  const svc = createServiceClient();
  const plan = await planState(svc, who.teacherId);
  if (!plan || !plan.active) return NextResponse.json({ error: "plan_inactive" }, { status: 402 });
  const over = checkPosts(plan.limits, plan.used, ok.length);
  if (over) return NextResponse.json({ error: over }, { status: 402 });
  const { error } = await svc.from("video_posts").insert(
    ok.map((a) => ({ teacher_id: who.teacherId, video_id: video.id, account_id: a.id, caption, scheduled_at: at.toISOString() })),
  );
  return error ? NextResponse.json({ error: "failed" }, { status: 500 }) : NextResponse.json({ ok: true, count: ok.length });
}
