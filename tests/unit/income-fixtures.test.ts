import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runChecks } from "@/lib/income/checks";
import { analyzeIncomeReport } from "@/lib/income/registry";

// Expected values come from tests/fixtures/README.md (invented reports).
const fixture = (name: string) => new Uint8Array(readFileSync(`tests/fixtures/${name}`));

async function analyze(name: string, ctx = {}) {
  const r = await analyzeIncomeReport(fixture(name), ctx);
  if (!r.ok) throw new Error(`expected a report, got ${JSON.stringify(r.outcome.stops)}`);
  return r;
}

const codes = (list: { code: string }[]) => list.map((c) => c.code);

describe("Adi Mobile sample (adimobile-income-sample-FAKE.pdf)", () => {
  it("is recognized as Adi Mobile and every line is marked with that source", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(report.source).toBe("adi_mobile");
    expect(report.unreadableRows).toEqual([]);
  });

  it("reads 52 rows, document numbers 362 to 413 in order", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(report.lines).toHaveLength(52);
    expect(report.lines.map((l) => Number(l.docNumber))).toEqual(Array.from({ length: 52 }, (_, i) => 362 + i));
    expect(report.lines.map((l) => l.rowNumber)).toEqual(Array.from({ length: 52 }, (_, i) => i + 1));
    expect(report.lines.map((l) => l.page).filter((p) => p === 1)).toHaveLength(25);
    expect(report.lines.map((l) => l.page).filter((p) => p === 2)).toHaveLength(24);
    expect(report.lines.map((l) => l.page).filter((p) => p === 3)).toHaveLength(3);
  });

  it("computes the totals from the rows: 41,400.00 / VAT 6,315.35 / before VAT 35,084.65", async () => {
    const { outcome } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(outcome.totals.amount).toBe(4_140_000);
    expect(outcome.totals.vat).toBe(631_535);
    expect(outcome.totals.beforeVat).toBe(3_508_465);
  });

  it("accepts the printed summary rounded to one decimal (41,400.0 / 6,315.4 / 35,084.7) without stopping", async () => {
    const { report, outcome } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(report.printed.vat).toEqual({ agorot: 631_540, decimals: 1 });
    expect(report.printed.beforeVat).toEqual({ agorot: 3_508_470, decimals: 1 });
    expect(outcome.stops).toEqual([]);
    expect(codes(outcome.info)).toContain("summary_rounded");
  });

  it("row 23 is a credit: negative, counted in the total, listed", async () => {
    const { report, outcome } = await analyze("adimobile-income-sample-FAKE.pdf");
    const credit = report.lines.find((l) => l.rowNumber === 23)!;
    expect(credit.isCredit).toBe(true);
    expect(credit.amount).toBeLessThan(0);
    expect(credit.docType).toBe("חש' זיכוי");
    expect(outcome.info.find((c) => c.code === "credits")!.rows).toEqual([23]);
  });

  it("flags rows 27-28 and 31-32 as possible duplicates, as a soft warning only", async () => {
    const { outcome } = await analyze("adimobile-income-sample-FAKE.pdf");
    const dup = outcome.warnings.find((c) => c.code === "possible_duplicate")!;
    expect(dup.pairs).toEqual(expect.arrayContaining([[27, 28], [31, 32]]));
    expect(outcome.status).toBe("needs_review");
  });

  it("reads the period and the teacher id from the header, and does not keep the internal description code", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(report.period).toEqual({ start: "2026-12-01", end: "2026-12-20" });
    expect(report.teacherIdInHeader).toBe("000000000");
    expect(report.lines.every((l) => l.description === undefined)).toBe(true);
  });

  it("reads Hebrew names in reading order", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    expect(report.lines[0].customerName).toBe("מאיה מומצא");
    expect(report.lines[0].customerId).toBe("990000013");
  });
});

