# Support access and admin area (stage 1ו)

Rule: the admin (Hen) never sees a teacher's content by default.

## What the admin sees without consent
`/admin` shows, through `admin_*` database functions that need a two-factor session: teachers (name, email, school, subscription status, last sign-in) and counts per teacher (income reports, expense pages, unreadable pages, packages). No content, no amounts, no files.

Becoming admin: set the role by hand in the database (`user_roles.role = 'admin'`) for one account. The admin page returns "not found" to everyone else. An admin without a two-factor session is sent to `/admin/mfa` (TOTP enrollment or code).

## Consented support access
1. Teacher opens `/support`, picks areas (expenses, income without students' names and ids, accountant package status) and a duration (15, 30, 60 minutes), and gets an 8-digit code, shown once.
2. Teacher tells Hen the code. Hen enters it at `/admin`. The code works once and for 30 minutes.
3. Hen gets a read-only window for the chosen areas until the access time ends. Every page checks, on every request: admin with 2FA, the grant is his, redeemed, not cancelled, not expired, scope included.
4. The teacher sees "support connected" on the home page, and can cancel at any moment (it takes effect on the next request). Hen can end it too.
5. Every step is in the append-only audit log, readable by the teacher on `/support`: code created, redeemed, each view (area, month, count), cancelled. Admin cannot delete it. Details are filtered to a short allowlist (`safeAuditDetails`).

Only an HMAC of the code is stored (`SUPPORT_CODE_KEY`, falls back to `ENCRYPTION_MASTER_KEY`). Five wrong codes in ten minutes lock the admin out for a while.

## Not built (by design, for now)
- Edit permission for support. The teacher-approved edit option from the spec needs its own design; today support is read-only only.
- No "sign in as the teacher".
- Admin pages never select student names, ids, accountant details, file paths or files. `tests/unit/support.test.ts` fails if the admin source mentions them.
- Admin account settings (stop an account, change plan, global parameters) are not part of this PR.

## How leaks are checked
- Unit test scans `src/app/admin` for forbidden columns and storage access.
- Logs go only through `logEvent` (allowlist). The audit helper has its own allowlist.
- `tests/db/support.test.ts`: isolation, teachers can only cancel, redeem is service-only and single-use, expired and cancelled codes fail, audit log cannot be erased. Needs the local Supabase stack.

## Account management (same stage)
`/admin` now also has, per teacher: change subscription status and trial end, suspend or reactivate. `/admin/settings`: app name, monthly price, trial days, default report period (only these four keys, validated in the database). `/admin/schools`: approve a school a teacher added, or merge a duplicate into an existing school.
- Suspending sets `user_roles.suspended_at` and bans sign-in at the auth layer. The proxy sends a suspended teacher to `/suspended` on every request. Data is kept. An admin account cannot be suspended.
- All these changes are `admin_*` functions: admin + two-factor session, audit log entry without personal content.
- Not built: resetting a teacher's two-factor (teachers don't have it yet).
