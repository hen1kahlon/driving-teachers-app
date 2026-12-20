"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
  await supabase.from("income_reports").update({ reviewed_at: new Date().toISOString() }).eq("id", reportId);
  revalidatePath(`/income/${reportId}`);
}

export async function setLineCounted(reportId: string, position: number, counted: boolean) {
  const { supabase } = await teacher();
  await supabase.from("income_lines").update({ counted }).eq("report_id", reportId).eq("position", position);
  revalidatePath(`/income/${reportId}`);
}

export async function deleteReport(reportId: string) {
  const { supabase, id } = await teacher();
  // Row Level Security makes sure this returns only the teacher's own report.
  const { data: report } = await supabase.from("income_reports").select("file_path").eq("id", reportId).maybeSingle();
  if (!report) redirect("/income");
  await supabase.from("income_reports").delete().eq("id", reportId);
  if (report.file_path?.startsWith(`${id}/`)) {
    await createServiceClient().storage.from("income-reports").remove([report.file_path]);
  }
  await createServiceClient()
    .from("audit_log")
    .insert({ actor_id: id, teacher_id: id, action: "income.report.deleted", details: {} });
  redirect("/income?deleted=1");
}
