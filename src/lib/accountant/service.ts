import "server-only";
import { zipSync } from "fflate";
import { decryptBytes, decryptWithKey, encryptBytes } from "@/lib/crypto/envelope";
import { logEvent } from "@/lib/log";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { selectAll } from "@/lib/supabase/select-all";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { BUCKET as EXPENSE_BUCKET } from "@/lib/expenses/ingest";
import { detectKind } from "@/lib/expenses/split";
import { withAlphaVat } from "@/lib/income/alpha-vat";
import { monthLabel, periodLabel, type Period } from "./period";
import { summarize, toAgorot, type Category, type ExpenseInput, type IncomeLineInput, type PeriodSummary } from "./summary";
import { CATEGORY_HE, buildWorkbook, type ExpenseDocRow, type IncomeDocRow } from "./workbook";

export const PACKAGE_BUCKET = "accountant-packages";
/** Resend accepts up to 40MB per email; stay below it. */
export const MAX_EMAIL_BYTES = 35 * 1024 * 1024;
/** Storage keeps files of up to 50MB; stay below it. Originals that would pass this are left out, and the package says so. */
export const MAX_PACKAGE_BYTES = 46 * 1024 * 1024;
const EXTENSION: Record<string, string> = { pdf: "pdf", jpeg: "jpg", camera: "jpg", png: "png", webp: "webp", zip: "zip" };
/** By the file's own first bytes, then by what was saved when it was uploaded. */
export const originalExtension = (b: Uint8Array, kind: string) => {
  const k = detectKind(b);
  return EXTENSION[k === "unknown" ? kind : k] ?? "bin";
};

const SOURCE_HE: Record<string, string> = { adi_mobile: "עדי מובייל", alpha_drive: "אלפא דרייב" };

export type Attention = {
  expensesWaiting: number; // pending / processing: not read yet
  expensesUnreadable: number;
  expensesPossibleDuplicate: number;
  incomeReportsToReview: number;
  monthsWithoutIncome: string[]; // YYYY-MM-01
};

export type Preview = {
  period: Period;
  summary: PeriodSummary;
  attention: Attention;
  accountantConfigured: boolean;
  /** Whether the teacher confirmed that Alpha Drive amounts include VAT, and whether the period has such lines. */
  alphaVatConfirmed: boolean;
  hasAlpha: boolean;
};

type IncomeRow = IncomeLineInput & {
  report_id: string;
  source: string;
  doc_type: string | null;
  doc_number: string;
  is_credit: boolean;
};
type ExpenseRow = ExpenseInput & {
  id: string;
  upload_id: string;
  doc_date: string | null;
  status: string;
  image_path: string;
  vendor_name_enc: string | null;
  vendor_business_id_enc: string | null;
  invoice_number_enc: string | null;
};

async function loadPeriodData(teacherId: string, period: Period) {
  const supabase = await createClient(); // Row Level Security: only this teacher's rows
  const [raw, pages, reviewReports, profile] = await Promise.all([
    selectAll<IncomeRow>(() =>
      supabase
        .from("income_lines")
        .select("id, report_id, source, doc_type, doc_number, doc_date, amount, vat, amount_before_vat, is_credit, counted", { count: "exact" })
        .gte("doc_date", period.start)
        .lte("doc_date", period.end),
    ),
    selectAll<ExpenseRow>(() =>
      supabase
        .from("expense_pages")
        .select("id, upload_id, status, category, doc_date, month, total_amount, vat_amount, counted, image_path, vendor_name_enc, vendor_business_id_enc, invoice_number_enc", { count: "exact" })
        .in("month", period.months),
    ),
    selectAll<object>(() => supabase.from("income_reports").select("id", { count: "exact" }).eq("status", "needs_review").is("reviewed_at", null)),
    supabase.from("teacher_profiles").select("full_name, accountant_email_enc, alpha_vat_included_at").eq("user_id", teacherId).maybeSingle(),
  ]);
  if (profile.error || !profile.data) throw new Error("profile_read_failed");
  const alphaVatConfirmed = profile.data.alpha_vat_included_at !== null;
  return {
    lines: raw.map((l) => withAlphaVat(l, alphaVatConfirmed)),
    pages,
    reviewReportIds: new Set(reviewReports.map((r) => r.id as string)),
    profile: profile.data,
    alphaVatConfirmed,
  };
}

