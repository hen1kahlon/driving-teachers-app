import { NextResponse, type NextRequest } from "next/server";
import { decryptBytes } from "@/lib/crypto/envelope";
import { BUCKET } from "@/lib/expenses/ingest";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

/** The teacher's own page image, decrypted on the server. RLS decides whether the page is theirs. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) return new NextResponse("Unauthorized", { status: 401 });
  const { data: page } = await supabase.from("expense_pages").select("id, image_path").eq("id", id).maybeSingle();
  if (!page) return new NextResponse("Not found", { status: 404 });
  const { data: blob, error } = await createServiceClient().storage.from(BUCKET).download(page.image_path);
  if (error || !blob) return new NextResponse("Not found", { status: 404 });
  const key = await getOrCreateDataKey(teacherId);
  const jpeg = decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `expense_page:${page.id}` });
  return new NextResponse(new Uint8Array(jpeg), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
}
