import { describe, expect, it } from "vitest";
import { addMonthsToDay, advanceFigures, buildVatReport, incomeGaps, judgeExpense, toShekels, type VatExpense, type VatIncome } from "@/lib/tax/vat-report";

const today = "2027-01-05";
const doc = (o: Partial<VatExpense> = {}): VatExpense => ({
  id: "a", status: "accepted", category: "fuel", documentType: "tax_invoice", docDate: "2026-12-10", total: "118.00", vat: "18.00",
  flags: [], share: null, isEquipment: false, hasAllocation: false, hasInvoiceDetails: true, ...o,
});
const sale = (o: Partial<VatIncome> = {}): VatIncome => ({ doc_date: "2026-11-10", source: "adi_mobile", amount: "236.00", vat: "36.00", amount_before_vat: "200.00", counted: true, ...o });
const build = (o: Partial<Parameters<typeof buildVatReport>[0]> = {}) =>
  buildVatReport({ periodEnd: "2026-12-31", today, vatDetailed: "no", income: [], incomeToReview: 0, expenses: [], shares: {}, ...o });

describe("how much VAT of an expense is deducted", () => {
  it("follows the teacher's answer for the kind, and the document's own answer first", () => {
    expect(judgeExpense(doc(), { fuel: "full" }, today)).toEqual({ claim: 1800, why: null });
    expect(judgeExpense(doc(), { fuel: "two_thirds" }, today)).toEqual({ claim: 1200, why: "part" });
    expect(judgeExpense(doc(), { fuel: "quarter" }, today)).toEqual({ claim: 450, why: "part" });
    expect(judgeExpense(doc({ share: "none" }), { fuel: "full" }, today)).toEqual({ claim: 0, why: "teacher_none" });
  });

  it("asks instead of guessing", () => {
    const ask = (o: Partial<VatExpense>, shares = { fuel: "full" } as const) => judgeExpense(doc(o), shares, today);
    expect(judgeExpense(doc(), {}, today)).toEqual({ ask: "share" });
    expect(ask({ status: "unreadable" })).toEqual({ ask: "waiting" });
    expect(ask({ status: "pending" })).toEqual({ ask: "waiting" });
    expect(ask({ status: "possible_duplicate" })).toEqual({ ask: "duplicate" });
    expect(ask({ documentType: null })).toEqual({ ask: "doc_type" });
    expect(ask({ vat: null })).toEqual({ ask: "vat_missing" });
    expect(ask({ docDate: null })).toEqual({ ask: "no_date" });
    expect(ask({ flags: ["vat_mismatch"] })).toEqual({ ask: "vat_mismatch" });
    expect(ask({ docDate: "2025-12-20", total: "20000", vat: "3050.85" })).not.toHaveProperty("why", null);
  });

  it("asks for the supplier's number and the invoice number before it deducts", () => {
    const at = (o: Partial<VatExpense>) => judgeExpense(doc({ hasInvoiceDetails: false, ...o }), { fuel: "full" }, today);
    expect(at({})).toEqual({ ask: "invoice_details" });
    expect(at({ share: "none" })).toEqual({ claim: 0, why: "teacher_none" });
    expect(at({ documentType: "receipt" })).toEqual({ claim: 0, why: "not_invoice" });
    expect(at({ documentType: "credit_note", total: "-118", vat: "-18" })).toEqual({ claim: -1800, why: null });
  });

  it("counts a report whose end is unknown as reaching the end", () => {
    expect(incomeGaps(["2026-11-01"], "2026-11-30", [sale()], ["2026-11-10", null]).until).toBeNull();
  });

  it("notices income that may be missing", () => {
    const months = ["2026-11-01", "2026-12-01"];
    expect(incomeGaps(months, "2026-12-31", [sale({ doc_date: "2026-12-10" })], ["2026-12-20"])).toEqual({ months: ["2026-11-01"], until: "2026-12-20" });
    expect(incomeGaps(months, "2026-12-31", [sale(), sale({ doc_date: "2026-12-10" })], ["2026-11-30", "2026-12-31"])).toEqual({ months: [], until: null });
    expect(incomeGaps(months, "2026-12-31", [sale({ counted: false })], [null]).months).toEqual(months);
    expect(incomeGaps(months, "2026-12-31", [], [])).toEqual({ months, until: null });
  });

  it("accepts a VAT that does not fit once the teacher checked it", () => {
    expect(judgeExpense(doc({ vat: "10.00", flags: ["vat_mismatch", "edited"] }), { fuel: "full" }, today)).toEqual({ claim: 1000, why: null });
  });

  it("deducts nothing where the law does not allow it, and says why", () => {
    const why = (o: Partial<VatExpense>) => judgeExpense(doc(o), { fuel: "full" }, today);
    expect(why({ documentType: "receipt" })).toEqual({ claim: 0, why: "not_invoice" });
    expect(why({ documentType: "receipt", vat: null })).toEqual({ claim: 0, why: "not_invoice" });
    expect(why({ vat: "0" })).toEqual({ claim: 0, why: "no_vat" });
    expect(why({ flags: ["other_customer"] })).toEqual({ claim: 0, why: "other_customer" });
  });

  it("wants an allocation number only above the limit, before VAT", () => {
    const at = (total: string, vat: string, o: Partial<VatExpense> = {}) => judgeExpense(doc({ total, vat, ...o }), { fuel: "full" }, today);
    expect(at("5900.00", "900.00")).toEqual({ claim: 90000, why: null }); // exactly 5,000
    expect(at("5901.18", "900.18")).toEqual({ claim: 0, why: "no_allocation" });
    expect(at("5901.18", "900.18", { hasAllocation: true })).toEqual({ claim: 90018, why: null });
  });

  it("stops six months after the date of the invoice", () => {
    expect(addMonthsToDay("2026-08-31", 6)).toBe("2027-02-28");
    expect(judgeExpense(doc({ docDate: "2026-07-05" }), { fuel: "full" }, "2027-01-05")).toEqual({ claim: 1800, why: null });
    expect(judgeExpense(doc({ docDate: "2026-07-05" }), { fuel: "full" }, "2027-01-06")).toEqual({ claim: 0, why: "expired" });
  });

  it("never drops a credit because of a limit", () => {
    const credit = doc({ documentType: "credit_note", total: "-11800", vat: "-1800", docDate: "2026-01-10", flags: ["credit", "other_customer"] });
    expect(judgeExpense(credit, { fuel: "full" }, today)).toEqual({ claim: -180000, why: null });
    expect(judgeExpense(credit, { fuel: "two_thirds" }, today)).toEqual({ claim: -120000, why: "part" });
  });
});

