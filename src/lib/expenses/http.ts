import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Same-origin check plus the signed-in teacher's id from the verified session. */
export async function teacherFromRequest(request: NextRequest): Promise<{ teacherId: string } | { response: NextResponse }> {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return { response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const teacherId = data?.claims?.sub;
  if (!teacherId) return { response: NextResponse.json({ error: "signed_out" }, { status: 401 }) };
  return { teacherId };
}
