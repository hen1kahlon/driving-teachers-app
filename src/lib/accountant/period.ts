// Reporting periods for the accountant package. Periods are aligned to the
// calendar year and have the length the teacher chose (1 to 12 months):
// with 2 months they are Jan-Feb, Mar-Apr, and so on. When the length does not
// divide 12, the last period of the year is shorter.

export type Period = {
  start: string; // first day, YYYY-MM-DD
  end: string; // last day, YYYY-MM-DD
  months: string[]; // first day of each month, YYYY-MM-01
};

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export function periodContaining(year: number, month: number, lengthMonths: number): Period {
  if (!Number.isInteger(lengthMonths) || lengthMonths < 1 || lengthMonths > 12) throw new Error("bad period length");
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new Error("bad month");
  const first = Math.floor((month - 1) / lengthMonths) * lengthMonths + 1;
  const last = Math.min(first + lengthMonths - 1, 12);
  const months: string[] = [];
  for (let m = first; m <= last; m++) months.push(`${year}-${pad(m)}-01`);
  return { start: `${year}-${pad(first)}-01`, end: `${year}-${pad(last)}-${pad(lastDay(year, last))}`, months };
}

/** Today in Israel as YYYY-MM-DD. */
export function israelToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** The most recent period that has fully ended before `today`. */
export function lastCompletedPeriod(today: string, lengthMonths: number): Period {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const current = periodContaining(year, month, lengthMonths);
  // The period holding today has not ended (its end is today or later), so step back one day before its start.
  const before = new Date(Date.UTC(year, Number(current.start.slice(5, 7)) - 1, 1) - 24 * 3600 * 1000);
  return periodContaining(before.getUTCFullYear(), before.getUTCMonth() + 1, lengthMonths);
}

export function periodKey(p: Pick<Period, "start" | "end">): string {
  return `${p.start}..${p.end}`;
}

const MONTHS_HE = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
export const monthLabel = (firstOfMonth: string) => `${MONTHS_HE[Number(firstOfMonth.slice(5, 7)) - 1]} ${firstOfMonth.slice(0, 4)}`;
export const periodLabel = (p: Period) =>
  p.months.length === 1 ? monthLabel(p.months[0]) : `${MONTHS_HE[Number(p.start.slice(5, 7)) - 1]} עד ${monthLabel(p.months[p.months.length - 1])}`;

/** Rebuilds a period from its stored first and last day. */
export function periodFromRange(start: string, end: string): Period {
  const months: string[] = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7));
  const endY = Number(end.slice(0, 4));
  const endM = Number(end.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    months.push(`${y}-${pad(m)}-01`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return { start, end, months };
}
