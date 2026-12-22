-- Stage 3ד: connected social accounts and scheduled posts.
create type public.social_platform as enum ('instagram', 'facebook', 'tiktok', 'youtube');
create type public.post_status as enum ('queued', 'publishing', 'published', 'failed', 'cancelled');

-- One connected account. Tokens are encrypted with the teacher's own key by the server and are
-- never readable from the browser: the teacher may read only the harmless columns.
create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  platform public.social_platform not null,
  external_id text not null check (char_length(external_id) <= 128),   -- page id, IG user id, channel id, TikTok open id
  display_name text not null default '' check (char_length(display_name) <= 120),
  access_token_enc text not null check (access_token_enc like 'v1:%'),
  refresh_token_enc text check (refresh_token_enc is null or refresh_token_enc like 'v1:%'),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'needs_reconnect')),
  created_at timestamptz not null default now(),
  unique (teacher_id, platform, external_id)
);
alter table public.social_accounts enable row level security;
create policy "teacher reads own social accounts" on public.social_accounts
  for select to authenticated using (teacher_id = (select auth.uid()));
create policy "teacher disconnects own social accounts" on public.social_accounts
  for delete to authenticated using (teacher_id = (select auth.uid()));
revoke all on public.social_accounts from authenticated;
grant select (id, teacher_id, platform, external_id, display_name, expires_at, status, created_at) on public.social_accounts to authenticated;
grant delete on public.social_accounts to authenticated;

create table public.video_posts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  video_id uuid not null references public.videos (id) on delete cascade,
  account_id uuid not null references public.social_accounts (id) on delete cascade,
  caption text not null default '' check (char_length(caption) <= 2200),
  scheduled_at timestamptz not null,
  status public.post_status not null default 'queued',
  external_post_id text,
  error_code text check (error_code is null or char_length(error_code) <= 60),
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index video_posts_due_idx on public.video_posts (scheduled_at) where status = 'queued';
alter table public.video_posts enable row level security;
create policy "teacher reads own posts" on public.video_posts
  for select to authenticated using (teacher_id = (select auth.uid()));
-- Scheduling goes through the server (it checks the video is approved and the account is the teacher's).
revoke all on public.video_posts from authenticated;
grant select on public.video_posts to authenticated;
