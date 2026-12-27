"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { periodContaining, periodFromRange, periodLabel } from "@/lib/accountant/period";
import { MAX_EMAIL_BYTES, MAX_MAILED_BYTES, buildPackage, packageFileName, readPackage, removePackage } from "@/lib/accountant/service";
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
  const { data: profile, error } = await supabase.from("teacher_profiles").select("report_period_months").eq("user_id", teacherId).maybeSingle();
  if (error || !profile) throw new Error("profile_read_failed");
  const month = Number(start.slice(5, 7));
  if (month < 1 || month > 12) redirect("/accountant");
  const period = periodContaining(Number(start.slice(0, 4)), month, profile.report_period_months);
  if (period.start !== start) redirect("/accountant");
  return period;
}

/** Teacher approved the numbers: build the package and keep it, not sent yet. */
export async function approvePackage(formData: FormData) {
  const { supabase, id } = await teacher();
  const period = await resolvePeriod(supabase, id, String(formData.get("start") ?? ""));
  const packageId = randomUUID();
  const built = await buildPackage(id, period, packageId).catch((e) => {
    logEvent({ event: "accountant.package", status: "failed", code: e instanceof Error ? e.message.slice(0, 40) : "unknown" });
    return null;
  });
  if (!built) redirect(`/accountant?start=${period.start}&error=build_failed`);
  const svc = createServiceClient();
  const { error } = await svc.from("accountant_packages").insert({
    id: packageId,
    teacher_id: id,
    period_start: period.start,
    period_end: period.end,
    file_path: built.path,
    file_size: built.size,
    income_docs: built.incomeDocs,
    expense_docs: built.expenseDocs,
    missing_docs: built.missing,
  });
  if (error) {
    await removePackage(id, packageId, built.path);
    logEvent({ event: "accountant.package", status: "db_failed", code: error.code });
    redirect(`/accountant?start=${period.start}&error=build_failed`);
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
  const { data: pkg, error: pkgErr } = await supabase
    .from("accountant_packages")
    .select("id, period_start, period_end, status, file_path, file_size")
    .eq("id", packageId)
    .maybeSingle();
  if (pkgErr) redirect("/accountant?error=provider_error");
  if (!pkg) redirect("/accountant");
  if (pkg.status === "sent") redirect(`/accountant?start=${pkg.period_start}&sent=1`); // a second tap: say it was sent, not nothing

  const { data: profile, error: profileErr } = await supabase.from("teacher_profiles").select("full_name, accountant_email_enc").eq("user_id", id).maybeSingle();
  if (profileErr) redirect(`/accountant?start=${pkg.period_start}&error=provider_error`);
  const secrets = await decryptFields(id, { accountant_email: profile?.accountant_email_enc ?? null });
  const to = secrets.accountant_email;
  if (!to || !profile) redirect(`/accountant?start=${pkg.period_start}&error=no_accountant`);

  const period = periodFromRange(pkg.period_start, pkg.period_end);
  if (pkg.file_size > MAX_MAILED_BYTES) redirect(`/accountant?start=${pkg.period_start}&error=too_large`);
  const pieces: Buffer[] = [];
  try {
    for await (const piece of readPackage(id, pkg.id, pkg.file_path)) pieces.push(piece);
  } catch {
    pieces.length = 0;
  }
  if (!pieces.length) {
    logEvent({ event: "accountant.send", status: "read_failed" });
    redirect(`/accountant?start=${pkg.period_start}&error=provider_error`);
  }
  const result = await sendPackageEmail({
    packageId: pkg.id,
    to,
    teacherName: profile.full_name,
    periodText: periodLabel(period),
    fileName: packageFileName(period),
    zip: Buffer.concat(pieces),
    maxBytes: MAX_EMAIL_BYTES,
  });

  const svc = createServiceClient();
  let error: string | null = null;
  if (result.ok) {
    const { error: saveErr } = await svc.from("accountant_packages").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", pkg.id);
    if (saveErr) {
      error = "sent_not_saved";
      logEvent({ event: "accountant.send", status: "mark_failed", code: saveErr.code });
    }
    await svc.from("audit_log").insert({ actor_id: id, teacher_id: id, action: "accountant.package.sent", details: {} });
  } else {
    error = result.reason;
    // Never over a package that another tap has already sent.
    if (result.reason === "provider_error") await svc.from("accountant_packages").update({ status: "failed" }).eq("id", pkg.id).neq("status", "sent");
    logEvent({ event: "accountant.send", status: "failed", code: result.reason });
  }
  revalidatePath("/accountant");
  redirect(`/accountant?start=${pkg.period_start}${error ? `&error=${error}` : "&sent=1"}`);
}
