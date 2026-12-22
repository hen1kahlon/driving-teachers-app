import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runDuePosts } from "@/lib/social/publish";

export const maxDuration = 300;

/** Called every minute by the scheduler (Vercel Cron or the worker). Protected by a shared secret. */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json(await runDuePosts());
}
export const GET = POST; // Vercel Cron sends GET
