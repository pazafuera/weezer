-- Leaderboard for the Taylor Swift side game at
-- rankingweezer.com/taylor.
--
-- Same pattern as the Jimmy/Andrew boards (20261221): no
-- accounts — a device id plus a chosen display name; access
-- only through the SECURITY DEFINER RPCs below; the tables
-- grant nothing to anon/authenticated.
--
-- Run once in the Supabase SQL Editor (project
-- qjzusagaxuwpleybxqzg). Safe to re-run.

-- ---------- name cleanup ----------
create or replace function public.clean_board_name(p_name text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      left(regexp_replace(trim(coalesce(p_name, '')), '[^A-Za-z0-9 _.\-]', '', 'g'), 24),
      ''
    ),
    'Player'
  )
$$;

-- ---------- Taylor Swift ----------
create table if not exists public.taylor_scores (
  device_id uuid primary key,
  name text not null,
  best_score int not null,
  low_score int not null,
  total_score bigint not null,
  runs int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.taylor_scores enable row level security;

create table if not exists public.taylor_daily (
  device_id uuid not null,
  day date not null,
  name text not null,
  score int not null,
  primary key (device_id, day)
);
alter table public.taylor_daily enable row level security;

create or replace function public.submit_taylor_score(p_device uuid, p_name text, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into taylor_scores (device_id, name, best_score, low_score, total_score, runs, updated_at)
  values (p_device, clean_board_name(p_name), p_score, p_score, p_score, 1, now())
  on conflict (device_id) do update set
    name = excluded.name,
    best_score = greatest(taylor_scores.best_score, excluded.best_score),
    low_score = least(taylor_scores.low_score, excluded.low_score),
    total_score = taylor_scores.total_score + excluded.total_score,
    runs = taylor_scores.runs + 1,
    updated_at = now();
end
$$;

create or replace function public.get_taylor_board(p_device uuid)
returns table (name text, best_score int, low_score int, avg_score bigint, runs int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select s.name, s.best_score, s.low_score,
         round(s.total_score::numeric / nullif(s.runs, 0))::bigint as avg_score,
         s.runs,
         (s.device_id = p_device) as is_you
  from taylor_scores s
  where s.runs > 0
  order by s.best_score desc
  limit 100
$$;

create or replace function public.submit_taylor_daily(p_device uuid, p_name text, p_day date, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into taylor_daily (device_id, day, name, score)
  values (p_device, p_day, clean_board_name(p_name), p_score)
  on conflict (device_id, day) do nothing;
end
$$;

create or replace function public.get_taylor_daily_board(p_day date, p_device uuid)
returns table (name text, score int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select d.name, d.score, (d.device_id = p_device) as is_you
  from taylor_daily d
  where d.day = p_day
  order by d.score desc
  limit 100
$$;

-- ---------- execute grants (RPC-only access) ----------
grant execute on function public.submit_taylor_score(uuid, text, int) to anon, authenticated;
grant execute on function public.get_taylor_board(uuid) to anon, authenticated;
grant execute on function public.submit_taylor_daily(uuid, text, date, int) to anon, authenticated;
grant execute on function public.get_taylor_daily_board(date, uuid) to anon, authenticated;
