-- Stage 3ג: illustrations (road signs, situation animations) added over the video. On by default.
alter table public.videos add column visuals boolean not null default true;
grant update (visuals) on public.videos to authenticated;
