import { NextResponse, type NextRequest } from "next/server";
import { periodFromRange } from "@/lib/accountant/period";
import { packageFileName, readPackage } from "@/lib/accountant/service";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 300; // a large package on a slow phone connection

/** The package exactly as it would be sent. Row Level Security decides whether it is the teacher's. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const teacherId = claims?.claims?.sub;
  if (!teacherId) return new NextResponse("Unauthorized", { status: 401 });
  const { data: pkg } = await supabase.from("accountant_packages").select("id, period_start, period_end, file_path, file_size").eq("id", id).maybeSingle();
  if (!pkg) return new NextResponse("Not found", { status: 404 });
  const pieces = readPackage(teacherId, pkg.id, pkg.file_path);
  let next: Promise<IteratorResult<Buffer, unknown>>;
  try {
    const first = await pieces.next();
    next = Promise.resolve(first);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
  const name = packageFileName(periodFromRange(pkg.period_start, pkg.period_end));
  // As a stream, piece by piece. If a later piece cannot be read the download fails, and never looks complete.
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await next;
      if (done) return controller.close();
      controller.enqueue(new Uint8Array(value));
      next = pieces.next();
      next.catch(() => {}); // reported by the next pull
    },
  }, { highWaterMark: 0 });
  return new NextResponse(stream, {
    headers: {
      "content-type": "application/zip",
      "content-length": String(pkg.file_size),
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
