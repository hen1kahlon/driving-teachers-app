import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SCHEDULED_PATHS } from "@/lib/scheduled";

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
  if (signedIn && path !== "/suspended" && path !== "/auth/signout") {
    const { data: role } = await supabase
      .from("user_roles")
      .select("suspended_at")
      .eq("user_id", data!.claims!.sub)
      .maybeSingle();
    if (role?.suspended_at) {
      const url = request.nextUrl.clone();
      url.pathname = "/suspended";
      url.search = "";
      return NextResponse.redirect(url);
    }
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/).*)"],
};
