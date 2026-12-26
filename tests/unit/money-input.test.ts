import { describe, expect, it } from "vitest";
import { summarize } from "@/lib/accountant/summary";
import { parseAmount } from "@/lib/amount";
import { durationText, qty } from "@/lib/he";
import { withAlphaVat } from "@/lib/income/alpha-vat";

describe("an amount as people type it", () => {
  it("accepts plain numbers, thousands commas, the shekel sign and minus", () => {
    const ok: [string, number][] = [["1234.5", 1234.5], ["1,234.50", 1234.5], [" ₪ 1,234 ", 1234], ["-59.00", -59], ["\u200e\u221259", -59], ["0", 0], ["999,999.99", 999999.99]];
    for (const [text, n] of ok) expect(parseAmount(text), text).toBe(n);
  });
  it("does not guess when it is not clear", () => {
    for (const text of ["", "1,2", "12,50", "1,23,456", "1.234,50", "1.234", "12a", "1e5", "5-", "1,000,000"]) expect(parseAmount(text), text).toBeNull();
  });
});

describe("VAT of Alpha Drive documents", () => {
  const line = (over: object = {}) => ({ doc_date: "2026-11-03", source: "alpha_drive", amount: "118.00", vat: null, amount_before_vat: null, counted: true, ...over });

  it("is unknown until the teacher confirms, and is counted as unknown, not as zero", () => {
    expect(withAlphaVat(line(), false)).toEqual(line());
    const s = summarize(["2026-11-01"], [withAlphaVat(line(), false)], []);
    expect(s.income).toMatchObject({ total: 11800, vat: 0, vatUnknown: { count: 1, total: 11800 } });
  });
  it("is taken out by the rate of the day of the document", () => {
    expect(withAlphaVat(line(), true)).toMatchObject({ vat: "18.00", amount_before_vat: "100.00" });
    expect(withAlphaVat(line({ doc_date: "2024-12-31", amount: "117.00" }), true)).toMatchObject({ vat: "17.00", amount_before_vat: "100.00" });
    const s = summarize(["2026-11-01"], [withAlphaVat(line({ amount: "-59.00" }), true)], []);
    expect(s.income).toMatchObject({ total: -5900, vat: -900, beforeVat: -5000, vatUnknown: { count: 0, total: 0 } });
  });
  it("stays unknown on a day without a verified rate", () => {
    expect(withAlphaVat(line({ doc_date: "2010-01-01" }), true).vat).toBeNull();
  });
  it("never changes a line that came with its own VAT, or another program's line", () => {
    const adi = line({ source: "adi_mobile", vat: "10.00", amount_before_vat: "108.00" });
    expect(withAlphaVat(adi, true)).toBe(adi);
    const other = line({ source: "adi_mobile" });
    expect(withAlphaVat(other, true)).toBe(other);
  });
  it("before VAT and VAT always add up to the amount", () => {
    for (let a = 1; a < 3000; a += 7) {
      const l = withAlphaVat(line({ amount: (a / 100).toFixed(2) }), true);
      expect(Math.round(Number(l.vat) * 100) + Math.round(Number(l.amount_before_vat) * 100)).toBe(a);
    }
  });
});

describe("Hebrew counts", () => {
  it("one is a word, more is a number", () => {
    expect(qty(1, "דוח אחד", "דוחות")).toBe("דוח אחד");
    expect(qty(3, "דוח אחד", "דוחות")).toBe("3 דוחות");
    expect([1, 5, 60, 120, 300, 2880, 7200].map(durationText)).toEqual(["דקה אחת", "5 דקות", "שעה אחת", "שעתיים", "5 שעות", "יומיים", "5 ימים"]);
  });
});
