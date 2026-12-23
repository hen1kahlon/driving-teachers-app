import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/log";
import { createServiceClient } from "@/lib/supabase/server";

/** Deletes inquiries past their retention period. Called by the scheduler with the shared secret. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { data, error } = await createServiceClient().rpc("purge_expired_leads");
  if (error) {
    logEvent({ event: "lead.purge_failed", code: error.code ?? "unknown" });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  logEvent({ event: "lead.purged", code: String(data ?? 0) });
  return NextResponse.json({ deleted: data ?? 0 });
}
export const GET = POST;
