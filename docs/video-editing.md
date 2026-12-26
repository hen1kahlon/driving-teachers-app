# עריכת סרטונים (stage 3ב)

Flow: upload (3א) → worker transcribes (Hebrew, word timestamps) → the teacher sees the transcript, fixes words, picks a style (clean / colorful / minimal) and end-card details (name, city, phone; defaults from the profile) → worker renders → the teacher watches, downloads, or approves. **Nothing is published** (that is 3ג).

Statuses: uploading → uploaded → transcribing → transcript_ready → render_queued → rendering → ready → approved (failed from any worker step; the teacher can retry). When the keeping time is over: expired (`videos.md`).

Rendering (`src/lib/video/*`, pure and tested): cut silences longer than 0.6 s (0.12 s padding), 2–4 words per caption with the spoken word in a bright colour, an emoji for a few keywords (motorcycle, car, test, licence, helmet…), 1080x1920, a 3 s end card, ASS subtitles through ffmpeg. Transcript text is stripped of ASS control characters.

Worker (`worker/edit-worker.ts`): runs on its own small server with ffmpeg, the secret Supabase key and an OpenAI key; claims one job at a time, the longest waiting first, by status change, so two workers never take one (`src/lib/video/queue.ts`). While it works it marks the video once a minute; a video with no sign of life for 15 minutes (the worker crashed) becomes `failed` with code `interrupted`, the minutes go back and the teacher can retry. Once an hour it removes the files of old videos (`videos.md`). Logs only codes and counts.

Captions: Hebrew order is set in the style and at the start of each line, lines are broken by our code (22 characters), and a caption never overlaps the next one. The end card sits on a dark layer. Rendering works on Windows paths too.

Faults the teacher can understand (`WORK_ERRORS` in `rules.ts`): no sound in the file, no speech, too long, broken length, work that stopped. When the file itself is the problem no edit button is shown, because a retry gives the same result. A fault of the transcription service gives the minutes back.

Checked on 2026-12-26 with real ffmpeg, invented videos and a stand-in for the transcription service. Not checked: real Hebrew transcription, a real worker server, the Heebo font.

Cost: transcription about half a cent per minute; the server is a fixed monthly cost. Plans/limits per teacher (monthly minutes) are to be added with the subscription tiers.

Not yet: publishing (3ג), per-teacher minute caps, background music, b-roll, other aspect ratios, preview of captions before rendering.
Setup still needed from Hen: an OpenAI account and key, a worker server, the Heebo font files.

## המחשות (stage 3ג)

While rendering, the worker adds illustrations from what is said (`src/lib/video/visuals.ts`, pure and tested), unless the teacher turns it off:
- **Road signs** (stop, yield, no entry, pedestrian crossing, speed limits 30–110 when "מהירות" is followed by the number): drawn as simple SVG (`signs.ts`). **Any PNG in `worker/assets/signs/<id>.png` (for example `stop.png`, `speed_50.png`) replaces our drawing**, so the teacher's official sign board can be used. Not drawn by us because accuracy matters: the rest of the sign board, until Hen sends it.
- **Situation animations** (top view, 4 s, drawn frame by frame, `scenes.ts`): pedestrian crossing (car stops, person crosses) and intersection (the car with priority passes, the other waits). Triggered by "מעבר חציה", "הולכי רגל", "צומת", "הצטלבות".
- One illustration at a time at the top of the frame, at most 6 per video, the same one not repeated within 6 s.
- Adding a sign or scene: a rule in `visuals.ts` + a drawing in `signs.ts` / `scenes.ts`.

### Official signs (from the Ministry of Transport sign board, Sept 2022)
`worker/assets/signs/` holds official images (cut from the board, background made transparent) for: stop (302), yield (301), no entry (402), pedestrian crossing (306), and speed limit 40 (426). Other speed limits and any sign without a file are still drawn by `signs.ts`. To add a sign, put `<id>.png` in that folder (ids: stop, yield, no_entry, crosswalk, speed_30 … speed_110).
