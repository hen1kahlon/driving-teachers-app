import { describe, expect, it } from "vitest";
import { CALENDAR_SOURCES, FILING_CALENDAR } from "../../src/lib/tax/calendar";
import { calendarCovers, deadlineReminders, deadlinesFor, deadlineTitle, dueText, isOpen, type TaxProfile } from "../../src/lib/tax/deadlines";
import { findRule, MissingTaxRule, ruleValue, TAX_RULES } from "../../src/lib/tax/rules";

const base: TaxProfile = {
  vatPeriodMonths: 2, vatDetailed: "no", advanceMethod: "none", advancePeriodMonths: null,
  businessOpenedOn: "2020-01-15", joinedOn: "2026-12-20",
};
const dues = (p: Partial<TaxProfile>, kind = "vat") => deadlinesFor({ ...base, ...p }, []).filter((d) => d.kind === kind).map((d) => d.due);

describe("tax rules by date", () => {
  it("gives the value that was in force on the day", () => {
    expect(ruleValue("vat_rate", "2024-12-31")).toBe(1700);
    expect(ruleValue("vat_rate", "2025-01-01")).toBe(1800);
    expect(ruleValue("allocation_number_above", "2026-05-31")).toBe(1_000_000);
    expect(ruleValue("allocation_number_above", "2026-06-01")).toBe(500_000);
  });

  it("stops instead of using last year's number", () => {
    expect(ruleValue("vat_bimonthly_ceiling", "2026-12-31")).toBe(177_500_000);
    expect(() => ruleValue("vat_bimonthly_ceiling", "2027-01-01")).toThrow(MissingTaxRule);
    expect(findRule("ni_full_rate", "2027-01-01")).toBeNull();
  });

  it("has no overlapping dates, and an official source for every value", () => {
    for (const r of TAX_RULES) {
      expect(new URL(r.source).hostname).toMatch(/(^|\.)gov\.il$/);
      expect(Number.isInteger(r.value)).toBe(true);
      if (r.to) expect(r.from <= r.to).toBe(true);
      const sameDay = TAX_RULES.filter((o) => o.key === r.key && o.from <= r.from && (o.to === null || o.to >= r.from));
      expect(sameDay, `${r.key} ${r.from}`).toHaveLength(1);
    }
  });
});

