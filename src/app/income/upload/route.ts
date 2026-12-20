import type { NextRequest } from "next/server";
import { handleReportPost } from "@/lib/income/http";

export async function POST(request: NextRequest) {
  return handleReportPost(request, "upload");
}
