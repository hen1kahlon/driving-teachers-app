import { NextResponse, type NextRequest } from "next/server";
import { signedInTeacher } from "@/lib/expenses/view";
import { authorizeUrl, makeState } from "@/lib/social/oauth";
import { PROVIDERS, type Provider } from "@/lib/social/platforms";

/** Starts connecting a network: sends the teacher to that network's own login and permission screen. */
export async function GET(request: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  if (!PROVIDERS.includes(provider as Provider)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const teacherId = await signedInTeacher();
  if (!teacherId) return NextResponse.redirect(new URL("/login", request.url));
  const url = authorizeUrl(provider as Provider, makeState(teacherId, provider as Provider));
  if (!url) return NextResponse.redirect(new URL("/social?error=not_configured", request.url));
  return NextResponse.redirect(url);
}
