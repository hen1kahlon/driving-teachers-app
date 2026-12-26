import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { saveLeadPage } from "@/lib/leads/page-settings";
import { STATUSES, replyText, waLink, type License } from "@/lib/leads/rules";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

const back = (request: NextRequest, q = "") => NextResponse.redirect(new URL(`/leads${q}`, request.url), 303);

export async function POST(request: NextRequest) {
  const who = await teacherFromRequest(request);
  if ("response" in who) return who.response;
  const form = await request.formData().catch(() => null);
  const f = form ? Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string> : {};
  const supabase = await createClient();

  switch (f.intent) {
    case "settings": {
      const days = Math.min(365, Math.max(7, Number.parseInt(f.retention ?? "90", 10) || 90));
      const ok = await saveLeadPage(supabase, who.teacherId, { enabled: f.enabled === "on", retentionDays: days });
      return back(request, ok ? "?saved=1" : "?e=settings");
    }
    case "reply": {
      const { data: lead, error } = await supabase.from("leads").select("id, first_name, phone, license, is_minor, first_response_at").eq("id", f.id ?? "").maybeSingle();
      if (error) return back(request, "?e=failed");
      if (!lead) return back(request, "?e=missing");
      const { data: profile } = await supabase.from("teacher_profiles").select("full_name").eq("user_id", who.teacherId).maybeSingle();
      const patch: { status: string; first_response_at?: string } = { status: "contacted" };
      if (!lead.first_response_at) patch.first_response_at = new Date().toISOString();
      const { error: markErr } = await supabase.from("leads").update(patch).eq("id", lead.id).eq("status", "new");
      if (markErr) logEvent({ event: "lead.reply", status: "mark_failed", code: markErr.code }); // the reply itself still opens
      const text = replyText({ firstName: lead.first_name, teacherName: profile?.full_name ?? "המורה", license: lead.license as License, isMinor: lead.is_minor });
      return NextResponse.redirect(waLink(lead.phone, text), 303);
    }
    case "status": {
      if (!(STATUSES as readonly string[]).includes(f.status ?? "")) return back(request, "?e=bad");
      const { data, error } = await supabase.from("leads").update({ status: f.status }).eq("id", f.id ?? "").select("id");
      return back(request, error ? "?e=failed" : data.length ? "?saved=1" : "?e=missing");
    }
    case "delete": {
      const { data, error } = await supabase.from("leads").delete().eq("id", f.id ?? "").select("id");
      return back(request, error ? "?e=failed" : data.length ? "?deleted=1" : "?e=missing");
    }
    default:
      return back(request, "?e=bad");
  }
}