describe("Alpha Drive sample (alphadrive-income-sample-FAKE.pdf)", () => {
  it("is recognized as Alpha Drive and reads 83 rows over 4 landscape pages", async () => {
    const { report } = await analyze("alphadrive-income-sample-FAKE.pdf");
    expect(report.source).toBe("alpha_drive");
    expect(report.lines).toHaveLength(83);
    expect(report.unreadableRows).toEqual([]);
  });

  it("total 36,966.00: cash 30,788.00 and transfer 6,178.00, matching the printed total", async () => {
    const { report, outcome } = await analyze("alphadrive-income-sample-FAKE.pdf");
    expect(outcome.totals.amount).toBe(3_696_600);
    expect(outcome.totals.invoiceAmount).toBe(3_696_600);
    const by = (m: string) => report.lines.filter((l) => l.paymentMethod === m).reduce((s, l) => s + l.amount, 0);
    expect(by("מזומן")).toBe(3_078_800);
    expect(by("העברה")).toBe(617_800);
    expect(outcome.stops).toEqual([]);
  });

  it("document number gaps (36) and the out-of-order number at row 22 are soft warnings", async () => {
    const { outcome } = await analyze("alphadrive-income-sample-FAKE.pdf");
    expect(outcome.warnings.find((c) => c.code === "doc_number_gap")!.count).toBe(36);
    expect(outcome.warnings.find((c) => c.code === "doc_number_out_of_order")!.rows).toEqual([22]);
    expect(outcome.status).toBe("needs_review");
  });

  it("'6× לימוד נהיגה' is one row with quantity 6", async () => {
    const { report } = await analyze("alphadrive-income-sample-FAKE.pdf");
    const multi = report.lines.filter((l) => l.quantity === 6);
    expect(multi.length).toBeGreaterThan(0);
    expect(multi.every((l) => /לימוד נהיגה/.test(l.description ?? ""))).toBe(true);
  });

  it("flags the pair with the same payer, date and amount as a possible duplicate", async () => {
    const { outcome } = await analyze("alphadrive-income-sample-FAKE.pdf");
    expect(outcome.warnings.find((c) => c.code === "possible_duplicate")!.pairs).toContainEqual([40, 41]);
  });

  it("the repeated page headers are not read as rows", async () => {
    const { report } = await analyze("alphadrive-income-sample-FAKE.pdf");
    expect(report.lines.every((l) => /^\d+$/.test(l.docNumber))).toBe(true);
    expect(report.period).toEqual({ start: "2024-12-01", end: "2024-12-31" });
  });
});

describe("files that are not income reports", () => {
  it.each([
    ["not-a-pdf.txt", "not_pdf"],
    ["not-a-report-fuel-receipt-FAKE.pdf", "unknown_format"],
    ["not-a-report-scan-no-text-FAKE.pdf", "no_text_layer"],
  ])("%s is stopped with %s and nothing is read", async (name, code) => {
    const r = await analyzeIncomeReport(fixture(name));
    expect(r.ok).toBe(false);
    expect(r.outcome.status).toBe("rejected");
    expect(codes(r.outcome.stops)).toEqual([code]);
    expect(r.outcome.totals.lines).toBe(0);
  });
});

describe("checks on a changed report", () => {
  it("a real difference in the total stops the report", async () => {
    const { report } = await analyze("alphadrive-income-sample-FAKE.pdf");
    const changed = { ...report, lines: report.lines.map((l, i) => (i === 5 ? { ...l, amount: l.amount + 100 } : l)) };
    const outcome = runChecks(changed);
    expect(outcome.status).toBe("rejected");
    expect(outcome.stops).toContainEqual(expect.objectContaining({ code: "total_mismatch", column: "amount" }));
  });

  it("a difference within the printed rounding (one decimal) does not stop the report", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    const changed = { ...report, printed: { ...report.printed, amount: { agorot: 4_140_000 + 9, decimals: 1 } } };
    expect(runChecks(changed).stops).toEqual([]);
  });

  it("a difference bigger than the rounding of one decimal stops it", async () => {
    const { report } = await analyze("adimobile-income-sample-FAKE.pdf");
    const changed = { ...report, printed: { ...report.printed, amount: { agorot: 4_140_000 + 20, decimals: 1 } } };
    expect(codes(runChecks(changed).stops)).toEqual(["total_mismatch"]);
  });

  it("a teacher id in the header that differs from the profile is a soft warning", async () => {
    const { outcome } = await analyze("adimobile-income-sample-FAKE.pdf", { teacherNationalId: "000000018" });
    expect(codes(outcome.warnings)).toContain("teacher_id_mismatch");
    expect(outcome.stops).toEqual([]);
  });

  it("rows already imported from an earlier report are a soft warning", async () => {
    const { outcome } = await analyze("adimobile-income-sample-FAKE.pdf", { alreadyImportedDocNumbers: new Set(["362", "363"]) });
    expect(outcome.warnings.find((c) => c.code === "already_imported")!.rows).toEqual([1, 2]);
  });

  it("stored check results never contain names or id numbers", async () => {
    const { outcome } = await analyze("adimobile-income-sample-FAKE.pdf");
    const raw = JSON.stringify(outcome);
    expect(raw).not.toMatch(/[\u0590-\u05ff]/);
    expect(raw).not.toMatch(/9900\d{5}/);
  });
});
