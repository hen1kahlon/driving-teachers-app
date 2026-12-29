import { describe, expect, it } from "vitest";
import { readSettings } from "@/lib/settings-form";

const good: Record<string, string> = { app_name: " דוגמה ", monthly_price: "", trial_days: "30", default_report_period_months: "2" };
const read = (over: Record<string, string> = {}) => readSettings((k) => ({ ...good, ...over })[k] ?? "");

describe("general settings", () => {
  it("reads the form, and an empty price is not a price of zero", () => {
    expect(read()).toEqual({ app_name: "דוגמה", monthly_price: null, trial_days: 30, default_report_period_months: 2 });
    expect(read({ monthly_price: "0" })?.monthly_price).toBe(0);
    expect(read({ monthly_price: "99.9" })?.monthly_price).toBe(99.9);
  });
  it("one wrong value refuses them all", () => {
    for (const bad of <Record<string, string>[]>[{ app_name: "  " }, { app_name: "x".repeat(61) }, { monthly_price: "abc" }, { monthly_price: "-1" }, { monthly_price: "10001" },
      { trial_days: "" }, { trial_days: "366" }, { trial_days: "1.5" }, { default_report_period_months: "0" }, { default_report_period_months: "13" }]) expect(read(bad), JSON.stringify(bad)).toBeNull();
  });
});
