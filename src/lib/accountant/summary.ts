// Sums income and expenses for one period, by month. Works in agorot (integers)
// so totals never drift. Pure functions: no database, no personal details.

export type IncomeLineInput = {
  doc_date: string;
  amount: string | number; // after VAT
  vat: string | number | null;
  amount_before_vat: string | number | null;
  counted: boolean;
};

export type ExpenseInput = {
  month: string; // YYYY-MM-01
  category: "fuel" | "parts" | "insurance" | "other" | null;
  total_amount: string | number | null;
  vat_amount: string | number | null;
  counted: boolean;
};

export const CATEGORIES = ["fuel", "parts", "insurance", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const toAgorot = (v: string | number | null | undefined): number =>
  v === null || v === undefined || v === "" ? 0 : Math.round(Number(v) * 100);

type Money = { total: number; vat: number; beforeVat: number };
const zero = (): Money => ({ total: 0, vat: 0, beforeVat: 0 });

/** `vatUnknown`: documents that came without VAT. They are counted in full in `beforeVat`, and every screen says so. */
export type IncomeSummary = Money & { count: number; vatUnknown: { count: number; total: number } };
const zeroIncome = (): IncomeSummary => ({ ...zero(), count: 0, vatUnknown: { count: 0, total: 0 } });

export type MonthSummary = {
  month: string;
  income: IncomeSummary;
  expenses: Money & { count: number; byCategory: Record<Category, Money & { count: number }> };
};

export type PeriodSummary = {
  months: MonthSummary[];
  income: IncomeSummary;
  expenses: Money & { count: number; byCategory: Record<Category, Money & { count: number }> };
};

const emptyCats = () =>
  Object.fromEntries(CATEGORIES.map((c) => [c, { ...zero(), count: 0 }])) as Record<Category, Money & { count: number }>;

export function summarize(
  months: string[],
  income: IncomeLineInput[],
  expenses: ExpenseInput[],
): PeriodSummary {
  const byMonth = new Map<string, MonthSummary>(
    months.map((m) => [m, { month: m, income: zeroIncome(), expenses: { ...zero(), count: 0, byCategory: emptyCats() } }]),
  );

  for (const l of income) {
    if (!l.counted) continue;
    const m = byMonth.get(`${l.doc_date.slice(0, 7)}-01`);
    if (!m) continue;
    const total = toAgorot(l.amount);
    const vat = toAgorot(l.vat);
    const before = l.amount_before_vat === null ? total - vat : toAgorot(l.amount_before_vat);
    m.income.total += total;
    m.income.vat += vat;
    m.income.beforeVat += before;
    m.income.count += 1;
    if (l.vat === null) {
      m.income.vatUnknown.count += 1;
      m.income.vatUnknown.total += total;
    }
  }

  for (const e of expenses) {
    if (!e.counted) continue;
    const m = byMonth.get(e.month);
    if (!m) continue;
    const total = toAgorot(e.total_amount);
    const vat = toAgorot(e.vat_amount);
    const cat = m.expenses.byCategory[e.category ?? "other"];
    for (const bucket of [m.expenses, cat]) {
      bucket.total += total;
      bucket.vat += vat;
      bucket.beforeVat += total - vat;
      bucket.count += 1;
    }
  }

  const list = [...byMonth.values()];
  const sum = (pick: (m: MonthSummary) => Money & { count: number }) =>
    list.reduce((a, m) => {
      const x = pick(m);
      return { total: a.total + x.total, vat: a.vat + x.vat, beforeVat: a.beforeVat + x.beforeVat, count: a.count + x.count };
    }, { ...zero(), count: 0 });

  const cats = emptyCats();
  for (const m of list) {
    for (const c of CATEGORIES) {
      const x = m.expenses.byCategory[c];
      cats[c] = { total: cats[c].total + x.total, vat: cats[c].vat + x.vat, beforeVat: cats[c].beforeVat + x.beforeVat, count: cats[c].count + x.count };
    }
  }
  return {
    months: list,
    income: {
      ...sum((m) => m.income),
      vatUnknown: list.reduce((a, m) => ({ count: a.count + m.income.vatUnknown.count, total: a.total + m.income.vatUnknown.total }), { count: 0, total: 0 }),
    },
    expenses: { ...sum((m) => m.expenses), byCategory: cats },
  };
}
