import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runAdminAlerts, runEmailChangeNotices, runSupportMails } from "@/lib/support/mail";

/** Called every minute by the scheduler (the worker). Protected by the same shared secret as the publisher. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  // Order matters: the teacher alerts first, then the admin hears about the ones that just failed for good.
  const support = await runSupportMails();
  const emailChange = await runEmailChangeNotices();
  const admin = await runAdminAlerts();
  return NextResponse.json({ ...support, emailChange, admin });
}
export const GET = POST;
