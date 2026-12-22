import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { VIDEO_BUCKET } from "@/lib/video/rules";

export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("file_path").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await createServiceClient().storage.from(VIDEO_BUCKET).remove([row.file_path]);
  await supabase.from("videos").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
