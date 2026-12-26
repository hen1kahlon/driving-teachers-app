import "server-only";
import { israelToday, periodContaining, type Period } from "@/lib/accountant/period";
import { toAgorot, type Category } from "@/lib/accountant/summary";
import { decField } from "@/lib/expenses/process";
import { withAlphaVat } from "@/lib/income/alpha-vat";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateDataKey } from "@/lib/teacher-secrets";
import { advanceFigures, buildVatReport, incomeGaps, type VatExpense, type VatFigures, type VatIncome, type VatReport, type VatShares } from "./vat-report";

type PageRow = {
  id: string; status: string; category: Category | null; document_type: string | null; doc_date: string | null; month: string;
  total_amount: string | null; vat_amount: string | null; flags: string[]; vat_share: VatExpense["share"]; is_equipment: boolean;
  allocation_number_enc: string | null; vendor_name_enc: string | null; vendor_business_id_enc: string | null; invoice_number_enc: string | null;
};
type IncomeRow = VatIncome & { id: number; report_id: string };

export type VatExpenseInfo = { vendor: string | null; docDate: string | null; month: string; category: Category | null; total: string | null; vat: string | null };
export type FiledFigures = VatFigures & { confirmation: string | null };

export type LoadedVat = {
  period: Period;
  report: VatReport;
  info: Map<string, VatExpenseInfo>;
  shares: VatShares;
  gaps: { months: string[]; until: string | null };
  detailed: "yes" | "no" | "unknown";
  /** null: the advance is not set by a rate. blocked: some income of its period is not clear yet. */
  advance: { period: Period; rate: number; blocked: boolean; turnover: number; advance: number } | null;
  filed: { figures: FiledFigures | null } | null;
};

/** The signed-in teacher's VAT report for the period that holds `month` (YYYY-MM). Row Level Security: own rows only. */
export async function loadVatReport(teacherId: string, month: string): Promise<LoadedVat | null> {
  const supabase = await createClient();
  const { data: p, error } = await supabase
    .from("teacher_profiles")
    .select("business_type, vat_period_months, vat_detailed, advance_method, advance_rate, advance_period_months, alpha_vat_included_at, vat_shares")
    .eq("user_id", teacherId)
    .maybeSingle();
  if (error) throw new Error("vat_profile_read_failed");
  if (!p?.business_type) return null;

  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const period = periodContaining(y, m, p.vat_period_months);
  const byRate = p.advance_method === "rate" && p.advance_period_months && p.advance_rate !== null;
  // The advance has its own period. It is shown for the one that ends with the VAT period.
  const lastMonth = Number(period.end.slice(5, 7));
  const advancePeriod = byRate ? periodContaining(y, lastMonth, p.advance_period_months) : null;
  const from = advancePeriod && advancePeriod.start < period.start ? advancePeriod.start : period.start;
  const to = advancePeriod && advancePeriod.end > period.end ? advancePeriod.end : period.end;

  const [raw, pages, review, filing] = await Promise.all([
    selectAll<IncomeRow>(() => supabase.from("income_lines").select("id, report_id, source, doc_date, amount, vat, amount_before_vat, counted", { count: "exact" }).gte("doc_date", from).lte("doc_date", to)),
    selectAll<PageRow>(() =>
      supabase
        .from("expense_pages")
        .select("id, status, category, document_type, doc_date, month, total_amount, vat_amount, flags, vat_share, is_equipment, allocation_number_enc, vendor_name_enc, vendor_business_id_enc, invoice_number_enc", { count: "exact" })
        .in("month", period.months),
    ),
    selectAll<{ id: string }>(() => supabase.from("income_reports").select("id", { count: "exact" }).eq("status", "needs_review").is("reviewed_at", null)),
    supabase.from("tax_filings").select("figures").eq("teacher_id", teacherId).eq("kind", "vat").lte("period_start", period.start).gte("period_end", period.end).limit(1).maybeSingle(),
  ]);
  if (filing.error) throw new Error("vat_filing_read_failed");
  const reportIds = [...new Set(raw.filter((l) => l.doc_date >= period.start && l.doc_date <= period.end).map((l) => l.report_id))];
  const covers = reportIds.length ? await supabase.from("income_reports").select("period_end").in("id", reportIds.slice(0, 100)) : { data: [], error: null };
  if (covers.error) throw new Error("vat_reports_read_failed");

  const confirmed = p.alpha_vat_included_at !== null;
  const lines = raw.map((l) => withAlphaVat(l, confirmed));
  const inside = (q: Period) => lines.filter((l) => l.doc_date >= q.start && l.doc_date <= q.end);
  const toReview = new Set(review.map((r) => r.id));
  const reviewIn = (ls: IncomeRow[]) => new Set(ls.filter((l) => toReview.has(l.report_id)).map((l) => l.report_id)).size;

  const income = inside(period);
  const report = buildVatReport({
    periodEnd: period.end,
    today: israelToday(),
    vatDetailed: p.vat_detailed,
    income,
    incomeToReview: reviewIn(income),
    shares: p.vat_shares as VatShares,
    expenses: pages.map((e) => ({
      id: e.id, status: e.status, category: e.category, documentType: e.document_type, docDate: e.doc_date, total: e.total_amount, vat: e.vat_amount,
      flags: e.flags, share: e.vat_share, isEquipment: e.is_equipment, hasAllocation: e.allocation_number_enc !== null,
      hasInvoiceDetails: e.vendor_business_id_enc !== null && e.invoice_number_enc !== null,
    })),
  });

  let advance: LoadedVat["advance"] = null;
  if (advancePeriod) {
    const mine = inside(advancePeriod);
    const counted = mine.filter((l) => l.counted);
    const before = counted.reduce((s, l) => s + (l.amount_before_vat === null ? toAgorot(l.amount) - toAgorot(l.vat) : toAgorot(l.amount_before_vat)), 0);
    advance = { period: advancePeriod, rate: Number(p.advance_rate), blocked: counted.some((l) => l.vat === null) || reviewIn(mine) > 0 || israelToday() <= advancePeriod.end, ...advanceFigures(before, Number(p.advance_rate)) };
  }

  const key = pages.length ? await getOrCreateDataKey(teacherId) : null;
  const info = new Map(pages.map((e) => [e.id, {
    vendor: key ? decField(key, teacherId, e.id, "vendor", e.vendor_name_enc) : null,
    docDate: e.doc_date, month: e.month, category: e.category, total: e.total_amount, vat: e.vat_amount,
  }]));
  const gaps = incomeGaps(period.months, period.end, income, covers.data.map((r) => r.period_end as string | null));
  return { period, report, info, gaps, shares: p.vat_shares as VatShares, detailed: p.vat_detailed, advance, filed: filing.data ? { figures: filing.data.figures as FiledFigures | null } : null };
}
