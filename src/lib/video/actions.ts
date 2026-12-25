import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient, createServiceClient } from "@/lib/supabase/server";

type Row = { id: string; status: string; transcript: { w: string; s: number; e: number }[] | null; file_path: string; edited_path: string | null };

/** Same-origin + signed-in teacher + the video really belongs to them (Row Level Security does the check). */
export async function ownedVideo(request: NextRequest, id: unknown): Promise<{ row: Row; teacherId: string } | { response: NextResponse }> {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who;
  const supabase = await createClient();
  const { data } = await supabase.from("videos").select("id, status, transcript, file_path, edited_path").eq("id", typeof id === "string" ? id : "").maybeSingle();
  if (!data) return { response: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  return { row: data as Row, teacherId: who.teacherId };
}

/** Moves a video from one status to another, only if it is still in the expected one (and, for editing, only if the original file is still kept). */
export async function moveStatus(id: string, from: string[], to: string, extra: Record<string, unknown> = {}, needsOriginal = false) {
  let q = createServiceClient().from("videos").update({ status: to, ...extra }).eq("id", id).in("status", from);
  if (needsOriginal) q = q.is("raw_deleted_at", null);
  const { data } = await q.select("id");
  return !!data?.length;
}
