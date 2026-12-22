# חבילות מנוי (stage 4)

- Table `plans`: id, Hebrew name, monthly price (empty = undecided), editing minutes per month, posts per month, sort, active. Seeded: starter (30 min / 10 posts), pro (120 / 60), school (400 / 300). Prices empty.
- `subscriptions.plan_id` (default `starter`). Only an admin can change plans or assign them (`admin_save_plan`, `admin_set_plan`: admin + two-factor, audited). Teachers can read plans, never write.
- Enforced on the server, in three places: video upload finish (month already used up), the editing worker after the real length is known and before paying for transcription (this video would go over), and scheduling a post (posts used + new ones over the limit). A canceled subscription blocks all three. Errors are shown in Hebrew.
- Use is counted from the data itself, per Israel-time calendar month: sum of `videos.duration_seconds` created this month, and non-cancelled `video_posts` created this month. Nothing is stored twice, so it cannot drift.
- Teacher screen `/plan` shows use and what is left. Admin screens: `/admin/plans`.
- Not built yet: payment and billing, upgrade by the teacher, warning before the limit, OCR scan limits per plan (a global monthly cap already exists).
