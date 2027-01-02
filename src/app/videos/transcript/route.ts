import { NextResponse, type NextRequest } from "next/server";
import { editDetails, ownedVideo } from "@/lib/video/actions";
import { createServiceClient } from "@/lib/supabase/server";
import { checkWords } from "@/lib/video/lines";

const EDITABLE = ["transcript_ready", "ready", "failed"]; // the same as in /videos/render

/** Saves what the teacher changed: the words, the choices for the edit, or both. The times may move inside a line, but never the cuts of the video. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; words?: unknown; details?: unknown } | null;
  const o = await ownedVideo(request, body?.id);
  if ("response" in o) return o.response;
  if (!EDITABLE.includes(o.row.status)) return NextResponse.json({ error: "wrong_state" }, { status: 409 });
  const change: Record<string, unknown> = {};
  if (body?.words !== undefined) {
    if (!o.row.transcript) return NextResponse.json({ error: "wrong_state" }, { status: 409 });
    const words = checkWords(body.words, o.row.transcript, Number(o.row.duration_seconds) || Infinity);
    if (!words) return NextResponse.json({ error: "bad_words" }, { status: 400 });
    change.transcript = words;
  }
  if (body?.details !== undefined) {
    const details = editDetails(body.details);
    if (!details) return NextResponse.json({ error: "bad_phone" }, { status: 400 });
    Object.assign(change, details);
  }
  if (!Object.keys(change).length) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { data } = await createServiceClient().from("videos").update(change).eq("id", o.row.id).in("status", EDITABLE).is("raw_deleted_at", null).select("id");
  return data?.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
}
