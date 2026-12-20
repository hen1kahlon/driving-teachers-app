import type { Agorot, ParsedLine, ParsedReport, PrintedTotal } from "./types";

/**
 * Checks run on every report. Stored check results carry codes, row positions
 * and amounts only: never names or id numbers.
 *
 * Only two things stop a report (Hen's rule): a real difference between the
 * printed total and the total computed from the rows, or an unrecognized
 * format. Everything else is a soft warning that the teacher can look at.
 */
export type CheckCode =
  // stop the report
  | "total_mismatch"
  | "unknown_format"
  | "ambiguous_format"
  | "no_text_layer"
  | "not_pdf"
  | "no_rows"
  // soft warnings
  | "unreadable_rows"
  | "no_summary_row"
  | "row_vat_mismatch"
  | "paid_differs_from_invoice"
  | "duplicate_doc_number"
  | "possible_duplicate"
  | "row_number_gap"
  | "doc_number_gap"
  | "doc_number_out_of_order"
  | "date_out_of_period"
  | "teacher_id_mismatch"
  | "already_imported"
  // information only
  | "credits"
  | "summary_rounded";

export interface CheckResult {
  code: CheckCode;
  /** 1-based row positions in the report. */
  rows?: number[];
  /** Pairs of rows, for possible duplicates. */
  pairs?: [number, number][];
  column?: string;
  computed?: Agorot;
  printed?: Agorot;
  count?: number;
}

export type ReportStatus = "accepted" | "needs_review" | "rejected";

export interface CheckOutcome {
  status: ReportStatus;
  stops: CheckResult[];
  warnings: CheckResult[];
  info: CheckResult[];
  totals: { amount: Agorot; vat?: Agorot; beforeVat?: Agorot; invoiceAmount?: Agorot; lines: number; credits: Agorot };
}

const sum = (lines: ParsedLine[], f: (l: ParsedLine) => Agorot | undefined) =>
  lines.reduce((s, l) => s + (f(l) ?? 0), 0);

/** One unit at the printed precision (0.1 ₪ for one decimal), at least one agora. */
function tolerance(p: PrintedTotal): Agorot {
  return Math.max(1, 10 ** (2 - Math.min(p.decimals, 2)));
}

export function runChecks(
  report: ParsedReport,
  ctx: { teacherNationalId?: string; alreadyImportedDocNumbers?: Set<string> } = {},
): CheckOutcome {
  const lines = report.lines;
  const stops: CheckResult[] = [];
  const warnings: CheckResult[] = [];
  const info: CheckResult[] = [];

  const totals: CheckOutcome["totals"] = {
    amount: sum(lines, (l) => l.amount),
    lines: lines.length,
    credits: sum(lines.filter((l) => l.isCredit), (l) => l.amount),
  };
  if (lines.some((l) => l.vat !== undefined)) totals.vat = sum(lines, (l) => l.vat);
  if (lines.some((l) => l.beforeVat !== undefined)) totals.beforeVat = sum(lines, (l) => l.beforeVat);
  if (lines.some((l) => l.invoiceAmount !== undefined)) totals.invoiceAmount = sum(lines, (l) => l.invoiceAmount);

  if (!lines.length) stops.push({ code: "no_rows" });

  // 1. Totals: computed from the rows, compared with the printed summary within rounding.
  const printedEntries = Object.entries(report.printed) as [keyof typeof totals, PrintedTotal][];
  if (!printedEntries.length) warnings.push({ code: "no_summary_row" });
  let rounded = false;
  for (const [column, p] of printedEntries) {
    const computed = totals[column];
    if (typeof computed !== "number") continue;
    if (Math.abs(computed - p.agorot) > tolerance(p)) {
      stops.push({ code: "total_mismatch", column, computed, printed: p.agorot });
    } else if (computed !== p.agorot) {
      rounded = true;
    }
  }
  if (rounded) info.push({ code: "summary_rounded" });

  if (report.unreadableRows.length) warnings.push({ code: "unreadable_rows", rows: report.unreadableRows });

  // 2. Row arithmetic.
  const vatOff = lines.filter(
    (l) => l.beforeVat !== undefined && l.vat !== undefined && Math.abs(l.beforeVat + l.vat - l.amount) > 1,
  );
  if (vatOff.length) warnings.push({ code: "row_vat_mismatch", rows: vatOff.map((l) => l.index) });
  const paidOff = lines.filter((l) => l.invoiceAmount !== undefined && l.invoiceAmount !== l.amount);
  if (paidOff.length) warnings.push({ code: "paid_differs_from_invoice", rows: paidOff.map((l) => l.index) });

  // 3. Duplicates.
  const byDoc = new Map<string, number[]>();
  for (const l of lines) byDoc.set(l.docNumber, [...(byDoc.get(l.docNumber) ?? []), l.index]);
  const dupDocs = [...byDoc.values()].filter((v) => v.length > 1).flat();
  if (dupDocs.length) warnings.push({ code: "duplicate_doc_number", rows: dupDocs });

  const pairs: [number, number][] = [];
  const seen = new Map<string, ParsedLine>();
  for (const l of lines) {
    const who = l.customerId || l.customerName;
    const key = `${who}|${l.date}|${l.amount}`;
    const prev = seen.get(key);
    if (prev && prev.docNumber !== l.docNumber) pairs.push([prev.index, l.index]);
    seen.set(key, l);
  }
  if (pairs.length) warnings.push({ code: "possible_duplicate", pairs });

  if (ctx.alreadyImportedDocNumbers?.size) {
    const again = lines.filter((l) => ctx.alreadyImportedDocNumbers!.has(l.docNumber));
    if (again.length) warnings.push({ code: "already_imported", rows: again.map((l) => l.index) });
  }

  // 4. Numbering (soft: numbering is shared by every document in the software).
  const rowNums = lines.map((l) => l.rowNumber).filter((n): n is number => n !== undefined);
  if (rowNums.length) {
    const missing = rowNums.slice(1).filter((n, i) => n !== rowNums[i] + 1).length;
    if (missing) warnings.push({ code: "row_number_gap", count: missing });
  }
  const docNums = lines.map((l) => Number(l.docNumber)).filter((n) => Number.isFinite(n));
  if (docNums.length > 1) {
    let gaps = 0;
    const outOfOrder: number[] = [];
    for (let i = 1; i < docNums.length; i++) {
      if (docNums[i] < docNums[i - 1]) outOfOrder.push(lines[i].index);
      else if (docNums[i] > docNums[i - 1] + 1) gaps++;
    }
    if (gaps) warnings.push({ code: "doc_number_gap", count: gaps });
    if (outOfOrder.length) warnings.push({ code: "doc_number_out_of_order", rows: outOfOrder });
  }

  // 5. Dates and identity.
  if (report.period) {
    const out = lines.filter((l) => l.date < report.period!.start || l.date > report.period!.end);
    if (out.length) warnings.push({ code: "date_out_of_period", rows: out.map((l) => l.index) });
  }
  if (ctx.teacherNationalId && report.teacherIdInHeader && report.teacherIdInHeader !== ctx.teacherNationalId) {
    warnings.push({ code: "teacher_id_mismatch" });
  }

  // 6. Credits are normal: counted in the totals, listed for the teacher.
  const credits = lines.filter((l) => l.isCredit);
  if (credits.length) info.push({ code: "credits", rows: credits.map((l) => l.index), computed: totals.credits });

  const status: ReportStatus = stops.length ? "rejected" : warnings.length ? "needs_review" : "accepted";
  return { status, stops, warnings, info, totals };
}
