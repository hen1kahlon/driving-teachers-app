# עריכת סרטונים (stage 3ב)

Flow: upload (3א) → worker transcribes (Hebrew, word timestamps) → the teacher sees the transcript, fixes words, picks a style (clean / colorful / minimal) and end-card details (name, city, phone; defaults from the profile) → worker renders → the teacher watches, downloads, or approves. **Nothing is published** (that is 3ג).

Statuses: uploading → uploaded → transcribing → transcript_ready → render_queued → rendering → ready → approved (failed from any worker step; the teacher can retry).

Rendering (`src/lib/video/*`, pure and tested): cut silences longer than 0.6 s (0.12 s padding), 2–4 words per caption with the spoken word in a bright colour, an emoji for a few keywords (motorcycle, car, test, licence, helmet…), 1080x1920, a 3 s end card, ASS subtitles through ffmpeg. Transcript text is stripped of ASS control characters.

Worker (`worker/edit-worker.ts`): runs on its own small server with ffmpeg, the secret Supabase key and an OpenAI key; claims jobs by status change so two workers never take one. Logs only codes and counts.

Cost: transcription about half a cent per minute; the server is a fixed monthly cost. Plans/limits per teacher (monthly minutes) are to be added with the subscription tiers.

Not yet: publishing (3ג), per-teacher minute caps, background music, b-roll, other aspect ratios, preview of captions before rendering.
Setup still needed from Hen: an OpenAI account and key, a worker server, the Heebo font files.
