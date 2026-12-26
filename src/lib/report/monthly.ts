// The monthly "how is my business doing" numbers. Pure: takes the month
// summaries the accountant module already computes (in agorot), returns what to show.
import { CATEGORIES, type Category, type MonthSummary } from "@/lib/accountant/summary";

export type Change = { now: number; before: number | null; diff: number | null; pct: number | null };

export type MonthlyReport = {
  month: string;
  income: { beforeVat: number; count: number };
  expenses: { beforeVat: number; count: number };
  profit: number; // income before VAT minus expenses before VAT
  vsPrevious: { income: Change; expenses: Change; profit: Change } | null;
  categories: { category: Category; beforeVat: number; share: number | null; diff: number | null }[];
  biggestExpenseChange: { category: Category; diff: number } | null;
  empty: boolean;
};

const change = (now: number, before: number | null): Change => {
  if (before === null) return { now, before: null, diff: null, pct: null };
  // From a loss or from zero a percentage says nothing ("1752%"), so only the amount is shown.
  return { now, before, diff: now - before, pct: before <= 0 ? null : Math.round(((now - before) / before) * 100) };
};

export function buildMonthlyReport(cur: MonthSummary, prev: MonthSummary | null): MonthlyReport {
  const profit = cur.income.beforeVat - cur.expenses.beforeVat;
  const prevHasData = prev !== null && (prev.income.count > 0 || prev.expenses.count > 0);
  const prevProfit = prevHasData ? prev!.income.beforeVat - prev!.expenses.beforeVat : null;
  const expTotal = cur.expenses.beforeVat;

  const categories = CATEGORIES.map((c) => {
    const now = cur.expenses.byCategory[c].beforeVat;
    const before = prevHasData ? prev!.expenses.byCategory[c].beforeVat : null;
    return { category: c, beforeVat: now, share: expTotal > 0 ? Math.round((now / expTotal) * 100) : null, diff: before === null ? null : now - before };
  }).filter((c) => c.beforeVat !== 0 || (c.diff ?? 0) !== 0);

  const movers = categories.filter((c) => c.diff !== null && c.diff !== 0).sort((a, b) => Math.abs(b.diff!) - Math.abs(a.diff!));
  return {
    month: cur.month,
    income: { beforeVat: cur.income.beforeVat, count: cur.income.count },
    expenses: { beforeVat: cur.expenses.beforeVat, count: cur.expenses.count },
    profit,
    vsPrevious: prevHasData
      ? {
          income: change(cur.income.beforeVat, prev!.income.beforeVat),
          expenses: change(cur.expenses.beforeVat, prev!.expenses.beforeVat),
          profit: change(profit, prevProfit),
        }
      : null,
    categories,
    biggestExpenseChange: movers[0] ? { category: movers[0].category, diff: movers[0].diff! } : null,
    empty: cur.income.count === 0 && cur.expenses.count === 0,
  };
}
