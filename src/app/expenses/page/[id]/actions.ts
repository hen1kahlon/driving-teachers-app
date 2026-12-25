"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { encryptWithKey } from "@/lib/crypto/envelope";
import { validDate } from "@/lib/expenses/checks";
import { BUCKET } from "@/lib/expenses/ingest";
import { CATEGORIES } from "@/lib/expenses/ocr/schema";
import { signedInTeacher } from "@/lib/expenses/view";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

async function audit(teacherId: string, action: string, details: Record<string, unknown>) {
  await createServiceClient().from("audit_log").insert({ actor_id: teacherId, teacher_id: teacherId, action, details });
}

/** Teacher's answer on a possible duplicate: a separate expense (count it) or a duplicate (don't). */
export async function resolveDuplicate(pageId: string, choice: "separate" | "duplicate") {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data: page } = await supabase.from("expense_pages").select("status, flags").eq("id", pageId).maybeSingle();
  if (!page || page.status !== "possible_duplicate") return;
  await supabase
    .from("expense_pages")
    .update({
      status: choice === "separate" ? "accepted" : "duplicate",
      duplicate_of: choice === "separate" ? null : undefined,
      flags: (page.flags as string[]).filter((f) => choice === "duplicate" || f !== "possible_duplicate"),
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", pageId);
  await audit(teacherId, "expense.duplicate.resolved", { choice });
  revalidatePath("/expenses");
  redirect(`/expenses/page/${pageId}`);
}

const manualSchema = z.object({
  vendor: z.string().trim().max(120).optional(),
  date: z.string().refine((v) => Boolean(validDate(v)), { message: "צריך תאריך תקין" }),
  total: z.coerce.number().refine((v) => Number.isFinite(v) && v !== 0 && Math.abs(v) < 1_000_000, { message: "צריך סכום" }),
  vat: z.union([z.literal(""), z.coerce.number().refine((v) => Number.isFinite(v) && Math.abs(v) < 1_000_000)]).optional(),
  category: z.enum(CATEGORIES),
  vehicle: z.string().trim().max(20).optional(),
});

export type ManualState = { error?: string } | undefined;

/** The teacher types the details of a page we could not read, or corrects a page we read. */
export async function saveManual(pageId: string, _prev: ManualState, form: FormData): Promise<ManualState> {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const parsed = manualSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "חסרים פרטים" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: page } = await supabase.from("expense_pages").select("id, status, flags").eq("id", pageId).maybeSingle();
  if (!page) return { error: "העמוד לא נמצא" };
  const key = await getOrCreateDataKey(teacherId);
  const enc = (field: string, value?: string) => (value ? encryptWithKey(key, value, { teacherId, field: `expense_${field}:${pageId}` }) : null);
  const keepStatus = page.status === "possible_duplicate" || page.status === "duplicate";
  const { error } = await supabase
    .from("expense_pages")
    .update({
      status: keepStatus ? page.status : "accepted",
      doc_date: v.date,
      month: `${v.date.slice(0, 7)}-01`,
      total_amount: v.total.toFixed(2),
      vat_amount: v.vat === "" || v.vat === undefined ? null : v.vat.toFixed(2),
      category: v.category,
      vendor_name_enc: enc("vendor", v.vendor),
      vehicle_number_enc: enc("vehicle", v.vehicle),
      edited_by_teacher: true,
      flags: [...new Set([...(page.flags as string[]).filter((f) => !["not_readable", "missing_total", "declined", "not_expense", "missing_date", "date_in_future"].includes(f)), "edited"])],
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", pageId);
  if (error) return { error: "השמירה נכשלה. נסה שוב." };
  await audit(teacherId, "expense.page.edited", { status_before: page.status });
  revalidatePath("/expenses");
  redirect(`/expenses/page/${pageId}`);
}

/** Deletes a page (and its file when it was the last page of that file). */
export async function deletePage(pageId: string) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data: page } = await supabase.from("expense_pages").select("id, upload_id, image_path").eq("id", pageId).maybeSingle();
  if (!page) redirect("/expenses");
  const svc = createServiceClient();
  // The secret key can delete anything, so only files in the teacher's own folder are allowed.
  const own = (path: string | null | undefined): path is string => Boolean(path?.startsWith(`${teacherId}/`));
  await supabase.from("expense_pages").delete().eq("id", pageId);
  if (own(page.image_path)) await svc.storage.from(BUCKET).remove([page.image_path]);
  const { count } = await supabase.from("expense_pages").select("id", { count: "exact", head: true }).eq("upload_id", page.upload_id);
  if (!count) {
    const { data: up } = await supabase.from("expense_uploads").select("file_path").eq("id", page.upload_id).maybeSingle();
    await supabase.from("expense_uploads").delete().eq("id", page.upload_id);
    const original = up?.file_path;
    if (own(original)) await svc.storage.from(BUCKET).remove([original]);
  }
  await audit(teacherId, "expense.page.deleted", {});
  revalidatePath("/expenses");
  redirect("/expenses?deleted=1");
}
