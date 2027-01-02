# עריכת סרטונים (stage 3ב)

Flow: upload (3א) → worker transcribes (Hebrew, word timestamps) → the teacher sees the transcript, fixes the text, picks a style (clean / colorful / minimal) and end-card details (name, city, phone; defaults from the profile) → worker renders → the teacher watches, downloads, or approves. **Nothing is published** (that is 3ג).

Statuses: uploading → uploaded → transcribing → transcript_ready → render_queued → rendering → ready → approved (failed from any worker step; the teacher can retry). When the keeping time is over: expired (`videos.md`).

Rendering (`src/lib/video/*`, pure and tested): cut silences longer than 0.6 s (0.12 s padding), 2–4 words per caption with the spoken word in a bright colour, an emoji for a few keywords (motorcycle, car, test, licence, helmet…), 1080x1920, a 3 s end card, ASS subtitles through ffmpeg. Transcript text is stripped of ASS control characters.

Worker (`worker/edit-worker.ts`): runs on its own small server with ffmpeg, the secret Supabase key and a transcription key; claims one job at a time, the longest waiting first, by status change, so two workers never take one (`src/lib/video/queue.ts`). While it works it marks the video once a minute; a video with no sign of life for 15 minutes (the worker crashed) becomes `failed` with code `interrupted`, the minutes go back and the teacher can retry. Once an hour it removes the files of old videos (`videos.md`). Logs only codes and counts.

Captions: Hebrew order is set in the style and at the start of each line, lines are broken by our code (22 characters), and a caption never overlaps the next one. The end card sits on a dark layer. Rendering works on Windows paths too.

Faults the teacher can understand (`WORK_ERRORS` in `rules.ts`): no sound in the file, no speech, too long, broken length, work that stopped. When the file itself is the problem no edit button is shown, because a retry gives the same result. A fault of the transcription service gives the minutes back.

Checked on 2026-12-26 with real ffmpeg, invented videos and a stand-in for the transcription service. Not checked: real Hebrew transcription.

## The editing screen

- The player is at the top and stays there while the text is scrolled. Before the first edit it plays the original, and after it both can be played (`/videos/<id>/file?source=raw`, a short link for the owner only).
- The text is edited in short lines (`toLines` in `lines.ts`: a sentence, a pause or ten words). Pressing the time of a line plays it, and the line that is playing is marked.
- Every word still has a time. `retime` keeps the times of the words that did not change, and the new words take the time of what they replaced. A line starts and ends when it did before, so fixing text never changes what is cut out of the video. The server checks this (`checkWords`) and refuses other times.
- Everything is saved by itself, a second after the last change and when the page is left. The state is written under the player. Without reception it says so and tries again.
- A video whose file name says nothing (`IMG_1234`, `VID-…-WA0003`) is shown by the day and hour it was uploaded (`title.ts`). The stored name does not change until the teacher gives one.
- A video that failed shows the reason in the list and on its page, and a retry button that goes on from the step that failed with the same choices. A fault without words of its own shows a code for support. When the file is the problem there is no retry.

A video that waits in the queue for more than an hour says so on its page (`waitsLong`): usually the worker is not running.

## Transcription services

`src/lib/video/transcribe.ts` hides three services behind one function: Soniox (`stt-async-v6`, Europe), ElevenLabs (`scribe_v3`) and OpenAI (`whisper-1`, closes on 2027-02-26, a temporary fallback). `TRANSCRIBE_PROVIDER` picks one; when it is empty, the first that has a key. A wrong name stops the work and never moves the audio to another service. Every fault is a code that starts with `transcribe_`, and gives the minutes back.
- Only the sound is sent, under a fixed file name. Soniox: the audio and the text are deleted as soon as the answer was read.
- Soniox answers in pieces of words; `wordsFromTokens` joins them by the spaces of the full text. **Not yet seen with a real answer.**
- **Choosing (Q2):** `npm run transcribe:compare -- video.mp4 --correct text.txt` runs every service that has a key, counts mistakes and saves the words for `npm run edit:file -- video.mp4 --transcript <file>`. Invented videos only.

## Where it runs
- Hen's computer for now: double-click `worker/start.cmd`. It checks everything first (`npm run worker:check`) and works while the window is open.
- A server before the pilot: `worker/install-server.sh` on Ubuntu 24.04. It installs, runs as a user without rights and starts again by itself. Tried on 2026-12-26 on a clean Ubuntu 24.04 with its real system service: it edited a video, came back by itself after it was killed, and after a restart of the server.
- The Heebo font is in `worker/fonts` (SIL Open Font License, `OFL.txt`).
- `setup-keys.cmd` (`scripts/setup-keys.ts`) puts the owner's keys in Vercel and in `.env.worker`.
- `setup-video.cmd` (the same script with `--video`) asks only for the database key and one transcription key, needs no Vercel sign-in, and then starts the worker.
- Settings: `.env.worker.example`.

Not yet: publishing (3ג), background music, b-roll, other aspect ratios, preview of captions before rendering.
Setup still needed from Hen: `setup-guide-he.md`.

