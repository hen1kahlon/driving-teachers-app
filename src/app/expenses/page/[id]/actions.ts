"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseAmount } from "@/lib/amount";
import { encryptWithKey } from "@/lib/crypto/envelope";
import { flagsAfterEdit, validDate } from "@/lib/expenses/checks";
import { BUCKET } from "@/lib/expenses/ingest";
import { CATEGORIES } from "@/lib/expenses/ocr/schema";
import { signedInTeacher } from "@/lib/expenses/view";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";

async function audit(teacherId: string, action: string, details: Record<string, unknown>) {
  const { error } = await createServiceClient().from("audit_log").insert({ actor_id: teacherId, teacher_id: teacherId, action, details });
  if (error) logEvent({ event: action, status: "audit_failed", code: error.code });
}

/** Teacher's answer on a possible duplicate: a separate expense (count it) or a duplicate (don't). */
export async function resolveDuplicate(pageId: string, choice: "separate" | "duplicate") {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data: page, error: readErr } = await supabase.from("expense_pages").select("status, flags").eq("id", pageId).maybeSingle();
  if (readErr) redirect(`/expenses/page/${pageId}?e=save`);
  if (!page || page.status !== "possible_duplicate") return;
  const { data: saved, error } = await supabase
    .from("expense_pages")
    .update({
      status: choice === "separate" ? "accepted" : "duplicate",
      duplicate_of: choice === "separate" ? null : undefined,
      flags: (page.flags as string[]).filter((f) => choice === "duplicate" || f !== "possible_duplicate"),
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", pageId)
    .select("id");
  if (error || !saved.length) redirect(`/expenses/page/${pageId}?e=save`);
  await audit(teacherId, "expense.duplicate.resolved", { choice });
  revalidatePath("/expenses");
  redirect(`/expenses/page/${pageId}`);
}

const amount = (message: string) =>
  z.string({ error: message }).transform((v, ctx) => {
    const n = parseAmount(v);
    if (n === null) ctx.addIssue({ code: "custom", message });
    return n ?? 0;
  });
const manualSchema = z.object({
  vendor: z.string().trim().max(120, { error: "שם הספק ארוך מדי" }).optional(),
  date: z.string({ error: "צריך תאריך תקין" }).refine((v) => Boolean(validDate(v)), { message: "צריך תאריך תקין" }),
  total: amount("הסכום לא ברור. אפשר לכתוב למשל 1234.50 או 1,234.50").refine((v) => v !== 0, { message: "צריך סכום שונה מאפס" }),
  vat: z.preprocess((v) => (typeof v === "string" && !v.trim() ? undefined : v), amount('סכום המע"מ לא ברור. אפשר לכתוב למשל 188.31, או להשאיר ריק').optional()),
  category: z.enum(CATEGORIES, { error: "צריך לבחור סוג הוצאה" }),
  vehicle: z.string().trim().max(20, { error: "מספר הרכב ארוך מדי" }).optional(),
}).refine((v) => v.vat === undefined || Math.abs(v.vat) < Math.abs(v.total), { message: 'המע"מ צריך להיות קטן מהסכום הכולל' });

export type ManualState = { error?: string } | undefined;

/** The teacher types the details of a page we could not read, or corrects a page we read. */
export async function saveManual(pageId: string, _prev: ManualState, form: FormData): Promise<ManualState> {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const parsed = manualSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "חסרים פרטים" };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: page, error: readErr } = await supabase.from("expense_pages").select("id, status, flags").eq("id", pageId).maybeSingle();
  if (readErr) return { error: "השמירה נכשלה. נסה/י שוב." };
  if (!page) return { error: "העמוד לא נמצא" };
  const key = await getOrCreateDataKey(teacherId);
  const enc = (field: string, value?: string) => (value ? encryptWithKey(key, value, { teacherId, field: `expense_${field}:${pageId}` }) : null);
  const keepStatus = page.status === "possible_duplicate" || page.status === "duplicate";
  const { data: saved, error } = await supabase
    .from("expense_pages")
    .update({
      status: keepStatus ? page.status : "accepted",
      processing_started_at: null,
      doc_date: v.date,
      month: `${v.date.slice(0, 7)}-01`,
      total_amount: v.total.toFixed(2),
      vat_amount: v.vat === undefined ? null : v.vat.toFixed(2),
      category: v.category,
      vendor_name_enc: enc("vendor", v.vendor),
      vehicle_number_enc: enc("vehicle", v.vehicle),
      edited_by_teacher: true,
      flags: flagsAfterEdit(page.flags as string[], {
        totalAgorot: Math.round(v.total * 100),
        vatAgorot: v.vat === undefined ? null : Math.round(v.vat * 100),
        vehicle: Boolean(v.vehicle),
      }),
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", pageId)
    .select("id");
  if (error || !saved.length) return { error: "השמירה נכשלה. נסה/י שוב." };
  await audit(teacherId, "expense.page.edited", { status_before: page.status });
  revalidatePath("/expenses");
  redirect(`/expenses/page/${pageId}`);
}

/** Deletes a page (and its file when it was the last page of that file). */
export async function deletePage(pageId: string) {
  const teacherId = await signedInTeacher();
  if (!teacherId) redirect("/login");
  const supabase = await createClient();
  const { data: page, error: readErr } = await supabase.from("expense_pages").select("id, upload_id, image_path").eq("id", pageId).maybeSingle();
  if (readErr) redirect(`/expenses/page/${pageId}?e=delete`);
  if (!page) redirect("/expenses");
  const svc = createServiceClient();
  // The secret key can delete anything, so only files in the teacher's own folder are allowed.
  const own = (path: string | null | undefined): path is string => Boolean(path?.startsWith(`${teacherId}/`));
  const removeFile = async (path: string | null | undefined) => {
    if (!own(path)) return;
    const { error } = await svc.storage.from(BUCKET).remove([path]);
    if (error) logEvent({ event: "expense.page.delete", status: "file_left" });
  };
  // A file goes only after its row is really gone, so nothing stays listed without its picture.
  const { data: gone, error } = await supabase.from("expense_pages").delete().eq("id", pageId).select("id");
  if (error || !gone.length) redirect(`/expenses/page/${pageId}?e=delete`);
  await removeFile(page.image_path);
  const { count, error: countErr } = await supabase.from("expense_pages").select("id", { count: "exact", head: true }).eq("upload_id", page.upload_id);
  if (!countErr && count === 0) {
    const { data: ups, error: upErr } = await supabase.from("expense_uploads").delete().eq("id", page.upload_id).select("file_path");
    if (upErr) logEvent({ event: "expense.page.delete", status: "upload_left", code: upErr.code });
    await removeFile(ups?.[0]?.file_path);
  }
  await audit(teacherId, "expense.page.deleted", {});
  revalidatePath("/expenses");
  redirect("/expenses?deleted=1");
}
