import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkVideoRequest, VIDEO_BUCKET } from "@/lib/video/rules";

/** Step 1: register the video and hand back a one-time link to upload straight to storage. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const body = (await request.json().catch(() => null)) as { name?: unknown; size?: unknown; type?: unknown } | null;
  const check = checkVideoRequest(body?.name, body?.size, body?.type);
  if (!check.ok) return NextResponse.json({ error: check.code }, { status: 400 });

  const id = randomUUID();
  const ext = check.type === "video/quicktime" ? "mov" : check.type === "video/webm" ? "webm" : "mp4";
  const path = `${who.teacherId}/${id}/raw.${ext}`;
  const supabase = await createClient();
  const { error } = await supabase.from("videos").insert({
    id, teacher_id: who.teacherId, title: check.title, file_path: path, mime_type: check.type, size_bytes: check.size, status: "uploading",
  });
  if (error?.code === "53400") return NextResponse.json({ error: "too_many_uploads" }, { status: 429 });
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  const { data, error: signErr } = await createServiceClient().storage.from(VIDEO_BUCKET).createSignedUploadUrl(path);
  if (signErr || !data) {
    await supabase.from("videos").delete().eq("id", id);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  logEvent({ event: "video.start", status: "ok" });
  return NextResponse.json({ id, token: data.token, path });
}
