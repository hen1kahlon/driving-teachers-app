# Accountant package (stage 1ה)

Every period (the teacher's `report_period_months` setting, calendar-aligned) the teacher can produce one package for the accountant.

## What is in it
- `<period>.xlsx`: three RTL sheets: summary (income and expenses by month, by category), income documents, expense documents.
- `דוחות הכנסות/`: the original income reports, decrypted from storage.
- `מסמכי הוצאות/YYYY-MM/`: the expense pages as images.
- Not included: payment method, delivery method, student names and ID numbers.

## Flow
1. `/accountant` shows a preview for the period (by month) and what still needs attention (unread pages, possible duplicates, income reports with warnings, months with no income).
2. **Approve** builds and stores the package (encrypted, bucket `accountant-packages`, field `package:<id>`). Nothing is sent.
3. The teacher downloads and checks it.
4. **Send** is a separate button that names the recipient. The recipient is always read from the teacher's own profile, never from the request. Sending is audited (`accountant.package.approved`, `accountant.package.sent`).
5. Home page shows a reminder when the last completed period has no package, or has one that was not sent.

## Without email
If `RESEND_API_KEY` / `MAIL_FROM` are empty, or the zip is over 35MB, the screen says so and the teacher downloads the package and sends it by hand.

## Open questions
- Ask the accountant which format he wants (this is a first version: xlsx + zip).
- Expense documents are page images (processed, size-reduced), not the camera originals.
- Pre-launch gates still apply: the app stays closed to real teachers until they are closed.

## Tests
`tests/unit/accountant.test.ts` (periods, summary, workbook), `tests/db/accountant.test.ts` (RLS isolation; needs the local Supabase stack).
