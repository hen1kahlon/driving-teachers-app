-- Stage 3ב: automatic editing. A worker (separate server, secret key) transcribes
-- and renders; the teacher reviews the transcript and approves the result.
alter type public.video_status add value if not exists 'transcribing';
alter type public.video_status add value if not exists 'transcript_ready';
alter type public.video_status add value if not exists 'render_queued';
alter type public.video_status add value if not exists 'rendering';

alter table public.videos
  add column transcript jsonb,                 -- [{ "w": "שלום", "s": 0.12, "e": 0.5 }, ...] (teacher can fix words)
  add column duration_seconds numeric(8,2),
  add column edited_path text,                 -- rendered result in the same private bucket
  add column end_name text check (end_name is null or char_length(end_name) <= 60),
  add column end_city text check (end_city is null or char_length(end_city) <= 40),
  add column end_phone text check (end_phone is null or char_length(end_phone) <= 20),
  add column error_code text check (error_code is null or char_length(error_code) <= 40),
  add column updated_at timestamptz not null default now();

-- The teacher may edit title, style and end-card text; everything else is server-only.
grant update (title, style, end_name, end_city, end_phone) on public.videos to authenticated;

create trigger videos_touch before update on public.videos
  for each row execute function public.touch_updated_at();
