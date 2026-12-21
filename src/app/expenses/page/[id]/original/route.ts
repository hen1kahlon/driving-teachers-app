import { NextResponse, type NextRequest } from "next/server";
import { decryptBytes } from "@/lib/crypto/envelope";
import { BUCKET } from "@/lib/expenses/ingest";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

const TYPES: Record<string, string> = { camera: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** The photo exactly as it was taken (for scans and single photos). RLS decides whether it is the teacher's. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) return new NextResponse("Unauthorized", { status: 401 });
  const { data: page } = await supabase.from("expense_pages").select("upload_id").eq("id", id).maybeSingle();
  if (!page) return new NextResponse("Not found", { status: 404 });
  const { data: upload } = await supabase.from("expense_uploads").select("id, file_path, file_kind").eq("id", page.upload_id).maybeSingle();
  if (!upload) return new NextResponse("Not found", { status: 404 });
  const { data: blob, error } = await createServiceClient().storage.from(BUCKET).download(upload.file_path);
  if (error || !blob) return new NextResponse("Not found", { status: 404 });
  const key = await getOrCreateDataKey(teacherId);
  const bytes = decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `expense_file:${upload.id}` });
  const sniffed = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0xff ? "image/jpeg" : TYPES[upload.file_kind];
  if (!sniffed) return new NextResponse("Not an image", { status: 415 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "content-type": sniffed, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
