// Filing dates, copied from the Tax Authority's yearly notice. Not computed: holidays move them.
// The key is the month being reported; the dates are usually in the month after it.
// Next year's notice is normally published in October. How to add it: docs/tax-rules.md, section 2.

export type FilingDates = {
  periodic: string; // periodic VAT report and income tax advances
  detailed: string; // detailed VAT report
};

export const CALENDAR_SOURCES = {
  2026: "https://www.gov.il/he/pages/pa151025-2",
  2027: "https://www.gov.il/he/pages/pa131026-1",
} as const;

export const FILING_CALENDAR: Readonly<Record<string, FilingDates>> = {
  // Reminders start with the first dates of 2027, so earlier months of 2026 are not listed.
  "2026-12": { periodic: "2027-01-18", detailed: "2027-01-26" },
  "2027-01": { periodic: "2027-02-15", detailed: "2027-02-23" },
  "2027-02": { periodic: "2027-03-18", detailed: "2027-03-25" },
  "2027-03": { periodic: "2027-04-15", detailed: "2027-04-29" },
  "2027-04": { periodic: "2027-05-24", detailed: "2027-05-24" },
  "2027-05": { periodic: "2027-06-17", detailed: "2027-06-23" },
  "2027-06": { periodic: "2027-07-15", detailed: "2027-07-26" },
  "2027-07": { periodic: "2027-08-16", detailed: "2027-08-23" },
  "2027-08": { periodic: "2027-09-15", detailed: "2027-09-23" },
  "2027-09": { periodic: "2027-10-28", detailed: "2027-10-28" },
  "2027-10": { periodic: "2027-11-15", detailed: "2027-11-23" },
  "2027-11": { periodic: "2027-12-15", detailed: "2027-12-23" },
  "2027-12": { periodic: "2028-01-17", detailed: "2028-01-24" },
};
