"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signedInTeacher } from "@/lib/expenses/view";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

/** The teacher says once whether the amounts in Alpha Drive reports include VAT. Can be taken back at any time. */
export async function setAlphaVatIncluded(included: boolean) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teacher_profiles")
    .update({ alpha_vat_included_at: included ? new Date().toISOString() : null })
    .eq("user_id", teacherId)
    .select("user_id");
  if (error || !data.length) {
    logEvent({ event: "income.alpha_vat", status: "failed", code: error?.code ?? "no_profile" });
    throw new Error("alpha_vat_save_failed");
  }
  logEvent({ event: "income.alpha_vat", status: included ? "confirmed" : "withdrawn" });
  revalidatePath("/", "layout");
}
