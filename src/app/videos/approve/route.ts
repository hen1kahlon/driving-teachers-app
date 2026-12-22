import { NextResponse, type NextRequest } from "next/server";
import { moveStatus, ownedVideo } from "@/lib/video/actions";

/** Approval of the finished video. Nothing is published from here yet. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const o = await ownedVideo(request, body?.id);
  if ("response" in o) return o.response;
  const ok = await moveStatus(o.row.id, ["ready"], "approved");
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "wrong_state" }, { status: 409 });
}
