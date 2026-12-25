import { NextResponse, type NextRequest } from "next/server";
import { ownedVideo } from "@/lib/video/actions";
import { createServiceClient } from "@/lib/supabase/server";

const EDITABLE = ["transcript_ready", "ready", "failed"]; // the same as in /videos/render: the editor saves the words first

/** The teacher fixes words. Same number of words, same timing: only the text changes. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; words?: unknown } | null;
  const o = await ownedVideo(request, body?.id);
  if ("response" in o) return o.response;
  const words = body?.words;
  if (!EDITABLE.includes(o.row.status) || !o.row.transcript) return NextResponse.json({ error: "wrong_state" }, { status: 409 });
  if (!Array.isArray(words) || words.length !== o.row.transcript.length || words.some((w) => typeof w !== "string" || w.length > 40)) {
    return NextResponse.json({ error: "bad_words" }, { status: 400 });
  }
  const next = o.row.transcript.map((x, i) => ({ ...x, w: (words[i] as string).trim() || x.w }));
  const { data } = await createServiceClient().from("videos").update({ transcript: next }).eq("id", o.row.id).in("status", EDITABLE).is("raw_deleted_at", null).select("id");
  return data?.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
}
