import { describe, expect, it } from "vitest";
import { addMonths, computeDigest, type DigestInput } from "../../src/lib/digest/compute";

const base: DigestInput = {
  today: "2027-03-15",
  countedExpenses: [],
  expensesWaiting: 0,
  expensesUnreadable: 0,
  expensesPossibleDuplicate: 0,
  incomeReportsToReview: 0,
  incomeMonths: [],
  hasEverUploadedIncome: false,
  packageState: "done",
  packagePeriodText: "ינואר עד פברואר 2027",
  packagePeriodStart: "2027-01-01",
  videosGoingSoon: 0,
};
const keys = (i: Partial<DigestInput>) => computeDigest({ ...base, ...i }).map((x) => x.key);
const fuel = (...months: string[]) => months.map((month) => ({ month, category: "fuel" }));

describe("digest", () => {
  it("is empty when everything is in order", () => {
    expect(keys({})).toEqual([]);
  });

  it("flags the package for the last period, until sent", () => {
    expect(keys({ packageState: "missing" })).toEqual(["package_missing"]);
    expect(keys({ packageState: "unsent" })).toEqual(["package_unsent"]);
  });

  it("lists what waits for the teacher before the heads-up items", () => {
    const k = keys({ expensesUnreadable: 2, expensesWaiting: 5, incomeReportsToReview: 1 });
    expect(k).toEqual(["unreadable", "income_review", "waiting"]);
  });

  it("flags a monthly category that was there in 2 of the last 3 months and is missing now", () => {
    expect(keys({ countedExpenses: fuel("2027-02-01", "2027-01-01") })).toEqual(["missing_fuel"]);
    expect(keys({ countedExpenses: fuel("2027-02-01") })).toEqual([]); // no habit yet
    expect(keys({ countedExpenses: fuel("2027-02-01", "2027-01-01", "2027-03-01") })).toEqual([]); // arrived this month
  });

  it("does not flag early in the month", () => {
    expect(keys({ today: "2027-03-09", countedExpenses: fuel("2027-02-01", "2027-01-01") })).toEqual([]);
  });

  it("never flags irregular categories", () => {
    const parts = ["2027-02-01", "2027-01-01"].map((month) => ({ month, category: "parts" }));
    expect(keys({ countedExpenses: parts })).toEqual([]);
  });

  it("flags a month with no income only for teachers who upload reports", () => {
    expect(keys({ hasEverUploadedIncome: true, incomeMonths: ["2027-01-01"] })).toEqual(["income_last_month"]);
    expect(keys({ hasEverUploadedIncome: true, incomeMonths: ["2027-02-01"] })).toEqual([]);
    expect(keys({ hasEverUploadedIncome: false, incomeMonths: [] })).toEqual([]);
  });

  it("says that videos are about to be deleted, before it happens", () => {
    expect(keys({ videosGoingSoon: 2, expensesWaiting: 1 })).toEqual(["videos_going", "waiting"]);
    expect(computeDigest({ ...base, videosGoingSoon: 1 })[0]).toMatchObject({ href: "/videos", level: "action", text: expect.stringContaining("סרטון אחד יימחק") });
  });

  it("adds months across a year boundary", () => {
    expect(addMonths("2027-01-01", -1)).toBe("2026-12-01");
    expect(addMonths("2026-11-01", 3)).toBe("2027-02-01");
  });
});
