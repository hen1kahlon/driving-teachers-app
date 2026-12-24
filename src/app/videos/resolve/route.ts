import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createServiceClient } from "@/lib/supabase/server";
import { validPostLink } from "@/lib/social/postlink";

/** The teacher says what happened to a post whose outcome is unknown. The database checks the owner and the state. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const b = (await request.json().catch(() => null)) as { id?: unknown; outcome?: unknown; ref?: unknown } | null;
  const id = typeof b?.id === "string" ? b.id : "";
  const outcome = b?.outcome === "published" || b?.outcome === "not_published" ? b.outcome : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !outcome) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const ref = typeof b?.ref === "string" ? b.ref.trim().slice(0, 300) : "";
  const svc = createServiceClient();
  if (outcome === "published" && ref) {
    const { data: post } = await svc.from("video_posts").select("social_accounts(platform)").eq("id", id).eq("teacher_id", who.teacherId).maybeSingle();
    const acc = (post as { social_accounts?: { platform?: string } | { platform?: string }[] } | null)?.social_accounts;
    const platform = (Array.isArray(acc) ? acc[0]?.platform : acc?.platform) ?? "";
    if (!validPostLink(platform, ref)) return NextResponse.json({ error: "bad_ref" }, { status: 400 });
  }
  const { data } = await svc.rpc("resolve_unknown_post", { p_teacher: who.teacherId, p_post: id, p_outcome: outcome, p_ref: outcome === "published" && ref ? ref : null });
  const r = data as { ok?: boolean; error?: string } | null;
  if (r?.ok) return NextResponse.json({ ok: true });
  return NextResponse.json({ error: r?.error ?? "failed" }, { status: r?.error === "wrong_state" ? 409 : 400 });
}
