"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { israelToday } from "@/lib/accountant/period";
import { signedInTeacher } from "@/lib/expenses/view";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { isOpen } from "@/lib/tax/deadlines";
import { loadDeadlines } from "@/lib/tax/load";
import { loadVatReport } from "@/lib/tax/load-vat";

/** The browser only names a deadline; the period itself comes from the teacher's own list. */
async function findDeadline(formData: FormData) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const loaded = await loadDeadlines(teacherId);
  const d = loaded?.deadlines.find((x) => x.kind === formData.get("kind") && x.periodEnd === formData.get("periodEnd"));
  return { teacherId, d };
}

export async function markFiled(formData: FormData) {
  const { teacherId, d } = await findDeadline(formData);
  if (!d || !isOpen(d, israelToday())) redirect("/deadlines");
  const supabase = await createClient();
  // The numbers as they are now are kept with the mark, so a later change in the documents can be noticed.
  // A mark without them is still fine: the teacher may have filed with their own numbers.
  const vat = d.kind === "vat" ? await loadVatReport(teacherId, d.periodEnd.slice(0, 7)).catch(() => null) : null;
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  const figures = vat && vat.report.blockers.length === 0 ? { ...vat.report.figures, confirmation: /^\d{1,20}$/.test(confirmation) ? confirmation : null } : null;
  const { error } = await supabase.from("tax_filings").insert({ teacher_id: teacherId, kind: d.kind, period_start: d.periodStart, period_end: d.periodEnd, figures });
  // 23505: already marked, for example by a second tap.
  if (error && error.code !== "23505") {
    logEvent({ event: "tax.mark_filed", status: "db_failed", code: error.code });
    redirect("/deadlines?error=1");
  }
  revalidatePath("/deadlines");
  revalidatePath("/home");
  revalidatePath("/vat");
  redirect("/deadlines");
}

export async function unmarkFiled(formData: FormData) {
  const { teacherId, d } = await findDeadline(formData);
  if (!d) redirect("/deadlines");
  const supabase = await createClient();
  // The mark may be of a longer period that covers this one.
  const { error } = await supabase
    .from("tax_filings")
    .delete()
    .eq("teacher_id", teacherId)
    .eq("kind", d.kind)
    .lte("period_start", d.periodStart)
    .gte("period_end", d.periodEnd);
  if (error) {
    logEvent({ event: "tax.unmark_filed", status: "db_failed", code: error.code });
    redirect("/deadlines?error=1");
  }
  revalidatePath("/deadlines");
  revalidatePath("/vat");
  revalidatePath("/home");
  redirect("/deadlines");
}
