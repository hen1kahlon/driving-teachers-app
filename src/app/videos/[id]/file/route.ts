import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { VIDEO_BUCKET } from "@/lib/video/rules";

/** A short-lived link to the edited video, or with ?source=raw to the original, only for its owner. ?download=1 forces a download. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: row } = await supabase.from("videos").select("edited_path, file_path, raw_deleted_at, status, title").eq("id", id).maybeSingle();
  const raw = request.nextUrl.searchParams.get("source") === "raw";
  const path = !row ? null : raw ? (row.raw_deleted_at || row.status === "uploading" ? null : row.file_path) : row.edited_path;
  if (!row || !path) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const download = request.nextUrl.searchParams.get("download") === "1" ? `${(row.title || "video").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 60) || "video"}.mp4` : undefined;
  const { data } = await createServiceClient().storage.from(VIDEO_BUCKET).createSignedUrl(path, 600, download ? { download } : undefined);
  if (!data) return NextResponse.json({ error: "failed" }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}
