import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { STYLES, VIDEO_PHONE } from "./rules";

type Row = { id: string; status: string; transcript: { w: string; s: number; e: number }[] | null; file_path: string; edited_path: string | null; duration_seconds: number | null };

/** Same-origin + signed-in teacher + the video really belongs to them (Row Level Security does the check). */
export async function ownedVideo(request: NextRequest, id: unknown): Promise<{ row: Row; teacherId: string } | { response: NextResponse }> {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who;
  const supabase = await createClient();
  const { data } = await supabase.from("videos").select("id, status, transcript, file_path, edited_path, duration_seconds").eq("id", typeof id === "string" ? id : "").maybeSingle();
  if (!data) return { response: NextResponse.json({ error: "not_found" }, { status: 404 }) };
  return { row: data as Row, teacherId: who.teacherId };
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max) : "");

/** The choices for the edit, as columns. Only what was sent is changed. Null when the phone number is not a number. */
export function editDetails(input: unknown): Record<string, unknown> | null {
  const d = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (d.style !== undefined) out.style = typeof d.style === "string" && Object.hasOwn(STYLES, d.style) ? d.style : "clean";
  if (d.visuals !== undefined) out.visuals = d.visuals !== false;
  if (d.name !== undefined) out.end_name = text(d.name, 60);
  if (d.city !== undefined) out.end_city = text(d.city, 40);
  if (d.phone !== undefined) {
    const phone = text(d.phone, 20);
    if (phone && !VIDEO_PHONE.test(phone)) return null;
    out.end_phone = phone;
  }
  return out;
}

/** Moves a video from one status to another, only if it is still in the expected one (and, for editing, only if the original file is still kept). */
export async function moveStatus(id: string, from: string[], to: string, extra: Record<string, unknown> = {}, needsOriginal = false) {
  let q = createServiceClient().from("videos").update({ status: to, ...extra }).eq("id", id).in("status", from);
  if (needsOriginal) q = q.is("raw_deleted_at", null);
  const { data } = await q.select("id");
  return !!data?.length;
}