function attentionOf(period: Period, d: Awaited<ReturnType<typeof loadPeriodData>>): Attention {
  const countStatus = (...s: string[]) => d.pages.filter((p) => s.includes(p.status)).length;
  const monthsWithIncome = new Set(d.lines.filter((l) => l.counted).map((l) => `${l.doc_date.slice(0, 7)}-01`));
  return {
    expensesWaiting: countStatus("pending", "processing"),
    expensesUnreadable: countStatus("unreadable"),
    expensesPossibleDuplicate: countStatus("possible_duplicate"),
    incomeReportsToReview: new Set(d.lines.filter((l) => d.reviewReportIds.has(l.report_id)).map((l) => l.report_id)).size,
    monthsWithoutIncome: period.months.filter((m) => !monthsWithIncome.has(m)),
  };
}

export const attentionCount = (a: Attention) =>
  a.expensesWaiting + a.expensesUnreadable + a.expensesPossibleDuplicate + a.incomeReportsToReview + a.monthsWithoutIncome.length;

export async function loadPreview(teacherId: string, period: Period): Promise<Preview> {
  const d = await loadPeriodData(teacherId, period);
  return {
    period,
    summary: summarize(period.months, d.lines, d.pages),
    attention: attentionOf(period, d),
    accountantConfigured: Boolean(d.profile.accountant_email_enc),
    alphaVatConfirmed: d.alphaVatConfirmed,
    hasAlpha: d.lines.some((l) => l.counted && l.source === "alpha_drive"),
  };
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "מסמך";

/**
 * Builds the zip for the period: the Excel summary, the original income
 * reports, and every counted expense document (the clean page, and the file as it was uploaded). Called only after the teacher
 * approved. Everything is decrypted here, in memory, and encrypted again before storage.
 */
export async function buildPackage(teacherId: string, period: Period): Promise<{ zip: Uint8Array; incomeDocs: number; expenseDocs: number; missing: number; originalsLeftOut: number }> {
  const key = await getOrCreateDataKey(teacherId);
  const svc = createServiceClient();
  const supabase = await createClient();
  const d = await loadPeriodData(teacherId, period);
  const att = attentionOf(period, d);
  const files: Record<string, Uint8Array> = {};

  // Income: originals of every report that has counted lines in the period, and the document rows.
  const counted = d.lines.filter((l) => l.counted);
  const reportIds = [...new Set(counted.map((l) => l.report_id))];
  if (reportIds.length) {
    const { data: reports, error: reportsErr } = await supabase.from("income_reports").select("id, source, period_start, period_end, file_path").in("id", reportIds);
    // A package with a missing original must not look complete.
    if (reportsErr || reports.length !== reportIds.length) throw new Error("reports_read_failed");
    for (const r of reports) {
      if (!r.file_path) continue;
      const { data: blob, error } = await svc.storage.from("income-reports").download(r.file_path);
      if (error || !blob) throw new Error("storage_failed");
      const bytes = decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `income_file:${r.id}` });
      const label = `${SOURCE_HE[r.source ?? ""] ?? "דוח"} ${r.period_start ?? ""} עד ${r.period_end ?? ""}`;
      files[`דוחות הכנסות/${safeName(label)} (${r.id.slice(0, 6)}).pdf`] = new Uint8Array(bytes);
    }
  }
  const incomeDocs: IncomeDocRow[] = counted.map((l) => ({
    date: l.doc_date,
    docType: l.doc_type,
    docNumber: l.doc_number,
    beforeVat: l.amount_before_vat === null ? null : toAgorot(l.amount_before_vat),
    vat: l.vat === null ? null : toAgorot(l.vat),
    total: toAgorot(l.amount),
    isCredit: l.is_credit,
    source: SOURCE_HE[l.source] ?? "",
  }));

  // Expenses: one image per counted document, named so the Excel row can point to it.
  const expenseDocs: ExpenseDocRow[] = [];
  const dec = (id: string, field: string, v: string | null) => (v ? decryptWithKey(key, v, { teacherId, field: `expense_${field}:${id}` }) : null);
  const countedPages = d.pages.filter((p) => p.counted).sort((a, b) => (a.doc_date ?? a.month).localeCompare(b.doc_date ?? b.month));
  const used = new Set<string>();
  const firstName = new Map<string, string>(); // upload -> the name of its first page, so the two folders read alike
  const uploadOf: string[] = []; // same order as expenseDocs
  for (const p of countedPages) {
    const { data: blob, error } = await svc.storage.from(EXPENSE_BUCKET).download(p.image_path);
    if (error || !blob) throw new Error("storage_failed");
    const jpeg = decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `expense_page:${p.id}` });
    const total = toAgorot(p.total_amount);
    const vat = toAgorot(p.vat_amount);
    const cat = (p.category ?? "other") as Category;
    let name = `${p.month.slice(0, 7)}/${p.doc_date ?? p.month}_${CATEGORY_HE[cat]}_${(total / 100).toFixed(2)}`;
    for (let n = 1; used.has(name); n++) name = `${name.replace(/_\d+$/, "")}_${n + 1}`;
    used.add(name);
    if (!firstName.has(p.upload_id)) firstName.set(p.upload_id, name);
    uploadOf.push(p.upload_id);
    const file = `${name}.jpg`;
    files[`מסמכי הוצאות/${file}`] = new Uint8Array(jpeg);
    expenseDocs.push({
      date: p.doc_date,
      month: p.month,
      vendor: dec(p.id, "vendor", p.vendor_name_enc),
      vendorBusinessId: dec(p.id, "vendor_id", p.vendor_business_id_enc),
      invoiceNumber: dec(p.id, "invoice", p.invoice_number_enc),
      category: cat,
      beforeVat: total - vat,
      vat,
      total,
      file: `מסמכי הוצאות/${file}`,
    });
  }

  // The originals, unchanged. One file can hold several documents (a PDF of receipts), and then it appears once.
  const originals = new Map<string, string>();
  let size = Object.values(files).reduce((n, f) => n + f.length, 0);
  const uploadIds = [...firstName.keys()];
  const uploads: { id: string; file_path: string; file_kind: string }[] = [];
  for (let i = 0; i < uploadIds.length; i += 100) {
    const { data, error } = await supabase.from("expense_uploads").select("id, file_path, file_kind").in("id", uploadIds.slice(i, i + 100));
    if (error) throw new Error("uploads_read_failed");
    uploads.push(...data);
  }
  if (uploads.length !== uploadIds.length) throw new Error("uploads_read_failed");
  const byId = new Map(uploads.map((u) => [u.id, u]));
  for (const [uploadId, name] of firstName) {
    const u = byId.get(uploadId)!;
    const { data: blob, error } = await svc.storage.from(EXPENSE_BUCKET).download(u.file_path);
    if (error || !blob) throw new Error("storage_failed");
    if (size + blob.size > MAX_PACKAGE_BYTES) continue;
    const bytes = new Uint8Array(decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `expense_file:${u.id}` }));
    const file = `מסמכי הוצאות - מקור/${name}.${originalExtension(bytes, u.file_kind)}`;
    files[file] = bytes;
    originals.set(uploadId, file);
    size += bytes.length;
  }
  expenseDocs.forEach((doc, i) => { doc.original = originals.get(uploadOf[i]) ?? null; });

  const summary = summarize(period.months, d.lines, d.pages);
  const workbook = await buildWorkbook({ period, summary, incomeDocs, expenseDocs, teacherName: d.profile.full_name, alphaVatFromTotal: d.alphaVatConfirmed && counted.some((l) => l.source === "alpha_drive") });
  files[`סיכום ${periodLabel(period)}.xlsx`] = new Uint8Array(workbook);

  const zip = zipSync(files, { level: 1 });
  logEvent({ event: "accountant.package", status: "built", step: String(period.months.length) });
  return { zip, incomeDocs: incomeDocs.length, expenseDocs: expenseDocs.length, missing: att.expensesWaiting + att.expensesUnreadable + att.expensesPossibleDuplicate, originalsLeftOut: firstName.size - originals.size };
}

export function packageFileName(period: Period) {
  return `חבילה לרואה חשבון ${monthLabel(period.months[0])}${period.months.length > 1 ? ` עד ${monthLabel(period.months[period.months.length - 1])}` : ""}.zip`.replace(/\//g, "-");
}

export async function storePackage(teacherId: string, packageId: string, zip: Uint8Array): Promise<string> {
  const key = await getOrCreateDataKey(teacherId);
  const path = `${teacherId}/${packageId}.zip.enc`;
  const { error } = await createServiceClient()
    .storage.from(PACKAGE_BUCKET)
    .upload(path, encryptBytes(key, zip, { teacherId, field: `package:${packageId}` }), { contentType: "application/octet-stream", upsert: false });
  if (error) throw new Error("storage_failed");
  return path;
}

export async function readPackage(teacherId: string, packageId: string, path: string): Promise<Buffer> {
  const key = await getOrCreateDataKey(teacherId);
  const { data: blob, error } = await createServiceClient().storage.from(PACKAGE_BUCKET).download(path);
  if (error || !blob) throw new Error("storage_failed");
  return decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: `package:${packageId}` });
}
