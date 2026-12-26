// The periodic VAT report and the income tax advance by rate, from documents that were already read. Pure.
// Nothing is guessed: whatever is unclear becomes a blocker, and there is no report while there is one.
// The rules and their sources: docs/tax-rules.md, sections 2, 4 and 5.

import { toAgorot, type Category } from "@/lib/accountant/summary";
import { findRule } from "./rules";

export const VAT_SHARES = ["full", "two_thirds", "quarter", "none"] as const;
export type VatShare = (typeof VAT_SHARES)[number];
export type VatShares = Partial<Record<Category, VatShare>>;

export const SHARE_HE: Record<VatShare, string> = {
  full: "רק לעבודה: כל המע\"מ",
  two_thirds: "בעיקר לעבודה, וגם פרטי: שני שלישים",
  quarter: "בעיקר פרטי, וגם לעבודה: רבע",
  none: "לא לנכות מע\"מ",
};

export type VatIncome = { doc_date: string; source: string; amount: string | number; vat: string | number | null; amount_before_vat: string | number | null; counted: boolean };

export type VatExpense = {
  id: string;
  status: string;
  category: Category | null;
  documentType: string | null;
  docDate: string | null;
  total: string | number | null;
  vat: string | number | null;
  flags: string[];
  share: VatShare | null;
  isEquipment: boolean;
  hasAllocation: boolean;
  /** The supplier's business number and the invoice number: without both it is not a tax invoice to deduct by. */
  hasInvoiceDetails: boolean;
};

export type AskCode = "waiting" | "duplicate" | "no_date" | "doc_type" | "vat_missing" | "vat_mismatch" | "no_rule" | "invoice_details" | "share";
export type NothingCode = "no_vat" | "not_invoice" | "other_customer" | "expired" | "no_allocation" | "teacher_none";

/** claim: agorot of VAT to deduct. why: set when it is less than what the document shows, or needs explaining. */
export type Judged = { ask: AskCode } | { claim: number; why: NothingCode | "part" | null };

export const ASK_HE: Record<AskCode, string> = {
  waiting: "המסמך עוד לא נקרא, או שצריך להשלים בו פרטים",
  duplicate: "אולי כפילות, צריך להחליט",
  no_date: "חסר תאריך",
  doc_type: "צריך לסמן אם זו חשבונית מס",
  vat_missing: "חשבונית מס בלי סכום מע\"מ",
  vat_mismatch: "המע\"מ לא מתאים לסכום. צריך לבדוק ולשמור",
  no_rule: "אין לנו סכום מאומת לתאריך הזה",
  invoice_details: "חסר מספר העוסק של הספק או מספר החשבונית. בלעדיהם אי אפשר לנכות",
  share: "צריך לענות כמה מהמע\"מ לנכות",
};
export const WHY_HE: Record<NothingCode | "part", string> = {
  no_vat: "אין מע\"מ במסמך",
  not_invoice: "זו לא חשבונית מס, ולכן אין ניכוי",
  other_customer: "רשום על עוסק אחר",
  expired: "עברו יותר מ-6 חודשים מתאריך החשבונית",
  no_allocation: "חסר מספר הקצאה. אפשר לבקש מהספק",
  teacher_none: "סימנת לא לנכות",
  part: "ניכוי חלקי, לפי התשובה שלך",
};

const INVOICES = new Set(["tax_invoice", "tax_invoice_receipt", "credit_note"]);

/** The same day some months later, or the last day of that month when it is shorter. */
export function addMonthsToDay(day: string, n: number): string {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)) - 1 + n, d = Number(day.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
}

const part = (vat: number, share: VatShare) => {
  const f = share === "full" ? 1 : share === "two_thirds" ? 2 / 3 : share === "quarter" ? 1 / 4 : 0;
  return Math.sign(vat) * Math.round(Math.abs(vat) * f) || 0;
};

export function judgeExpense(e: VatExpense, shares: VatShares, today: string): Judged {
  if (e.status === "possible_duplicate") return { ask: "duplicate" };
  if (e.status !== "accepted") return { ask: "waiting" };
  if (e.vat !== null && toAgorot(e.vat) === 0) return { claim: 0, why: "no_vat" };
  if (e.documentType === null) return { ask: "doc_type" };
  if (!INVOICES.has(e.documentType)) return { claim: 0, why: "not_invoice" };
  if (e.vat === null) return { ask: "vat_missing" };
  const vat = toAgorot(e.vat);
  if (e.flags.includes("vat_mismatch") && !e.flags.includes("edited")) return { ask: "vat_mismatch" };
  if (!e.docDate) return { ask: "no_date" };

  // A credit lowers what was deducted before, so the limits below must not make it disappear.
  if (vat > 0) {
    if (e.flags.includes("other_customer")) return { claim: 0, why: "other_customer" };
    if (addMonthsToDay(e.docDate, 6) < today) return { claim: 0, why: "expired" };
    if (!e.hasAllocation) {
      const limit = findRule("allocation_number_above", e.docDate);
      if (!limit) return { ask: "no_rule" };
      if (toAgorot(e.total) - vat > limit.value) return { claim: 0, why: "no_allocation" };
    }
  }
  const share = e.share ?? shares[e.category ?? "other"];
  if (!share) return { ask: "share" };
  if (vat > 0 && share !== "none" && !e.hasInvoiceDetails) return { ask: "invoice_details" };
  return { claim: part(vat, share), why: share === "none" ? "teacher_none" : share === "full" ? null : "part" };
}

