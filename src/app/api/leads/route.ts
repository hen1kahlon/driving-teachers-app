import { NextResponse, type NextRequest } from "next/server";
import { logEvent } from "@/lib/log";
import { sourceFrom, validateLead } from "@/lib/leads/rules";
import { createServiceClient } from "@/lib/supabase/server";

const MAX_PER_HOUR = 30;

/** Public inquiry form. Writes with the server key, only for an enabled page, after validation and rate limits. */
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const f = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
  const slug = /^[a-f0-9]{10}$/.test(f.slug ?? "") ? f.slug : null;
  if (!slug) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // The form asks for JSON, so a mistake does not wipe what was typed. Without scripts it gets a page.
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const source = sourceFrom(f.source);
  const page_ = (q: string) => NextResponse.redirect(new URL(`/l/${slug}?${q}`, request.url), 303);
  const sent = () => (wantsJson ? NextResponse.json({ ok: true }) : page_("sent=1"));
  const refuse = (error: string, status: number) => (wantsJson ? NextResponse.json({ error }, { status }) : page_(`e=${error}&s=${source}`));

  if (f.website) return sent(); // honeypot: bots fill it, people never see it

  const svc = createServiceClient();
  const { data: page, error: pageErr } = await svc.from("lead_pages").select("teacher_id, enabled").eq("slug", slug).maybeSingle();
  if (pageErr) return refuse("failed", 500);
  if (!page?.enabled) return refuse("closed", 409);

  const v = validateLead(f, f.source);
  if (!v.ok) return refuse(v.error, 400);

  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const [{ count: hourly, error: e1 }, { count: samePhone, error: e2 }] = await Promise.all([
    svc.from("leads").select("id", { count: "exact", head: true }).eq("teacher_id", page.teacher_id).gte("created_at", hourAgo),
    svc.from("leads").select("id", { count: "exact", head: true }).eq("teacher_id", page.teacher_id).eq("phone", v.lead.phone).gte("created_at", dayAgo),
  ]);
  if (e1 || e2) return refuse("failed", 500); // the limits could not be checked
  if ((hourly ?? 0) >= MAX_PER_HOUR) return refuse("limit", 429);
  if ((samePhone ?? 0) >= 1) return sent(); // same person twice in a day: don't duplicate

  const l = v.lead;
  const { error } = await svc.from("leads").insert({
    teacher_id: page.teacher_id, first_name: l.firstName, phone: l.phone, license: l.license, area: l.area,
    theory: l.theory, preferred_times: l.preferredTimes, is_minor: l.isMinor, source: l.source,
  });
  if (error) {
    logEvent({ event: "lead.insert_failed", code: error.code ?? "unknown" });
    return refuse("failed", 500);
  }
  logEvent({ event: "lead.created", code: l.source });
  return sent();
}
