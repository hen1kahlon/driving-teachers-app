import { NextResponse, type NextRequest } from "next/server";
import { handleReportPost } from "@/lib/income/http";

/** Target of "Share" from Adi Mobile on Android (Web Share Target in the manifest). */
export async function POST(request: NextRequest) {
  return handleReportPost(request, "share");
}

export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/income", request.url));
}
