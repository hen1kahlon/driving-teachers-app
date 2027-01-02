import { NextResponse, type NextRequest } from "next/server";
import { editDetails, moveStatus, ownedVideo } from "@/lib/video/actions";

/** The teacher sends the video to editing, with the chosen style and end card, or asks to try again what failed (`retry`). */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const o = await ownedVideo(request, body?.id);
  if ("response" in o) return o.response;
  const answer = (ok: boolean) => (ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 }));
  // Transcription itself failed (no transcript yet): start again from the beginning.
  if (o.row.status === "failed" && !o.row.transcript) return answer(await moveStatus(o.row.id, ["failed"], "uploaded", { error_code: null }, true));
  // The edit failed: the same edit again. The choices of the teacher are already saved.
  if (body?.retry === true) return answer(await moveStatus(o.row.id, ["failed"], "render_queued", { error_code: null }, true));
  const details = editDetails({ style: "clean", visuals: true, name: "", city: "", phone: "", ...body });
  if (!details) return NextResponse.json({ error: "bad_phone" }, { status: 400 });
  return answer(await moveStatus(o.row.id, ["transcript_ready", "ready", "failed"], "render_queued", { ...details, error_code: null }, true));
}
