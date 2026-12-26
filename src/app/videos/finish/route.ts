import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { checkMinutes } from "@/lib/plans/rules";
import { planState } from "@/lib/plans/usage";
import { VIDEO_BUCKET } from "@/lib/video/rules";

/** Step 2: confirm the file really arrived in storage, then mark it uploaded. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("id, file_path, status").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const svc = createServiceClient();
  const dir = row.file_path.slice(0, row.file_path.lastIndexOf("/"));
  const { data: files } = await svc.storage.from(VIDEO_BUCKET).list(dir);
  if (!files?.some((f) => row.file_path.endsWith(`/${f.name}`))) {
    return NextResponse.json({ error: "missing" }, { status: 400 });
  }
  if (row.status === "uploading") {
    // Package limit: checked before the paid steps (transcription) can start.
    const plan = await planState(svc, who.teacherId).catch(() => "failed" as const);
    if (plan === "failed") return NextResponse.json({ error: "failed" }, { status: 500 });
    if (!plan || !plan.active) return NextResponse.json({ error: "plan_inactive" }, { status: 402 });
    const over = checkMinutes(plan.limits, plan.used);
    if (over) return NextResponse.json({ error: over }, { status: 402 });
  }
  if (row.status === "uploading") {
    const { error } = await svc.from("videos").update({ status: "uploaded" }).eq("id", id).eq("teacher_id", who.teacherId);
    if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  logEvent({ event: "video.finish", status: "ok" });
  return NextResponse.json({ ok: true });
}
