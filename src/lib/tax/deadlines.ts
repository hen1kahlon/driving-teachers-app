// Which reports a teacher has to file and by when, from their profile and the official calendar. Pure.

import { periodContaining, periodFromRange, periodLabel } from "@/lib/accountant/period";
import type { DigestItem } from "@/lib/digest/compute";
import { FILING_CALENDAR } from "./calendar";

export type TaxProfile = {
  vatPeriodMonths: 1 | 2;
  vatDetailed: "yes" | "no" | "unknown";
  advanceMethod: "rate" | "amount" | "none" | "unknown";
  advancePeriodMonths: 1 | 2 | null;
  businessOpenedOn: string; // YYYY-MM-DD
  /** The day the teacher joined. Dates before it are not ours to remind about. */
  joinedOn: string;
};

export type FilingKind = "vat" | "advance";
export type Filing = { kind: FilingKind; period_start: string; period_end: string };

export type Deadline = {
  kind: FilingKind;
  /** detailed: the VAT report that lists invoices. fixed: an advance of a set amount. */
  variant: "periodic" | "detailed" | "rate" | "fixed";
  periodStart: string;
  periodEnd: string;
  due: string;
  /** For VAT when the teacher is not sure which report they file: the later date of the detailed one. */
  dueIfDetailed: string | null;
  filed: boolean;
};

/** From this many days before the date, the reminder moves to the top of the list. */
export const URGENT_DAYS = 7;

const DAY = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const daysUntil = (today: string, date: string) => Math.round((utc(date) - utc(today)) / DAY);
export const shortDate = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;

const MONTHS = Object.keys(FILING_CALENDAR).sort();
const periodEndingIn = (month: string, length: number) => {
  const p = periodContaining(Number(month.slice(0, 4)), Number(month.slice(5, 7)), length);
  return p.end.slice(0, 7) === month ? p : null; // a two-month period is filed by the date of its second month
};

export function deadlinesFor(profile: TaxProfile, filings: Filing[]): Deadline[] {
  // Covered, not equal: a teacher who moved from two months to one has already filed both of them.
  const isFiled = (kind: FilingKind, start: string, end: string) =>
    filings.some((f) => f.kind === kind && f.period_start <= start && f.period_end >= end);

  const out: Deadline[] = [];
  const add = (d: Omit<Deadline, "filed">) => {
    if (d.periodEnd < profile.businessOpenedOn || d.due < profile.joinedOn) return;
    out.push({ ...d, filed: isFiled(d.kind, d.periodStart, d.periodEnd) });
  };

  for (const month of MONTHS) {
    const dates = FILING_CALENDAR[month];

    const vat = periodEndingIn(month, profile.vatPeriodMonths);
    if (vat) {
      const detailed = profile.vatDetailed === "yes";
      add({
        kind: "vat",
        variant: detailed ? "detailed" : "periodic",
        periodStart: vat.start,
        periodEnd: vat.end,
        due: detailed ? dates.detailed : dates.periodic,
        dueIfDetailed: profile.vatDetailed === "unknown" ? dates.detailed : null,
      });
    }

    if (profile.advanceMethod === "rate" && profile.advancePeriodMonths) {
      const p = periodEndingIn(month, profile.advancePeriodMonths);
      if (p) add({ kind: "advance", variant: "rate", periodStart: p.start, periodEnd: p.end, due: dates.periodic, dueIfDetailed: null });
    }
    if (profile.advanceMethod === "amount") {
      // Ten equal payments, February to November. Named by the month they are paid in.
      const paidIn = dates.periodic.slice(0, 7);
      const m = Number(paidIn.slice(5, 7));
      if (m >= 2 && m <= 11) {
        const p = periodContaining(Number(paidIn.slice(0, 4)), m, 1);
        add({ kind: "advance", variant: "fixed", periodStart: p.start, periodEnd: p.end, due: dates.periodic, dueIfDetailed: null });
      }
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || b.kind.localeCompare(a.kind));
}

/** Can be filed now: the period is over. A fixed advance has no period to wait for, only its month. */
export const isOpen = (d: Deadline, today: string) => !d.filed && today >= (d.variant === "fixed" ? d.periodStart : nextDay(d.periodEnd));
const nextDay = (d: string) => new Date(utc(d) + DAY).toISOString().slice(0, 10);

/** False once the last finished month is not in the calendar: next year's dates were not added yet. */
export function calendarCovers(today: string): boolean {
  const first = `${today.slice(0, 7)}-01`;
  const lastFinished = new Date(utc(first) - DAY).toISOString().slice(0, 7);
  return lastFinished <= MONTHS[MONTHS.length - 1];
}

export function deadlineTitle(d: Deadline): string {
  const period = periodLabel(periodFromRange(d.periodStart, d.periodEnd));
  if (d.variant === "detailed") return `דוח מע"מ מפורט, ${period}`;
  if (d.kind === "vat") return `דוח מע"מ, ${period}`;
  return d.variant === "fixed" ? `תשלום מקדמה למס הכנסה, ${period}` : `מקדמה למס הכנסה, ${period}`;
}

export function dueText(due: string, today: string): string {
  const days = daysUntil(today, due);
  if (days < 0) return `המועד עבר ב-${shortDate(due)}`;
  if (days === 0) return "המועד האחרון הוא היום";
  if (days === 1) return "המועד האחרון הוא מחר";
  return `עד ${shortDate(due)}, עוד ${days} ימים`;
}

const LATE_HE: Record<FilingKind, string> = { vat: 'דוחות מע"מ', advance: "מקדמות מס הכנסה" };

/** Lines for the "what needs attention" card. We only know what the teacher marked, so we never say "you did not file". */
export function deadlineReminders(deadlines: Deadline[], today: string): DigestItem[] {
  const items: DigestItem[] = [];
  const open = deadlines.filter((d) => isOpen(d, today));
  for (const kind of ["vat", "advance"] as const) {
    const mine = open.filter((d) => d.kind === kind);
    const late = mine.filter((d) => d.due < today);
    if (late.length > 1)
      items.push({ key: `tax_${kind}_late`, level: "action", href: "/deadlines", text: `${late.length} ${LATE_HE[kind]} שהמועד שלהם עבר לא סומנו כהוגשו.` });
    for (const d of mine) {
      const isLate = d.due < today;
      if (isLate && late.length > 1) continue;
      items.push({
        key: `tax_${kind}_${d.periodEnd}`,
        level: daysUntil(today, d.due) <= URGENT_DAYS ? "action" : "heads_up",
        href: "/deadlines",
        text: isLate ? `${deadlineTitle(d)}: ${dueText(d.due, today)}, ולא סומן שהוגש.` : `${deadlineTitle(d)}: ${dueText(d.due, today)}.`,
      });
    }
  }
  if (!calendarCovers(today))
    items.push({ key: "tax_calendar", level: "heads_up", href: "/deadlines", text: "מועדי הדיווח החדשים עוד לא עודכנו באפליקציה. כדאי לבדוק אותם באתר רשות המסים." });
  return items;
}
