import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = request.nextUrl.origin;
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    const recovery = (data as { redirectType?: string | null } | null)?.redirectType === "recovery";
    if (!error) return NextResponse.redirect(`${origin}${recovery ? "/login/password" : "/home"}`);
  }
  if (request.nextUrl.searchParams.get("error_code") === "otp_expired") return NextResponse.redirect(`${origin}/login?error=expired`);
  return NextResponse.redirect(`${origin}/login?error=callback`);
}
