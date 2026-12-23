-- The teacher is shown every support session. This marks the moment they saw it.
-- Only the server sets it (the teacher's own update grant still covers revoked_at alone),
-- and once set it can never be changed or cleared, by anyone.
alter table public.support_grants add column teacher_seen_at timestamptz;

create or replace function public.support_grants_seen_is_final()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.teacher_seen_at is not null and new.teacher_seen_at is distinct from old.teacher_seen_at then
    raise exception 'teacher_seen_at is final' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger support_grants_seen_final before update on public.support_grants
  for each row execute function public.support_grants_seen_is_final();
