import "server-only";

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
import { ZipWriter } from "./zip";

export const PACKAGE_BUCKET = "accountant-packages";
/** One email. In the mail a file grows by a third, and many mailboxes refuse more than 25MB. A larger package goes in several emails. */
export const MAX_EMAIL_BYTES = 18 * 1024 * 1024;
/** Above this the teacher downloads and sends the package. */
export const MAX_MAILED_BYTES = 250 * 1024 * 1024;
/** Storage keeps files of up to 50MB, so a package is kept in pieces and has no such limit itself. */
const PART_BYTES = 40 * 1024 * 1024;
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

/** In order, a few at a time: hundreds of files one by one would take too long, and all at once too much memory. */
async function inOrder<T, R>(items: T[], load: (item: T) => Promise<R>, use: (item: T, result: R) => Promise<void>) {
  for (let i = 0; i < items.length; i += 6) {
    const group = items.slice(i, i + 6);
    const loaded = await Promise.all(group.map(load));
    for (let j = 0; j < group.length; j++) await use(group[j], loaded[j]);
  }
}

const partPath = (teacherId: string, packageId: string, i: number) => `${teacherId}/${packageId}.zip.${i}`;
const partField = (packageId: string, i: number) => `package:${packageId}:${i}`;

/**
 * Builds and stores the zip for the period: the Excel summary, the original income
 * reports, and every counted expense document (the clean page, and the file as it was uploaded).
 * Nothing is left out: a file that cannot be read stops the package. Called only after the teacher
 * approved. Everything is decrypted here, in memory, and encrypted again before storage.
 */
export async function buildPackage(teacherId: string, period: Period, packageId: string): Promise<{ path: string; size: number; incomeDocs: number; expenseDocs: number; missing: number }> {
  const key = await getOrCreateDataKey(teacherId);
  const store = createServiceClient().storage.from(PACKAGE_BUCKET);
  const saved: string[] = [];
  const zip = new ZipWriter(PART_BYTES, async (part, i) => {
    const path = partPath(teacherId, packageId, i);
    saved.push(path);
    const { error } = await store.upload(path, encryptBytes(key, part, { teacherId, field: partField(packageId, i) }), { contentType: "application/octet-stream", upsert: false });
    if (error) throw new Error("storage_failed");
  });
  try {
    const counts = await fillPackage(teacherId, period, key, zip);
    await zip.finish();
    // The number of pieces is part of the saved path, so a missing piece is noticed.
    return { path: `${teacherId}/${packageId}.zip.parts-${zip.parts}`, size: zip.size, ...counts };
  } catch (e) {
    if (saved.length) await store.remove(saved);
    throw e;
  }
}

