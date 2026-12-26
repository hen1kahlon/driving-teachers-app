"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";

async function teacher() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  return { supabase, id };
}

export async function markReviewed(reportId: string) {
  const { supabase } = await teacher();
  const { data, error } = await supabase.from("income_reports").update({ reviewed_at: new Date().toISOString() }).eq("id", reportId).select("id");
  if (error || !data.length) redirect(`/income/${reportId}?e=save`);
  revalidatePath(`/income/${reportId}`);
}

export async function setLineCounted(reportId: string, position: number, counted: boolean) {
  const { supabase } = await teacher();
  const { data, error } = await supabase.from("income_lines").update({ counted }).eq("report_id", reportId).eq("position", position).select("position");
  if (error || !data.length) redirect(`/income/${reportId}?e=save`);
  revalidatePath(`/income/${reportId}`);
}

export async function deleteReport(reportId: string) {
  const { supabase, id } = await teacher();
  // Row Level Security makes sure this returns only the teacher's own report.
  const { data: report, error: readErr } = await supabase.from("income_reports").select("file_path").eq("id", reportId).maybeSingle();
  if (readErr) redirect(`/income/${reportId}?e=delete`);
  if (!report) redirect("/income");
  // The file goes only after the report is really gone. Otherwise a report would stay without its original.
  const { data: gone, error } = await supabase.from("income_reports").delete().eq("id", reportId).select("id");
  if (error || !gone.length) redirect(`/income/${reportId}?e=delete`);
  const svc = createServiceClient();
  if (report.file_path?.startsWith(`${id}/`)) {
    const { error: fileErr } = await svc.storage.from("income-reports").remove([report.file_path]);
    if (fileErr) logEvent({ event: "income.report.delete", status: "file_left" });
  }
  const { error: auditErr } = await svc.from("audit_log").insert({ actor_id: id, teacher_id: id, action: "income.report.deleted", details: {} });
  if (auditErr) logEvent({ event: "income.report.delete", status: "audit_failed", code: auditErr.code });
  redirect("/income?deleted=1");
}
