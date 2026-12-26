# "מה צריך תשומת לב" (stage 2א, first part)

A card at the top of the home page, computed from what is already in the app (the only table of its own is `tax_filings`, the teacher's "I filed it" marks):
- Action items: package for the last finished period (not made, or not sent; not for a period that ended before the teacher joined, unless it has documents), unreadable pages, possible duplicates, income reports with warnings.
- Tax filing dates (`tax-spec.md`, section 3א): heads-up from the day after the period ends, action item from a week before the date and after it. Logic: `src/lib/tax/deadlines.ts`.
- Also an action item: videos that will be deleted within a week (`videos.md`).
- Heads-up: pages waiting to be read, a monthly document that normally arrives and has not (fuel, insurance: seen in 2 of the last 3 months, flagged from day 10 of the month), a month with no income although the teacher uploads reports.
- Parts and "other" are never flagged (irregular).
Logic: `src/lib/digest/compute.ts` (pure, tested). Loader: `src/lib/digest/load.ts` (Row Level Security, the teacher's own rows only).

If something could not be read, the card says so. It never says "all is well" on a failed read, and the menu below it still opens.

Not built yet: sending the digest every morning by email or WhatsApp. It needs a per-teacher opt-in, a scheduled job, and the WhatsApp channel decision.