async function fillPackage(teacherId: string, period: Period, key: Buffer, zip: ZipWriter) {
  const svc = createServiceClient();
  const supabase = await createClient();
  const d = await loadPeriodData(teacherId, period);
  const att = attentionOf(period, d);
  const open = async (bucket: string, path: string, field: string) => {
    const { data: blob, error } = await svc.storage.from(bucket).download(path);
    if (error || !blob) throw new Error("storage_failed");
    return decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field });
  };

  // Income: originals of every report that has counted lines in the period, and the document rows.
  const counted = d.lines.filter((l) => l.counted);
  const reportIds = [...new Set(counted.map((l) => l.report_id))];
  if (reportIds.length) {
    const { data: reports, error: reportsErr } = await supabase.from("income_reports").select("id, source, period_start, period_end, file_path").in("id", reportIds);
    // A package with a missing original must not look complete.
    if (reportsErr || reports.length !== reportIds.length) throw new Error("reports_read_failed");
    for (const r of reports) {
      if (!r.file_path) continue;
      const bytes = await open("income-reports", r.file_path, `income_file:${r.id}`);
      const label = `${SOURCE_HE[r.source ?? ""] ?? "דוח"} ${r.period_start ?? ""} עד ${r.period_end ?? ""}`;
      await zip.add(`דוחות הכנסות/${safeName(label)} (${r.id.slice(0, 6)}).pdf`, bytes);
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
  await inOrder(countedPages, (p) => open(EXPENSE_BUCKET, p.image_path, `expense_page:${p.id}`), async (p, jpeg) => {
    const total = toAgorot(p.total_amount);
    const vat = toAgorot(p.vat_amount);
    const cat = (p.category ?? "other") as Category;
    let name = `${p.month.slice(0, 7)}/${p.doc_date ?? p.month}_${CATEGORY_HE[cat]}_${(total / 100).toFixed(2)}`;
    for (let n = 1; used.has(name); n++) name = `${name.replace(/_\d+$/, "")}_${n + 1}`;
    used.add(name);
    if (!firstName.has(p.upload_id)) firstName.set(p.upload_id, name);
    uploadOf.push(p.upload_id);
    const file = `${name}.jpg`;
    await zip.add(`מסמכי הוצאות/${file}`, jpeg);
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
      original: "",
    });
  });

  // The originals, unchanged. One file can hold several documents (a PDF of receipts), and then it appears once.
  const originals = new Map<string, string>();

  const uploadIds = [...firstName.keys()];
  const uploads: { id: string; file_path: string; file_kind: string }[] = [];
  for (let i = 0; i < uploadIds.length; i += 100) {
    const { data, error } = await supabase.from("expense_uploads").select("id, file_path, file_kind").in("id", uploadIds.slice(i, i + 100));
    if (error) throw new Error("uploads_read_failed");
    uploads.push(...data);
  }
  if (uploads.length !== uploadIds.length) throw new Error("uploads_read_failed");
  const byId = new Map(uploads.map((u) => [u.id, u]));
  await inOrder([...firstName], ([uploadId]) => open(EXPENSE_BUCKET, byId.get(uploadId)!.file_path, `expense_file:${uploadId}`), async ([uploadId, name], bytes) => {
    // Named after its document, or by the number of documents in it: the first one's name would hide the others.
    const inside = uploadOf.filter((u) => u === uploadId).length;
    const file = `מסמכי הוצאות - מקור/${inside > 1 ? `${name.split("/")[0]}/קובץ עם ${inside} מסמכים (${uploadId.slice(0, 6)})` : name}.${originalExtension(bytes, byId.get(uploadId)!.file_kind)}`;
    await zip.add(file, bytes);
    originals.set(uploadId, file);
  });
  expenseDocs.forEach((doc, i) => { doc.original = originals.get(uploadOf[i])!; });

  const summary = summarize(period.months, d.lines, d.pages);
  const workbook = await buildWorkbook({ period, summary, incomeDocs, expenseDocs, teacherName: d.profile.full_name, alphaVatFromTotal: d.alphaVatConfirmed && counted.some((l) => l.source === "alpha_drive") });
  await zip.add(`סיכום ${periodLabel(period).replace(/\//g, "-")}.xlsx`, workbook);
  logEvent({ event: "accountant.package", status: "built", step: String(period.months.length) });
  return { incomeDocs: incomeDocs.length, expenseDocs: expenseDocs.length, missing: att.expensesWaiting + att.expensesUnreadable + att.expensesPossibleDuplicate };
}

export function packageFileName(period: Period) {
  return `חבילה לרואה חשבון ${monthLabel(period.months[0])}${period.months.length > 1 ? ` עד ${monthLabel(period.months[period.months.length - 1])}` : ""}.zip`.replace(/\//g, "-");
}

/** The stored objects of a package. Packages from before 26.12.2026 are one object. */
function storedParts(teacherId: string, packageId: string, path: string): { path: string; field: string }[] {
  const n = Number(/\.zip\.parts-(\d+)$/.exec(path)?.[1] ?? 0);
  if (!n) return [{ path, field: `package:${packageId}` }];
  return Array.from({ length: n }, (_, i) => ({ path: partPath(teacherId, packageId, i), field: partField(packageId, i) }));
}

export async function removePackage(teacherId: string, packageId: string, path: string) {
  await createServiceClient().storage.from(PACKAGE_BUCKET).remove(storedParts(teacherId, packageId, path).map((p) => p.path));
}

/** Piece by piece, so a large package does not have to fit in memory. */
export async function* readPackage(teacherId: string, packageId: string, path: string): AsyncGenerator<Buffer> {
  const key = await getOrCreateDataKey(teacherId);
  const store = createServiceClient().storage.from(PACKAGE_BUCKET);
  for (const p of storedParts(teacherId, packageId, path)) {
    const { data: blob, error } = await store.download(p.path);
    if (error || !blob) throw new Error("storage_failed");
    yield decryptBytes(key, new Uint8Array(await blob.arrayBuffer()), { teacherId, field: p.field });
  }
}
