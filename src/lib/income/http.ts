import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { ingestIncomeReport } from "./ingest";

/** Handles a report posted from the upload form or from the phone's share sheet. */
export async function handleReportPost(request: NextRequest, channel: "upload" | "share") {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const back = (path: string) => NextResponse.redirect(new URL(path, request.url), { status: 303 });

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) return back("/login");

  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
  } catch {
    return back("/income?error=empty");
  }
  if (!file || file.size === 0) return back("/income?error=empty");

  try {
    const result = await ingestIncomeReport({
      teacherId,
      bytes: new Uint8Array(await file.arrayBuffer()),
      fileName: file.name,
      channel,
    });
    if (result.kind === "refused") return back(`/income?error=${result.code}`);
    if (result.kind === "already_uploaded") return back(`/income/${result.reportId}?already=1`);
    return back(`/income/${result.reportId}`);
  } catch {
    logEvent({ event: "income.upload", status: "failed" });
    return back("/income?error=failed");
  }
}