## המחשות (stage 3ג)

While rendering, the worker adds illustrations from what is said (`src/lib/video/visuals.ts`, pure and tested), unless the teacher turns it off:
- **Road signs** (stop when only "עצור" is said, yield, no entry, pedestrian crossing, speed limits 30–110 when "מהירות" is followed by the number): drawn as simple SVG (`signs.ts`). **Any PNG in `worker/assets/signs/<id>.png` (for example `stop.png`, `speed_50.png`) replaces our drawing**, so the teacher's official sign board can be used. Not drawn by us because accuracy matters: the rest of the sign board, until Hen sends it.
- **Situation animations** (top view, 4 to 7 s, drawn frame by frame with a short caption for each stage, `scenes.ts`): full stop at a stop sign ("תמרור עצור", "עצירה מלאה"), lane change with mirror, signal and blind spot ("מחליפים נתיב", "החלפת נתיב", "שטח מת"), pedestrian crossing ("מעבר חציה" in both spellings, "הולכי רגל"), roundabout ("כיכר", "מעגל תנועה"), parallel parking ("חניה במקביל", "חניה מקבילה"), traffic light ("רמזור", "אור אדום"), keeping distance with a two second count ("שומרים מרחק", "מרחק בטוח") and intersection ("צומת", "הצטלבות"). All 49 goals of the student card have one too (`scenes-cabin.ts` for stage A, `scenes-road.ts` for B, `scenes-traffic.ts` for C and D), triggered by the name of the goal and by common ways to say it ("פונים ימינה", "פרסה", "חניה לאחור", "מקום חסום"). They have transparent round corners, and fade in and out.
- A word counts also with what Hebrew adds before it ("כשפונים", "וכשהרמזור"). Checked with 50 sentences in a computer voice through the real transcription: 49 chose the right animation, and the last one names two subjects and shows the first.
- The facts in the animations were compared with the Traffic Regulations, the official sign board and the exam key of the driving teachers' course (kerb colours, stopping on the left of a one-way street, giving way, railway, emergency vehicle, hands on the wheel). No official text was found for a skid and hazard lights after an emergency stop, so Hen decided (2026-12-27): in a skid no hard braking, also with ABS, and no hazard lights after an emergency stop. The order of the emergency return from the shoulder waits for the book of the tasks.
- The goal about give way signs shows both of them one after the other (`priority_signs`): give way without standing still, and then a stop sign. The stop sign alone has its own animation too.
- One illustration at a time, above the subtitles and below the face (it ends at 1340 of 1920, `ffmpeg.ts`), at most 6 per video, the same one not repeated within 6 s.
- **Student card:** `src/lib/video/lessons.ts` lists its 49 goals. `npm run lessons -- <folder> [stage]` makes a picture with numbered stages for every goal, and one video of all of them. The pictures are not shown in the app.
- **Motorcycle card:** 43 goals (`MOTO_LESSONS`), one count for all the stages and no chapters. Stage A and two more have their own drawings (`bike-kit.ts`, `scenes-moto.ts`). The other 23 are the car's situations with a motorcycle in place of our car (`SAME_ROAD`). Its animations have ids that start with `m_`. In a teacher's video they appear only for things that a car does not have (helmet, figure eight, clutch). `npm run lessons -- <folder> moto` makes the pictures.
- **Spoken explanation:** `narration.ts` has one sentence for every stage, in our own words, and it is also the text under the film. `npm run lessons:voice` records what is new into `private/narration` with ElevenLabs (`eleven_v3`, the voice "Brian", a man, chosen by Hen); the key in `.env.worker` needs the permission "Text to Speech". Only our own sentences are sent. `npm run lessons:site` then slows the animation down so that every sentence ends in its stage (`pace`). The voice is only in the films of the lessons screen, not in the videos of teachers. One film for a check: `npx tsx worker/lessons.ts <folder> --site --only=<scene>`.
- **Lessons screen (`/lessons`, for the teacher only):** a tab for the car and one for the motorcycle, the goals by stage, and a page for each goal with its animation and voice, its steps and explanation in words, and the next and previous goal. No student names, no progress and no sharing. The films are in `public/lesson-films/<scene>.mp4` and open only after sign-in. The film starts with sound; when the phone refuses, it plays silently with a button for the voice. **After a change in an animation run `npm run lessons:site`, and after a change in the words first `npm run lessons:voice`**, otherwise the screen shows the old one.
- Adding a sign or scene: a rule in `visuals.ts` + a drawing in `signs.ts` / `scenes.ts`.

### Official signs (from the Ministry of Transport sign board, Sept 2022)
`worker/assets/signs/` holds official images (cut from the board, background made transparent) for: stop (302), yield (301), no entry (402), pedestrian crossing (306), and speed limit 40 (426). Other speed limits and any sign without a file are still drawn by `signs.ts`. To add a sign, put `<id>.png` in that folder (ids: stop, yield, no_entry, crosswalk, speed_30 … speed_110).