export type BlockerCode = "not_over" | "detailed_unknown" | "alpha_vat" | "income_vat_unknown" | "income_without_vat" | "income_review" | "expenses";
export type Blocker = { code: BlockerCode; count: number };

/** Whole shekels, in the order of the official form. */
export type VatFigures = { taxable: number; outputVat: number; equipmentVat: number; otherVat: number; net: number };

export type VatReport = {
  figures: VatFigures;
  incomeDocs: number;
  expenses: { id: string; judged: Judged; isEquipment: boolean }[];
  blockers: Blocker[];
};

/** Months of the period without any counted income, and the day after which no report reaches. Not a blocker: a month without lessons is possible. */
export function incomeGaps(months: string[], periodEnd: string, income: Pick<VatIncome, "doc_date" | "counted">[], reportEnds: (string | null)[]): { months: string[]; until: string | null } {
  const has = new Set(income.filter((l) => l.counted).map((l) => l.doc_date.slice(0, 7)));
  const last = reportEnds.some((d) => d === null) ? null : reportEnds.reduce<string | null>((a, d) => (a === null || d! > a ? d : a), null);
  return { months: months.filter((m) => !has.has(m.slice(0, 7))), until: last !== null && last < periodEnd ? last : null };
}

export const toShekels = (agorot: number) => Math.sign(agorot) * Math.round(Math.abs(agorot) / 100) || 0;

export function buildVatReport(a: {
  periodEnd: string;
  today: string;
  vatDetailed: "yes" | "no" | "unknown";
  income: VatIncome[];
  incomeToReview: number;
  expenses: VatExpense[];
  shares: VatShares;
}): VatReport {
  let taxable = 0, outputVat = 0, incomeDocs = 0;
  let alpha = 0, unknown = 0, withoutVat = 0;
  for (const l of a.income) {
    if (!l.counted) continue;
    incomeDocs += 1;
    const total = toAgorot(l.amount);
    if (l.vat === null) { if (l.source === "alpha_drive") alpha += 1; else unknown += 1; continue; }
    const vat = toAgorot(l.vat);
    if (vat === 0 && total !== 0) { withoutVat += 1; continue; }
    outputVat += vat;
    taxable += l.amount_before_vat === null ? total - vat : toAgorot(l.amount_before_vat);
  }

  const expenses = a.expenses
    .filter((e) => e.status !== "duplicate")
    .map((e) => ({ id: e.id, judged: judgeExpense(e, a.shares, a.today), isEquipment: e.isEquipment }));
  const sum = (equipment: boolean) => expenses.reduce((s, e) => s + (e.isEquipment === equipment && "claim" in e.judged ? e.judged.claim : 0), 0);

  // The total is taken from the rounded numbers, because that is what the form shows next to each other.
  const f = { taxable: toShekels(taxable), outputVat: toShekels(outputVat), equipmentVat: toShekels(sum(true)), otherVat: toShekels(sum(false)) };
  const blockers: Blocker[] = [
    { code: "not_over" as const, count: a.today <= a.periodEnd ? 1 : 0 },
    { code: "detailed_unknown" as const, count: a.vatDetailed === "unknown" ? 1 : 0 },
    { code: "income_review" as const, count: a.incomeToReview },
    { code: "alpha_vat" as const, count: alpha },
    { code: "income_vat_unknown" as const, count: unknown },
    { code: "income_without_vat" as const, count: withoutVat },
    { code: "expenses" as const, count: expenses.filter((e) => "ask" in e.judged).length },
  ].filter((b) => b.count > 0);
  return { figures: { ...f, net: f.outputVat - f.equipmentVat - f.otherVat }, incomeDocs, expenses, blockers };
}

/** The advance by rate, in whole shekels: the income of the period before VAT, times the rate from the teacher's notice. */
export function advanceFigures(beforeVatAgorot: number, ratePercent: number): { turnover: number; advance: number } {
  const turnover = toShekels(beforeVatAgorot);
  return { turnover, advance: Math.max(0, Math.round((turnover * Math.round(ratePercent * 100)) / 10_000)) };
}

export const VAT_FORM: { key: keyof VatFigures; label: string }[] = [
  { key: "taxable", label: 'עסקאות חייבות, לפני מע"מ' },
  { key: "outputVat", label: 'המע"מ על העסקאות' },
  { key: "equipmentVat", label: "מס תשומות על ציוד" },
  { key: "otherVat", label: "מס תשומות אחרות" },
];
