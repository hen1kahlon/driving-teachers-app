import { NextResponse, type NextRequest } from "next/server";
import { periodFromRange } from "@/lib/accountant/period";
import { packageFileName, readPackage } from "@/lib/accountant/service";
import { createClient } from "@/lib/supabase/server";

/** The package exactly as it would be sent. Row Level Security decides whether it is the teacher's. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) return new NextResponse("Unauthorized", { status: 401 });
  const { data: pkg } = await supabase.from("accountant_packages").select("id, period_start, period_end, file_path").eq("id", id).maybeSingle();
  if (!pkg) return new NextResponse("Not found", { status: 404 });
  let zip: Buffer;
  try {
    zip = await readPackage(teacherId, pkg.id, pkg.file_path);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
  const name = packageFileName(periodFromRange(pkg.period_start, pkg.period_end));
  // As a stream: a package with the originals can be larger than what the host allows in one answer.
  return new NextResponse(new Blob([new Uint8Array(zip)]).stream(), {
    headers: {
      "content-type": "application/zip",
      "content-length": String(zip.length),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
