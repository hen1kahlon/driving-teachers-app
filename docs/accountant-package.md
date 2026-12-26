# Accountant package (stage 1ה)

Every period (the teacher's `report_period_months` setting, calendar-aligned) the teacher can produce one package for the accountant.

## What is in it
- `<period>.xlsx`: three RTL sheets: summary (income and expenses by month, by category), income documents, expense documents.
- `דוחות הכנסות/`: the original income reports, decrypted from storage.
- `מסמכי הוצאות/YYYY-MM/`: the expense pages as clean, reduced images, one per document.
- `מסמכי הוצאות - מקור/YYYY-MM/`: the files exactly as the teacher uploaded them (PDF, photo or ZIP). A file that holds several documents appears once, under the name of its first one, and may also hold documents that were not counted. The expense sheet has a column for each folder.
- Not included: payment method, delivery method, student names and ID numbers.

## Alpha Drive and VAT
Alpha Drive prints one amount per document and no VAT. Until the teacher confirms once that the amounts include VAT (`teacher_profiles.alpha_vat_included_at`), the VAT is shown as unknown, never as 0, and the summary sheet says so. After that it is taken out by the rate of the document's date (`src/lib/income/alpha-vat.ts`), on every screen and in the workbook, with a note that it was calculated. The teacher can take the confirmation back. The stored lines are never changed.

## Flow
0. The screen offers the current and the last two periods, and under "older periods" every period that has documents.
1. `/accountant` shows a preview for the period (by month) and what still needs attention (unread pages, possible duplicates, income reports with warnings, months with no income).
2. **Approve** builds and stores the package (encrypted, bucket `accountant-packages`, field `package:<id>`). Nothing is sent.
3. The teacher downloads and checks it.
4. **Send** is a separate button that names the recipient. The recipient is always read from the teacher's own profile, never from the request. Two taps mail it once (an idempotency key per package and address). Sending is audited (`accountant.package.approved`, `accountant.package.sent`).
5. Home page shows a reminder when the last completed period has no package, or has one that was not sent.

## Size
Storage takes files of up to 50MB. The clean pages always go in; originals are added while the package stays under 46MB (`MAX_PACKAGE_BYTES`). Those left out are marked in the sheet, the teacher is told how many, and they stay in the app. The download is streamed, because the host limits the size of an ordinary answer.

## Without email
If `RESEND_API_KEY` / `MAIL_FROM` are empty, or the zip is over 35MB, the screen says so and the teacher downloads the package and sends it by hand.

## Open questions
- Ask the accountant which format he wants (this is a first version: xlsx + zip).

- Pre-launch gates still apply: the app stays closed to real teachers until they are closed.

## Tests
`tests/unit/accountant.test.ts` (periods, summary, workbook), `tests/db/accountant.test.ts` (RLS isolation), `tests/db/package-originals.test.ts` (the originals are byte for byte the same). The last two need the local Supabase stack.
