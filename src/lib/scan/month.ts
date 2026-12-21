import { israelDate } from "../expenses/checks";

/** How many months back a scan may be filed under (this month included). */
export const SCAN_MONTHS_BACK = 24;

/** "YYYY-MM" for this month and the ones before it, newest first. */
export function scanMonthChoices(now = new Date(), count = SCAN_MONTHS_BACK): string[] {
  const today = israelDate(now);
  let y = Number(today.slice(0, 4));
  let m = Number(today.slice(5, 7));
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (--m === 0) (m = 12), y--;
  }
  return out;
}

/** The month a scan is filed under when its date can't be read: "YYYY-MM" in, "YYYY-MM-01" out, or null if not allowed. */
export function allowedMonth(value: unknown, now = new Date()): string | null {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  return scanMonthChoices(now).includes(value) ? `${value}-01` : null;
}
