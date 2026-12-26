-- Run in the Supabase SQL editor once. Only the Railway service role accesses this table.
create table if not exists public.tjmj_rounds (
  id uuid primary key,
  created_at timestamptz not null default now(),
  owners text[] not null check (cardinality(owners) = 4),
  summary jsonb not null,
  payload text not null
);
alter table public.tjmj_rounds enable row level security;
revoke all on public.tjmj_rounds from public, anon, authenticated;
grant select, insert on public.tjmj_rounds to service_role;
create index if not exists tjmj_participants on public.tjmj_rounds using gin (owners);
create index if not exists tjmj_recent on public.tjmj_rounds (created_at desc);

-- Bound retention without a scheduled worker. Cleanup runs on each successful insert.
create or replace function public.tjmj_prune() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.tjmj_rounds where created_at < now() - interval '90 days'
    or id in (select id from public.tjmj_rounds order by created_at desc offset 10000);
  return null;
end;
$$;
revoke all on function public.tjmj_prune() from public, anon, authenticated;
drop trigger if exists tjmj_retention on public.tjmj_rounds;
create trigger tjmj_retention after insert on public.tjmj_rounds
for each statement execute function public.tjmj_prune();
