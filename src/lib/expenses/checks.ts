/**
 * Self-checks on what OCR read from one page. Pure functions, no I/O.
 * Only two outcomes need the teacher: a page we could not read, and a
 * possible duplicate (see duplicates.ts). Everything else is a soft note.
 */
import type { Extraction } from "./ocr/schema";

export const VAT_RATE = 0.18;

/**
 * What kind of document it is, or null when that is not clear: a plain receipt gives no VAT to deduct, yet this one shows VAT.
 * Often it is a tax invoice whose title was misread, and the VAT report then asks the teacher instead of dropping the VAT.
 */
export function sureDocumentType(read: Pick<Extraction, "document_type" | "vat_amount"> | null): Extraction["document_type"] | null {
  if (!read || (read.document_type === "receipt" && (read.vat_amount ?? 0) > 0)) return null;
  return read.document_type;
}

export type PageStatus = "accepted" | "unreadable";

export type Verdict = {
  status: PageStatus;
  /** Codes only (Hebrew text lives in messages.ts). */
  flags: string[];
  docDate: string | null;
  docTime: string | null;
  /** First day of the month the expense belongs to, YYYY-MM-01. */
  month: string;
  totalAgorot: number | null;
  vatAgorot: number | null;
};

const toAgorot = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 100));
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function validDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? m[0] : null;
}

export function validTime(s: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((s ?? "").trim());
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

/** Calendar date in Israel for a moment in time, YYYY-MM-DD. */
export function israelDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/** Does the printed VAT fit 18% of a total that includes VAT? Tolerates rounding and small exempt items. */
export function vatFits(totalAgorot: number, vatAgorot: number): boolean {
  const expected = Math.round((Math.abs(totalAgorot) * VAT_RATE) / (1 + VAT_RATE));
  return Math.abs(Math.abs(vatAgorot) - expected) <= Math.max(100, Math.round(Math.abs(totalAgorot) * 0.01));
}

/** Notes left on a page after the teacher typed its details: what they fixed goes away, and a new slip in the VAT is noted. */
export function flagsAfterEdit(before: string[], v: { totalAgorot: number; vatAgorot: number | null; vehicle: boolean }): string[] {
  const settled = ["not_readable", "missing_total", "declined", "not_expense", "missing_date", "date_in_future", "date_too_old", "vat_mismatch", "credit", "edited"];
  if (v.vatAgorot !== null) settled.push("vat_missing");
  if (v.vehicle) settled.push("fuel_no_vehicle");
  const out = before.filter((f) => !settled.includes(f));
  if (v.totalAgorot < 0) out.push("credit");
  if (v.vatAgorot && !vatFits(v.totalAgorot, v.vatAgorot)) out.push("vat_mismatch");
  return [...new Set([...out, "edited"])];
}

export function evaluatePage(
  read: Extraction | null,
  ctx: { uploadedAt: Date; now: Date; teacherNationalId?: string; /** YYYY-MM-01 the teacher chose when scanning */ fallbackMonth?: string | null },
): Verdict {
  const uploadMonth = ctx.fallbackMonth ?? monthOf(israelDate(ctx.uploadedAt));
  if (!read) {
    return { status: "unreadable", flags: ["declined"], docDate: null, docTime: null, month: uploadMonth, totalAgorot: null, vatAgorot: null };
  }
  const flags: string[] = [];
  const total = toAgorot(read.total_amount);
  const vat = toAgorot(read.vat_amount);
  let date = validDate(read.date);
  const time = validTime(read.time);

  let unreadable = false;
  if (!read.readable) (flags.push("not_readable"), (unreadable = true));
  if (!read.is_expense_document) (flags.push("not_expense"), (unreadable = true));
  if (total === null || total === 0) (flags.push("missing_total"), (unreadable = true));

  if (!date) flags.push("missing_date");
  else {
    const today = israelDate(ctx.now);
    const tooOld = new Date(ctx.now);
    tooOld.setUTCMonth(tooOld.getUTCMonth() - 18);
    if (date > today) (flags.push("date_in_future"), (date = null));
    else if (date < israelDate(tooOld)) flags.push("date_too_old");
  }

  if (total !== null && total < 0) flags.push("credit");
  if (total !== null && vat !== null && vat !== 0 && !vatFits(total, vat)) flags.push("vat_mismatch");
  if (read.document_type === "tax_invoice" && vat === null) flags.push("vat_missing");
  if (read.category === "fuel" && !read.vehicle_number) flags.push("fuel_no_vehicle");

  const teacher = digits(ctx.teacherNationalId);
  const customers = read.customer_business_ids.map(digits).filter(Boolean);
  if (teacher && customers.length && !customers.some((c) => c.padStart(9, "0") === teacher.padStart(9, "0"))) {
    flags.push("other_customer");
  }

  return {
    status: unreadable ? "unreadable" : "accepted",
    flags,
    docDate: date,
    docTime: time,
    month: date ? monthOf(date) : uploadMonth,
    totalAgorot: total,
    vatAgorot: vat,
  };
}
