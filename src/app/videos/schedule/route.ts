import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createServiceClient } from "@/lib/supabase/server";

/** Schedules an approved video on the chosen accounts. Nothing is sent now; the scheduler sends at the chosen time. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const b = (await request.json().catch(() => null)) as { videoId?: unknown; accountIds?: unknown; caption?: unknown; at?: unknown; consent?: unknown } | null;
  const caption = typeof b?.caption === "string" ? b.caption.trim().slice(0, 2200) : "";
  const at = typeof b?.at === "string" ? new Date(b.at) : null;
  const ids = Array.isArray(b?.accountIds) ? (b!.accountIds as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 8) : [];
  if (!at || Number.isNaN(at.getTime()) || at.getTime() < Date.now() - 60_000) return NextResponse.json({ error: "bad_time" }, { status: 400 });
  if (at.getTime() > Date.now() + 90 * 86_400_000) return NextResponse.json({ error: "too_far" }, { status: 400 });
  if (!ids.length) return NextResponse.json({ error: "no_accounts" }, { status: 400 });
  const svc = createServiceClient();
  // One database function does every check and the write together, under a lock per teacher (no race between simultaneous requests).
  const { data, error } = await svc.rpc("schedule_posts", {
    p_teacher: who.teacherId,
    p_video: typeof b?.videoId === "string" ? b.videoId : "00000000-0000-0000-0000-000000000000",
    p_accounts: ids,
    p_caption: caption,
    p_at: at.toISOString(),
    p_consent: b?.consent === true,
  });
  if (error || !data) return NextResponse.json({ error: "failed" }, { status: 500 });
  const res = data as { ok?: boolean; error?: string; inserted?: number };
  if (res.ok) return NextResponse.json({ ok: true, count: res.inserted ?? 0 });
  const status = res.error === "plan_inactive" || res.error === "plan_limit_posts" ? 402 : res.error === "not_found" ? 404 : res.error === "not_approved" ? 409 : 400;
  return NextResponse.json({ error: res.error ?? "failed" }, { status });
}
