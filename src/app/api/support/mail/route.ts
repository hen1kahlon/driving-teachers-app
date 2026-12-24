import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runSupportMails } from "@/lib/support/mail";

/** Called every minute by the scheduler (the worker). Protected by the same shared secret as the publisher. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json(await runSupportMails());
}
export const GET = POST;
