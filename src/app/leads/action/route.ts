import { NextResponse, type NextRequest } from "next/server";
import { teacherFromRequest } from "@/lib/expenses/http";
import { STATUSES, replyText, waLink, type License } from "@/lib/leads/rules";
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
      const { error } = await supabase.from("lead_pages").upsert({ teacher_id: who.teacherId, enabled: f.enabled === "on", retention_days: days }, { onConflict: "teacher_id" });
      return back(request, error ? "?e=settings" : "?saved=1");
    }
    case "reply": {
      const { data: lead } = await supabase.from("leads").select("id, first_name, phone, license, is_minor, first_response_at").eq("id", f.id ?? "").maybeSingle();
      if (!lead) return back(request, "?e=missing");
      const { data: profile } = await supabase.from("teacher_profiles").select("full_name").eq("user_id", who.teacherId).maybeSingle();
      const patch: { status: string; first_response_at?: string } = { status: "contacted" };
      if (!lead.first_response_at) patch.first_response_at = new Date().toISOString();
      await supabase.from("leads").update(patch).eq("id", lead.id).eq("status", "new");
      const text = replyText({ firstName: lead.first_name, teacherName: profile?.full_name ?? "המורה", license: lead.license as License, isMinor: lead.is_minor });
      return NextResponse.redirect(waLink(lead.phone, text), 303);
    }
    case "status": {
      if (!(STATUSES as readonly string[]).includes(f.status ?? "")) return back(request, "?e=bad");
      await supabase.from("leads").update({ status: f.status }).eq("id", f.id ?? "");
      return back(request);
    }
    case "delete": {
      await supabase.from("leads").delete().eq("id", f.id ?? "");
      return back(request);
    }
    default:
      return back(request, "?e=bad");
  }
}
