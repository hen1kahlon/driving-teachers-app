import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient } from "@/lib/supabase/server";

/** The teacher gives the video a name. The database lets a teacher change only the name of their own videos. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const body = (await request.json().catch(() => null)) as { id?: unknown; title?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.replace(/[\u0000-\u001f]/g, " ").trim() : "";
  if (!title || title.length > 120) return NextResponse.json({ error: "bad_title" }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").update({ title }).eq("id", typeof body?.id === "string" ? body.id : "").select("id");
  if (error) return NextResponse.json({ error: "failed" }, { status: 500 });
  return data.length ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not_found" }, { status: 404 });
}
