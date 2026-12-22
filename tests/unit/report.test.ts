import { describe, expect, it } from "vitest";
import { summarize } from "../../src/lib/accountant/summary";
import { buildMonthlyReport } from "../../src/lib/report/monthly";

const inc = (date: string, before: number) => ({ doc_date: date, amount: before * 1.18, vat: before * 0.18, amount_before_vat: before, counted: true });
const exp = (month: string, category: "fuel" | "parts", total: number) => ({ month, category, total_amount: total, vat_amount: Math.round((total - total / 1.18) * 100) / 100, counted: true });
const report = (income: ReturnType<typeof inc>[], expenses: ReturnType<typeof exp>[]) => {
  const s = summarize(["2027-01-01", "2027-02-01"], income, expenses);
  return buildMonthlyReport(s.months[1], s.months[0]);
};

describe("monthly report", () => {
  it("income and expenses before VAT, and the difference", () => {
    const r = report([inc("2027-02-05", 1000), inc("2027-02-20", 500)], [exp("2027-02-01", "fuel", 118)]);
    expect(r.income.beforeVat).toBe(150000);
    expect(r.expenses.beforeVat).toBe(10000);
    expect(r.profit).toBe(140000);
    expect(r.vsPrevious).toBeNull(); // no data in the previous month
  });

  it("compares with the previous month", () => {
    const r = report(
      [inc("2027-01-10", 1000), inc("2027-02-10", 1500)],
      [exp("2027-01-01", "fuel", 118), exp("2027-02-01", "fuel", 118), exp("2027-02-01", "parts", 236)],
    );
    expect(r.vsPrevious!.income).toMatchObject({ diff: 50000, pct: 50 });
    expect(r.vsPrevious!.expenses.diff).toBe(20000);
    expect(r.biggestExpenseChange).toEqual({ category: "parts", diff: 20000 });
  });

  it("a negative difference is kept as it is", () => {
    const r = report([inc("2027-02-10", 100)], [exp("2027-02-01", "fuel", 1180)]);
    expect(r.profit).toBe(-90000);
  });

  it("uncounted documents are ignored, and an empty month is flagged", () => {
    const s = summarize(["2027-01-01", "2027-02-01"], [{ ...inc("2027-02-10", 1000), counted: false }], []);
    expect(buildMonthlyReport(s.months[1], s.months[0]).empty).toBe(true);
  });

  it("no percentage when the previous month was zero", () => {
    const r = report([inc("2027-02-10", 1000)], [exp("2027-01-01", "fuel", 118)]);
    expect(r.vsPrevious!.income.pct).toBeNull();
  });
});
