import { NextResponse, type NextRequest } from "next/server";
import { moveStatus, ownedVideo } from "@/lib/video/actions";
import { STYLES } from "@/lib/video/rules";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max) : "");

/** The teacher chooses style and end-card details and sends the video to editing. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const o = await ownedVideo(request, body?.id);
  if ("response" in o) return o.response;
  // Transcription itself failed (no transcript yet): start again from the beginning.
  if (o.row.status === "failed" && !o.row.transcript) {
    return (await moveStatus(o.row.id, ["failed"], "uploaded", { error_code: null }, true)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
  }
  const style = typeof body?.style === "string" && body.style in STYLES ? body.style : "clean";
  const phone = text(body?.phone, 20);
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) return NextResponse.json({ error: "bad_phone" }, { status: 400 });
  const ok = await moveStatus(o.row.id, ["transcript_ready", "ready", "failed"], "render_queued", {
    style, visuals: body?.visuals !== false, end_name: text(body?.name, 60), end_city: text(body?.city, 40), end_phone: phone, error_code: null,
  }, true);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
}
