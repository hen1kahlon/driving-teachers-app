import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { audit } from "@/lib/support/service";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * "Seen". Takes only a grant id and sets the time on the server. The teacher cannot send a value, and cannot
 * reach scopes, expiry or state through here. Only the owner of the grant can mark it, and only once.
 */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const form = await request.formData().catch(() => null);
  const id = form ? String(form.get("id") ?? "") : "";
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    const svc = createServiceClient();
    const { data } = await svc
      .from("support_grants")
      .update({ teacher_seen_at: new Date().toISOString() })
      .eq("id", id)
      .eq("teacher_id", who.teacherId)
      .not("redeemed_at", "is", null)
      .is("teacher_seen_at", null)
      .select("id")
      .maybeSingle();
    if (data) await audit("support.notice.seen", who.teacherId, who.teacherId, { grant_id: id });
  }
  const ref = request.headers.get("referer");
  let to = "/support";
  try {
    if (ref) {
      const u = new URL(ref);
      if (u.origin === new URL(request.url).origin) to = u.pathname + u.search;
    }
  } catch { /* keep default */ }
  return NextResponse.redirect(new URL(to, request.url), 303);
}