describe("the report", () => {
  it("adds up like the documents, and the total is made of the rounded numbers", () => {
    const r = build({
      income: [sale(), sale({ amount: "100.30", vat: "15.30", amount_before_vat: "85.00" }), sale({ counted: false })],
      expenses: [doc(), doc({ id: "b", isEquipment: true, category: "other", total: "59.60", vat: "9.09" }), doc({ id: "c", status: "duplicate" })],
      shares: { fuel: "two_thirds", other: "full" },
    });
    expect(r.blockers).toEqual([]);
    expect(r.figures).toEqual({ taxable: 285, outputVat: 51, equipmentVat: 9, otherVat: 12, net: 30 });
    expect(r.incomeDocs).toBe(2);
    expect(r.expenses).toHaveLength(2);
  });

  it("can end in a refund", () => {
    expect(build({ expenses: [doc()], shares: { fuel: "full" } }).figures.net).toBe(-18);
  });

  it("names everything that is not clear", () => {
    const r = build({
      today: "2026-12-31",
      vatDetailed: "unknown",
      incomeToReview: 1,
      income: [sale({ source: "alpha_drive", vat: null, amount_before_vat: null }), sale({ vat: null }), sale({ vat: "0", amount_before_vat: "236" })],
      expenses: [doc(), doc({ status: "pending" })],
    });
    expect(r.blockers).toEqual([
      { code: "not_over", count: 1 }, { code: "detailed_unknown", count: 1 }, { code: "income_review", count: 1 }, { code: "alpha_vat", count: 1 },
      { code: "income_vat_unknown", count: 1 }, { code: "income_without_vat", count: 1 }, { code: "expenses", count: 2 },
    ]);
  });

  it("rounds a refund like a payment", () => {
    expect([toShekels(150), toShekels(-150), toShekels(149), toShekels(-10)]).toEqual([2, -2, 1, 0]);
  });
});

describe("the advance by rate", () => {
  it("is the income before VAT times the rate", () => {
    expect(advanceFigures(3508465, 4.5)).toEqual({ turnover: 35085, advance: 1579 });
    expect(advanceFigures(-5000, 4.5).advance).toBe(0);
  });
});
