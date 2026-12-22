"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { periodContaining, periodFromRange, periodLabel } from "@/lib/accountant/period";
import { MAX_EMAIL_BYTES, buildPackage, packageFileName, readPackage, storePackage } from "@/lib/accountant/service";
import { sendPackageEmail } from "@/lib/accountant/send";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { decryptFields } from "@/lib/teacher-secrets";

async function teacher() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) redirect("/login");
  return { supabase, id };
}

/** The period is rebuilt from the teacher's own settings; the client only names which period by its first day. */
async function resolvePeriod(supabase: Awaited<ReturnType<typeof createClient>>, teacherId: string, start: string) {
  if (!/^\d{4}-\d{2}-01$/.test(start)) redirect("/accountant");
  const { data: profile } = await supabase.from("teacher_profiles").select("report_period_months").eq("user_id", teacherId).maybeSingle();
  const period = periodContaining(Number(start.slice(0, 4)), Number(start.slice(5, 7)), profile?.report_period_months ?? 2);
  if (period.start !== start) redirect("/accountant");
  return period;
}

/** Teacher approved the numbers: build the package and keep it, not sent yet. */
export async function approvePackage(formData: FormData) {
  const { supabase, id } = await teacher();
  const period = await resolvePeriod(supabase, id, String(formData.get("start") ?? ""));
  const built = await buildPackage(id, period);
  const packageId = randomUUID();
  const path = await storePackage(id, packageId, built.zip);
  const svc = createServiceClient();
  const { error } = await svc.from("accountant_packages").insert({
    id: packageId,
    teacher_id: id,
    period_start: period.start,
    period_end: period.end,
    file_path: path,
    file_size: built.zip.length,
    income_docs: built.incomeDocs,
    expense_docs: built.expenseDocs,
    missing_docs: built.missing,
  });
  if (error) {
    await svc.storage.from("accountant-packages").remove([path]);
    throw new Error("db_failed");
  }
  await svc.from("audit_log").insert({
    actor_id: id,
    teacher_id: id,
    action: "accountant.package.approved",
    details: { income_docs: built.incomeDocs, expense_docs: built.expenseDocs, missing_docs: built.missing },
  });
  revalidatePath("/accountant");
  redirect(`/accountant?start=${period.start}&approved=1`);
}

/** Teacher confirmed sending to the accountant saved in their own profile. */
export async function sendPackage(formData: FormData) {
  const { supabase, id } = await teacher();
  const packageId = String(formData.get("id") ?? "");
  const { data: pkg } = await supabase
    .from("accountant_packages")
    .select("id, period_start, period_end, status, file_path")
    .eq("id", packageId)
    .maybeSingle();
  if (!pkg) redirect("/accountant");
  if (pkg.status === "sent") redirect(`/accountant?start=${pkg.period_start}`);

  const { data: profile } = await supabase.from("teacher_profiles").select("full_name, accountant_email_enc").eq("user_id", id).maybeSingle();
  const secrets = await decryptFields(id, { accountant_email: profile?.accountant_email_enc ?? null });
  const to = secrets.accountant_email;
  if (!to || !profile) redirect(`/accountant?start=${pkg.period_start}&error=no_accountant`);

  const period = periodFromRange(pkg.period_start, pkg.period_end);
  const zip = await readPackage(id, pkg.id, pkg.file_path);
  const result = await sendPackageEmail({
    to,
    teacherName: profile.full_name,
    periodText: periodLabel(period),
    fileName: packageFileName(period),
    zip: new Uint8Array(zip),
    maxBytes: MAX_EMAIL_BYTES,
  });

  const svc = createServiceClient();
  if (result.ok) {
    await svc.from("accountant_packages").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", pkg.id);
    await svc.from("audit_log").insert({ actor_id: id, teacher_id: id, action: "accountant.package.sent", details: {} });
  } else {
    if (result.reason === "provider_error") await svc.from("accountant_packages").update({ status: "failed" }).eq("id", pkg.id);
    logEvent({ event: "accountant.send", status: "failed", code: result.reason });
  }
  revalidatePath("/accountant");
  redirect(`/accountant?start=${pkg.period_start}${result.ok ? "&sent=1" : `&error=${result.reason}`}`);
}