describe("filing calendar", () => {
  const months = Object.keys(FILING_CALENDAR).sort();

  it("has every month with no gaps, and an official notice for every year", () => {
    expect(months[0]).toBe("2026-12");
    months.slice(1).forEach((m, i) => {
      const [y, mm] = months[i].split("-").map(Number);
      expect(m).toBe(mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`);
    });
    expect([...new Set(months.map((m) => m.slice(0, 4)))]).toEqual(Object.keys(CALENDAR_SOURCES));
  });

  it("has real dates in the following month, never earlier than the law's 15 and 23, and never on Friday to Sunday", () => {
    for (const m of months) {
      const { periodic, detailed } = FILING_CALENDAR[m];
      const [y, mm] = m.split("-").map(Number);
      const next = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
      for (const [d, min] of [[periodic, 15], [detailed, 23]] as const) {
        const date = new Date(`${d}T00:00:00Z`);
        expect(date.toISOString().slice(0, 10)).toBe(d);
        expect(d.slice(0, 7), m).toBe(next);
        expect(Number(d.slice(8)), m).toBeGreaterThanOrEqual(min);
        expect([0, 5, 6], `${m} ${d}`).not.toContain(date.getUTCDay());
      }
      expect(periodic <= detailed).toBe(true);
    }
  });

  it("knows when the next year is missing", () => {
    expect(calendarCovers("2026-12-25")).toBe(true);
    expect(calendarCovers("2028-01-31")).toBe(true);
    expect(calendarCovers("2028-02-01")).toBe(false);
  });
});

describe("a teacher's deadlines", () => {
  it("every two months: by the date of the second month", () => {
    expect(dues({})).toEqual(["2027-01-18", "2027-03-18", "2027-05-24", "2027-07-15", "2027-09-15", "2027-11-15", "2028-01-17"]);
    expect(deadlinesFor(base, [])[0]).toMatchObject({ periodStart: "2026-11-01", periodEnd: "2026-12-31" });
  });

  it("every month: all 13 dates", () => {
    expect(dues({ vatPeriodMonths: 1 })).toHaveLength(13);
  });

  it("the detailed report replaces the periodic one and has its own dates", () => {
    expect(dues({ vatDetailed: "yes" }).slice(0, 2)).toEqual(["2027-01-26", "2027-03-25"]);
  });

  it("not sure which report: the earlier date, and the other one next to it", () => {
    expect(deadlinesFor({ ...base, vatDetailed: "unknown" }, [])[0]).toMatchObject({ due: "2027-01-18", dueIfDetailed: "2027-01-26" });
  });

  it("advances by rate follow their own period, not the VAT one", () => {
    expect(dues({ vatPeriodMonths: 2, advanceMethod: "rate", advancePeriodMonths: 1 }, "advance")).toHaveLength(13);
    expect(dues({ vatPeriodMonths: 1, advanceMethod: "rate", advancePeriodMonths: 2 }, "advance")).toHaveLength(7);
  });

  it("a fixed advance is ten payments, February to November", () => {
    const d = dues({ advanceMethod: "amount" }, "advance");
    expect(d).toHaveLength(10);
    expect([d[0], d[9]]).toEqual(["2027-02-15", "2027-11-15"]);
    const first = deadlinesFor({ ...base, advanceMethod: "amount" }, []).find((x) => x.kind === "advance")!;
    expect(deadlineTitle(first)).toContain("פברואר 2027");
    expect(isOpen(first, "2027-01-31")).toBe(false);
    expect(isOpen(first, "2027-02-01")).toBe(true);
  });

  it("never invents advances when there are none or the teacher is not sure", () => {
    expect(dues({ advanceMethod: "none" }, "advance")).toEqual([]);
    expect(dues({ advanceMethod: "unknown" }, "advance")).toEqual([]);
  });

  it("nothing from before the business opened or before the teacher joined", () => {
    expect(dues({ businessOpenedOn: "2027-03-10" })[0]).toBe("2027-05-24");
    expect(dues({ joinedOn: "2027-03-19" })[0]).toBe("2027-05-24");
    expect(dues({ joinedOn: "2027-03-18" })[0]).toBe("2027-03-18");
  });

  it("a two-month mark also covers each month in it, but one month does not cover two", () => {
    const two = [{ kind: "vat" as const, period_start: "2027-01-01", period_end: "2027-02-28" }];
    expect(deadlinesFor({ ...base, vatPeriodMonths: 1 }, two).filter((d) => d.filed).map((d) => d.periodEnd)).toEqual(["2027-01-31", "2027-02-28"]);
    const one = [{ kind: "vat" as const, period_start: "2027-02-01", period_end: "2027-02-28" }];
    expect(deadlinesFor(base, one).some((d) => d.filed)).toBe(false);
    const other = [{ kind: "advance" as const, period_start: "2027-01-01", period_end: "2027-02-28" }];
    expect(deadlinesFor(base, other).some((d) => d.filed)).toBe(false);
  });
});

describe("reminders", () => {
  const remind = (today: string, p: Partial<TaxProfile> = {}, filings: Parameters<typeof deadlinesFor>[1] = []) =>
    deadlineReminders(deadlinesFor({ ...base, ...p }, filings), today);

  it("start when the period is over, and become urgent a week before", () => {
    expect(remind("2026-12-31")).toEqual([]);
    expect(remind("2027-01-01")).toMatchObject([{ level: "heads_up", href: "/deadlines" }]);
    expect(remind("2027-01-10")[0].level).toBe("heads_up");
    expect(remind("2027-01-11")[0].level).toBe("action");
  });

  it("say today, tomorrow and passed in plain words", () => {
    expect(dueText("2027-01-18", "2027-01-18")).toBe("המועד האחרון הוא היום");
    expect(dueText("2027-01-18", "2027-01-17")).toBe("המועד האחרון הוא מחר");
    expect(remind("2027-01-19")[0].text).toContain("לא סומן שהוגש");
  });

  it("stop when it is marked as filed", () => {
    expect(remind("2027-01-15", {}, [{ kind: "vat", period_start: "2026-11-01", period_end: "2026-12-31" }])).toEqual([]);
  });

  it("several late reports are one line, and the next one is still shown", () => {
    const items = remind("2027-04-02", { vatPeriodMonths: 1 });
    expect(items.map((i) => i.key)).toEqual(["tax_vat_late", "tax_vat_2027-03-31"]);
    expect(items[0].text).toContain("3");
  });

  it("say so when next year's dates are missing", () => {
    const all = [{ kind: "vat" as const, period_start: "2026-11-01", period_end: "2028-01-31" }];
    expect(remind("2028-02-01", {}, all).map((i) => i.key)).toEqual(["tax_calendar"]);
  });
});
