import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createServiceClient } from "@/lib/supabase/server";

/** Disconnects one of the signed-in teacher's accounts: waiting posts are cancelled and the token is destroyed. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const b = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof b?.id === "string" ? b.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data, error } = await createServiceClient().rpc("disconnect_social_account", { p_teacher: who.teacherId, p_account: id });
  if (error || !data) return NextResponse.json({ error: "failed" }, { status: 500 });
  const res = data as { ok?: boolean; error?: string; cancelled?: number };
  return res.ok ? NextResponse.json({ ok: true, cancelled: res.cancelled ?? 0 }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}
