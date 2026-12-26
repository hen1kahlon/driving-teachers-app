"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CATEGORIES } from "@/lib/accountant/summary";
import { encryptWithKey } from "@/lib/crypto/envelope";
import { signedInTeacher } from "@/lib/expenses/view";
import { logEvent } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { VAT_SHARES, type VatShares } from "@/lib/tax/vat-report";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

const share = z.enum(VAT_SHARES);

/** The teacher's answer for each kind of expense. A kind that was left empty stays without an answer. */
export async function saveShares(month: string, form: FormData) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const back = `/vat?month=${/^\d{4}-\d{2}$/.test(month) ? month : ""}`;
  const shares: VatShares = {};
  for (const c of CATEGORIES) {
    const v = share.safeParse(form.get(c));
    if (v.success) shares[c] = v.data;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("teacher_profiles").update({ vat_shares: shares }).eq("user_id", teacherId).select("user_id");
  if (error || !data.length) {
    logEvent({ event: "tax.vat_shares", status: "db_failed", code: error?.code ?? "no_profile" });
    redirect(`${back}&error=1`);
  }
  revalidatePath("/vat");
  redirect(back);
}

const pageSchema = z.object({
  documentType: z.enum(["tax_invoice", "tax_invoice_receipt", "receipt", "credit_note", "other"]).optional().catch(undefined),
  share: share.nullable().catch(null),
  equipment: z.literal("on").optional().catch(undefined),
  // Israel's allocation number has nine digits. Anything else is refused, not trimmed.
  allocation: z.string().trim().regex(/^(\d{9})?$/).default(""),
});

/** The answers about the VAT of one document. */
export async function savePageVat(pageId: string, form: FormData) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  if (!/^[0-9a-f-]{36}$/.test(pageId)) redirect("/expenses");
  const v = pageSchema.safeParse(Object.fromEntries(form));
  if (!v.success) redirect(`/expenses/page/${pageId}?e=allocation`);
  const key = await getOrCreateDataKey(teacherId);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("expense_pages")
    .update({
      ...(v.data.documentType ? { document_type: v.data.documentType } : {}),
      vat_share: v.data.share,
      is_equipment: v.data.equipment === "on",
      allocation_number_enc: v.data.allocation ? encryptWithKey(key, v.data.allocation, { teacherId, field: `expense_allocation:${pageId}` }) : null,
    })
    .eq("id", pageId)
    .select("id, month");
  if (error || !data.length) redirect(`/expenses/page/${pageId}?e=save`);
  revalidatePath("/vat");
  redirect(`/vat?month=${String(data[0].month).slice(0, 7)}`);
}
