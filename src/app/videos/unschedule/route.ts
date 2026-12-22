import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const b = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const supabase = await createClient();
  const { data: post } = await supabase.from("video_posts").select("id").eq("id", typeof b?.id === "string" ? b.id : "").maybeSingle();
  if (!post) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { data } = await createServiceClient().from("video_posts").update({ status: "cancelled" }).eq("id", post.id).eq("status", "queued").select("id");
  return data?.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
}
