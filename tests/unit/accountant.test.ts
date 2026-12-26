import { describe, expect, it } from "vitest";
import { lastCompletedPeriod, periodContaining, periodLabel } from "@/lib/accountant/period";
import { summarize } from "@/lib/accountant/summary";

describe("periods", () => {
  it("aligns two-month periods to the calendar year", () => {
    const p = periodContaining(2026, 11, 2);
    expect(p.start).toBe("2026-11-01");
    expect(p.end).toBe("2026-12-31");
    expect(p.months).toEqual(["2026-11-01", "2026-12-01"]);
    expect(periodContaining(2027, 2, 2).end).toBe("2027-02-28");
    expect(periodContaining(2028, 2, 2).end).toBe("2028-02-29");
  });

  it("shortens the last period when the length does not divide 12", () => {
    const p = periodContaining(2026, 12, 5);
    expect(p.months).toEqual(["2026-11-01", "2026-12-01"]);
  });

  it("finds the last period that fully ended", () => {
    expect(lastCompletedPeriod("2026-12-22", 2).start).toBe("2026-09-01");
    expect(lastCompletedPeriod("2027-01-01", 2).end).toBe("2026-12-31");
    expect(lastCompletedPeriod("2027-01-15", 1).start).toBe("2026-12-01");
    expect(lastCompletedPeriod("2027-01-15", 12).start).toBe("2026-01-01");
  });

  it("rejects bad lengths", () => {
    expect(() => periodContaining(2026, 1, 0)).toThrow();
    expect(() => periodContaining(2026, 1, 13)).toThrow();
  });

  it("labels a period in Hebrew", () => {
    expect(periodLabel(periodContaining(2026, 11, 2))).toBe("נובמבר עד דצמבר 2026");
    expect(periodLabel(periodContaining(2026, 3, 1))).toBe("מרץ 2026");
  });
});

describe("summarize", () => {
  const months = ["2026-11-01", "2026-12-01"];

  it("sums income and expenses by month without float drift", () => {
    const s = summarize(
      months,
      [
        { doc_date: "2026-11-03", amount: "118.00", vat: "18.00", amount_before_vat: "100.00", counted: true },
        { doc_date: "2026-11-20", amount: "0.10", vat: "0.00", amount_before_vat: "0.10", counted: true },
        { doc_date: "2026-11-20", amount: "0.20", vat: "0.00", amount_before_vat: "0.20", counted: true },
        { doc_date: "2026-12-05", amount: "-59.00", vat: "-9.00", amount_before_vat: "-50.00", counted: true },
        { doc_date: "2026-12-06", amount: "500.00", vat: "0", amount_before_vat: "500", counted: false },
        { doc_date: "2027-01-02", amount: "999", vat: "0", amount_before_vat: "999", counted: true },
      ],
      [
        { month: "2026-11-01", category: "fuel", total_amount: "236.00", vat_amount: "36.00", counted: true },
        { month: "2026-12-01", category: null, total_amount: "50.00", vat_amount: null, counted: true },
        { month: "2026-12-01", category: "parts", total_amount: "10.00", vat_amount: "1.53", counted: false },
      ],
    );
    expect(s.months[0].income).toEqual({ total: 11830, vat: 1800, beforeVat: 10030, count: 3, vatUnknown: { count: 0, total: 0 } });
    expect(s.months[1].income.total).toBe(-5900);
    expect(s.income.total).toBe(5930);
    expect(s.income.count).toBe(4);
    expect(s.months[0].expenses.byCategory.fuel).toEqual({ total: 23600, vat: 3600, beforeVat: 20000, count: 1 });
    expect(s.months[1].expenses.byCategory.other.total).toBe(5000);
    expect(s.expenses.total).toBe(28600);
    expect(s.expenses.count).toBe(2);
    expect(s.expenses.byCategory.parts.count).toBe(0);
  });

  it("ignores documents outside the period", () => {
    const s = summarize(months, [{ doc_date: "2026-10-31", amount: "10", vat: "0", amount_before_vat: "10", counted: true }], []);
    expect(s.income.count).toBe(0);
  });
});

import ExcelJS from "exceljs";
import { buildWorkbook } from "@/lib/accountant/workbook";

describe("workbook", () => {
  it("builds three right-to-left sheets and no payment method or student names", async () => {
    const period = periodContaining(2026, 11, 2);
    const summary = summarize(
      period.months,
      [{ doc_date: "2026-11-03", amount: "118.00", vat: "18.00", amount_before_vat: "100.00", counted: true }],
      [{ month: "2026-11-01", category: "fuel", total_amount: "236.00", vat_amount: "36.00", counted: true }],
    );
    const buf = await buildWorkbook({
      period,
      summary,
      teacherName: "מורה לדוגמה",
      incomeDocs: [{ date: "2026-11-03", docType: "קבלה", docNumber: "1001", beforeVat: 10000, vat: 1800, total: 11800, isCredit: false, source: "עדי מובייל" }],
      expenseDocs: [{ date: "2026-11-05", month: "2026-11-01", vendor: "תחנת דלק לדוגמה", vendorBusinessId: "512345678", invoiceNumber: "77", category: "fuel", beforeVat: 20000, vat: 3600, total: 23600, file: "2026-11/2026-11-05_דלק_236.00_1.jpg", original: "x" }],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["סיכום", "הכנסות", "הוצאות"]);
    expect(wb.getWorksheet("סיכום")!.views[0].rightToLeft).toBe(true);
    const incomeHeader = (wb.getWorksheet("הכנסות")!.getRow(1).values as unknown[]).join("|");
    expect(incomeHeader).not.toMatch(/תשלום|שם|ת"ז/);
    expect(wb.getWorksheet("הכנסות")!.getRow(2).getCell(6).value).toBe(118);
  });
});

import { periodFromRange } from "@/lib/accountant/period";
describe("periodFromRange", () => {
  it("rebuilds the months of a stored range", () => {
    expect(periodFromRange("2026-11-01", "2026-12-31").months).toEqual(["2026-11-01", "2026-12-01"]);
    expect(periodFromRange("2026-12-01", "2027-01-31").months).toEqual(["2026-12-01", "2027-01-01"]);
  });
});
