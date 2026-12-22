# סרטונים (stage 3א)

`/videos`: the teacher uploads a raw video (MP4/MOV/WEBM, up to 500 MB). The file goes straight from the browser to a private storage bucket through a one-time signed link (Vercel's request limit is too small for video), then `/videos/finish` checks it arrived. The teacher sees a list, can delete, and (in the database) pick a style: clean, colorful or minimal.

- Not encrypted per teacher: marketing videos are meant to be public, and the files are too big for envelope encryption. Still private: no storage policies, only the server reads them.
- Status is moved by the server only (RLS grants the teacher update on title and style only).

Next stages (spec section 5): 3ב editing pipeline (Hebrew transcript, silence cutting, tight captions, emojis, end block with name, city and phone, approval before anything leaves), 3ג publishing to Instagram, Facebook, TikTok and YouTube Shorts with scheduling. Each network needs its own app approval and keys from Hen.
