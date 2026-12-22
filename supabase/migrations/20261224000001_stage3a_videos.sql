-- Stage 3א: raw video uploads (the editing pipeline and publishing come later).
-- Marketing videos are meant to be public, so they are not envelope-encrypted
-- (files are large and go straight to storage); they are still private to the
-- teacher: private bucket, no storage policies, read only through short signed links.

create type public.video_status as enum ('uploading', 'uploaded', 'editing', 'ready', 'approved', 'failed');
create type public.video_style as enum ('clean', 'colorful', 'minimal');

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 120),
  file_path text not null,
  mime_type text not null check (mime_type in ('video/mp4', 'video/quicktime', 'video/webm')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 524288000),
  style public.video_style not null default 'clean',
  status public.video_status not null default 'uploading',
  created_at timestamptz not null default now()
);
create index videos_teacher_idx on public.videos (teacher_id, created_at desc);

alter table public.videos enable row level security;

create policy "teacher reads own videos" on public.videos
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher adds own videos" on public.videos
  for insert to authenticated with check (teacher_id = (select auth.uid()) and status = 'uploading');
create policy "teacher deletes own videos" on public.videos
  for delete to authenticated using (teacher_id = (select auth.uid()));
-- Status is moved by the server only; the teacher may change title and style.
revoke update on public.videos from authenticated;
grant update (title, style) on public.videos to authenticated;
create policy "teacher edits own videos" on public.videos
  for update to authenticated using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('teacher-videos', 'teacher-videos', false, 524288000, array['video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do nothing;
