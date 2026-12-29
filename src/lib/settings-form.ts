export const SETTING_KEYS = ["app_name", "monthly_price", "trial_days", "default_report_period_months"] as const;
type Key = (typeof SETTING_KEYS)[number];

/** The general settings from the admin's form, or null when one of them is not valid. The database checks the same limits again. */
export function readSettings(field: (key: Key) => string): Record<Key, string | number | null> | null {
  const text = (key: Key) => field(key).trim();
  const whole = (key: Key, min: number, max: number) => {
    const n = text(key) === "" ? NaN : Number(text(key));
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const name = text("app_name"), days = whole("trial_days", 0, 365), months = whole("default_report_period_months", 1, 12);
  const price = text("monthly_price") === "" ? null : Number(text("monthly_price")); // empty: not decided yet
  if (!name || name.length > 60 || days === null || months === null) return null;
  if (price !== null && !(price >= 0 && price <= 10_000)) return null;
  return { app_name: name, monthly_price: price, trial_days: days, default_report_period_months: months };
}
