import { NextResponse, type NextRequest } from "next/server";
import { signedInTeacher } from "@/lib/expenses/view";
import { logEvent } from "@/lib/log";
import { finishConnect } from "@/lib/social/connect";
import { readState } from "@/lib/social/oauth";
import { PROVIDERS, type Provider } from "@/lib/social/platforms";

export async function GET(request: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const back = (q: string) => NextResponse.redirect(new URL(`/social?${q}`, request.url));
  if (!PROVIDERS.includes(provider as Provider)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const teacherId = await signedInTeacher();
  if (!teacherId) return NextResponse.redirect(new URL("/login", request.url));
  const sp = request.nextUrl.searchParams;
  const code = sp.get("code"), state = sp.get("state") ?? "";
  if (sp.get("error") || !code) return back("error=denied");
  // The login must be one this teacher started a few minutes ago.
  if (!readState(state, teacherId, provider as Provider)) return back("error=bad_state");
  try {
    const n = await finishConnect(provider as Provider, teacherId, code);
    return back(n ? `connected=${n}` : "error=no_accounts");
  } catch (e) {
    logEvent({ event: "social.connect", status: "failed", code: e instanceof Error ? e.message : "unknown" });
    return back("error=failed");
  }
}
