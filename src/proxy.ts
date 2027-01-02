import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SCHEDULED_PATHS } from "@/lib/scheduled";
import { TERMS_VERSION } from "@/lib/terms";

const PUBLIC_PATHS: string[] = ["/", "/login", "/auth/callback", "/privacy", "/terms", "/api/leads", ...SCHEDULED_PATHS];
// The public inquiry page of a teacher (/l/<slug>). The api routes above check their own secret or validation.
const isPublic = (path: string) => PUBLIC_PATHS.includes(path) || /^\/l\/[a-f0-9]{10}$/.test(path);

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Refreshes the session cookie. Must run before any redirect decision.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  if (!signedIn && !isPublic(path)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // A suspended teacher can only see the notice page and sign out.
  // The films need a sign-in too, but not a question to the database for every part of a film.
  if (signedIn && !path.startsWith("/lesson-films/") && path !== "/suspended" && path !== "/auth/signout") {
    // Nothing opens before the terms are signed, except what is public and the page that signs them.
    const needsTerms = !isPublic(path) && path !== "/accept" && path !== "/login/password";
    const id = data!.claims!.sub;
    const [{ data: role }, terms] = await Promise.all([
      supabase.from("user_roles").select("role, suspended_at").eq("user_id", id).maybeSingle(),
      needsTerms ? supabase.from("terms_acceptances").select("id").eq("teacher_id", id).eq("version", TERMS_VERSION).maybeSingle() : null,
    ]);
    if (role?.suspended_at) {
      const url = request.nextUrl.clone();
      url.pathname = "/suspended";
      url.search = "";
      return NextResponse.redirect(url);
    }
    // A fault of the database is not "did not sign": it must not lock out teachers who did.
    if (terms && !terms.error && !terms.data && role?.role === "teacher") {
      const url = request.nextUrl.clone();
      url.pathname = "/accept";
      url.search = "";
      return NextResponse.redirect(url, 303);
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|board/).*)"],
};
