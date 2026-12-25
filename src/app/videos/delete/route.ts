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
  const { data: row } = await supabase.from("videos").select("file_path, edited_path").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // Both the original and the edited file. The secret key can delete anything, so only the teacher's own folder is allowed.
  const files = [row.file_path, row.edited_path].filter((p): p is string => typeof p === "string" && p.startsWith(`${who.teacherId}/`));
  if (files.length) {
    const { error } = await createServiceClient().storage.from(VIDEO_BUCKET).remove(files);
    // The row stays, so the teacher can try again and no file is left behind without an owner.
    if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  const { error } = await supabase.from("videos").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
