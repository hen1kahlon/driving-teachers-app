# סרטונים (stage 3א)

`/videos`: the teacher uploads a raw video (MP4/MOV/WEBM, up to 500 MB). The file goes straight from the browser to a private storage bucket through a one-time signed link (Vercel's request limit is too small for video), then `/videos/finish` checks it arrived. The teacher sees a list, can delete, and (in the database) pick a style: clean, colorful or minimal.

- The monthly package is checked before the upload starts, and again at the end. An upload that failed is taken off the list. The button shows how much was sent, and a connection with no movement for a minute ends the upload (`src/lib/video/send-file.ts`). A program of the worker that hangs is stopped after 45 minutes, so the queue goes on.
- Not encrypted per teacher: marketing videos are meant to be public, and the files are too big for envelope encryption. Still private: no storage policies, only the server reads them.
- Status is moved by the server only (RLS grants the teacher update on title and style only).

## How long a video is kept

| File | Goes after | Counted from |
|---|---|---|
| Original | 30 full days (Israel) | the last action: transcript ready, words fixed, edit finished or failed, approval |
| Edited | 90 full days, and at least 14 after a post | the same |

- A video that was never edited has only the original, so it is finished after 30 days.
- A video that is being worked on has no date. A post that is waiting, being sent or unclear keeps the edited file.
- Anything that happens to a post (scheduled, sent, failed, cancelled) moves the date to at least 14 days later, so a cancelled post never causes an immediate deletion.
- After the original is gone the video can still be watched, downloaded, approved and published, but not edited again. After both are gone the status is `expired`. The row stays, because the monthly minutes and the history of posts hang on it.
- The teacher sees the date on the video page, and in the last week also in the list and on the home page. There is no email about it, so a teacher who does not open the app is not told.
- Receipts, invoices and income reports are never deleted by this.

The database decides (`20261231000012_video_retention.sql`): triggers set the dates, and `expire_videos()` marks what is due and lists the files in `video_file_deletions`. The worker calls it once an hour and removes the files (`src/lib/video/retention.ts`); a path leaves the list only after storage confirmed, so a failure is tried again. To change the days, change both the migration (a new one) and `retention.ts`; a unit test compares them.

The migration has to run before this version of the site goes live: the video screens read the new columns.

Next stages (spec section 5): 3ב editing pipeline (Hebrew transcript, silence cutting, tight captions, emojis, end block with name, city and phone, approval before anything leaves), 3ג publishing to Instagram, Facebook, TikTok and YouTube Shorts with scheduling. Each network needs its own app approval and keys from Hen.
