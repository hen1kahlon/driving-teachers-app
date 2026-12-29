import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { processPendingPages } from "@/lib/expenses/process";
import { getRealTeachersOpen } from "@/lib/settings";

export const maxDuration = 120; // the last page may start after 25 seconds and take 40 seconds, twice

/** Reads a few waiting pages and says how many remain. The page calls it again until none remain. */
export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  try {
    const result = await processPendingPages(who.teacherId, { maxPages: 3, budgetMs: 25_000, realTeachersOpen: await getRealTeachersOpen() });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
