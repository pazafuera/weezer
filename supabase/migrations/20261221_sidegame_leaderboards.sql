-- Leaderboards for the two static side games at
-- rankingweezer.com/jew (Jimmy Eat World) and
-- rankingweezer.com/andrew (Andrew McMahon).
--
-- The side games have no accounts: a player is a device id
-- (uuid generated on-device) plus a display name they pick.
-- All access goes through the SECURITY DEFINER RPCs below —
-- the tables themselves grant nothing to anon/authenticated,
-- per the post-Oct-30-2026 rule that new tables need explicit
-- grants (here: deliberately none; RPC execute only).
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

-- ---------- Jimmy Eat World ----------
create table if not exists public.jimmy_scores (
  device_id uuid primary key,
  name text not null,
  best_score int not null,
  low_score int not null,
  total_score bigint not null,
  runs int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.jimmy_scores enable row level security;

create table if not exists public.jimmy_daily (
  device_id uuid not null,
  day date not null,
  name text not null,
  score int not null,
  primary key (device_id, day)
);
alter table public.jimmy_daily enable row level security;

create or replace function public.submit_jimmy_score(p_device uuid, p_name text, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into jimmy_scores (device_id, name, best_score, low_score, total_score, runs, updated_at)
  values (p_device, clean_board_name(p_name), p_score, p_score, p_score, 1, now())
  on conflict (device_id) do update set
    name = excluded.name,
    best_score = greatest(jimmy_scores.best_score, excluded.best_score),
    low_score = least(jimmy_scores.low_score, excluded.low_score),
    total_score = jimmy_scores.total_score + excluded.total_score,
    runs = jimmy_scores.runs + 1,
    updated_at = now();
end
$$;

create or replace function public.get_jimmy_board(p_device uuid)
returns table (name text, best_score int, low_score int, avg_score bigint, runs int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select s.name, s.best_score, s.low_score,
         round(s.total_score::numeric / nullif(s.runs, 0))::bigint as avg_score,
         s.runs,
         (s.device_id = p_device) as is_you
  from jimmy_scores s
  where s.runs > 0
  order by s.best_score desc
  limit 100
$$;

create or replace function public.submit_jimmy_daily(p_device uuid, p_name text, p_day date, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into jimmy_daily (device_id, day, name, score)
  values (p_device, p_day, clean_board_name(p_name), p_score)
  on conflict (device_id, day) do nothing;
end
$$;

create or replace function public.get_jimmy_daily_board(p_day date, p_device uuid)
returns table (name text, score int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select d.name, d.score, (d.device_id = p_device) as is_you
  from jimmy_daily d
  where d.day = p_day
  order by d.score desc
  limit 100
$$;

-- ---------- Andrew McMahon ----------
create table if not exists public.mcmahon_scores (
  device_id uuid primary key,
  name text not null,
  best_score int not null,
  low_score int not null,
  total_score bigint not null,
  runs int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.mcmahon_scores enable row level security;

create table if not exists public.mcmahon_daily (
  device_id uuid not null,
  day date not null,
  name text not null,
  score int not null,
  primary key (device_id, day)
);
alter table public.mcmahon_daily enable row level security;

create or replace function public.submit_mcmahon_score(p_device uuid, p_name text, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into mcmahon_scores (device_id, name, best_score, low_score, total_score, runs, updated_at)
  values (p_device, clean_board_name(p_name), p_score, p_score, p_score, 1, now())
  on conflict (device_id) do update set
    name = excluded.name,
    best_score = greatest(mcmahon_scores.best_score, excluded.best_score),
    low_score = least(mcmahon_scores.low_score, excluded.low_score),
    total_score = mcmahon_scores.total_score + excluded.total_score,
    runs = mcmahon_scores.runs + 1,
    updated_at = now();
end
$$;

create or replace function public.get_mcmahon_board(p_device uuid)
returns table (name text, best_score int, low_score int, avg_score bigint, runs int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select s.name, s.best_score, s.low_score,
         round(s.total_score::numeric / nullif(s.runs, 0))::bigint as avg_score,
         s.runs,
         (s.device_id = p_device) as is_you
  from mcmahon_scores s
  where s.runs > 0
  order by s.best_score desc
  limit 100
$$;

create or replace function public.submit_mcmahon_daily(p_device uuid, p_name text, p_day date, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into mcmahon_daily (device_id, day, name, score)
  values (p_device, p_day, clean_board_name(p_name), p_score)
  on conflict (device_id, day) do nothing;
end
$$;

create or replace function public.get_mcmahon_daily_board(p_day date, p_device uuid)
returns table (name text, score int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select d.name, d.score, (d.device_id = p_device) as is_you
  from mcmahon_daily d
  where d.day = p_day
  order by d.score desc
  limit 100
$$;

-- ---------- execute grants (RPC-only access) ----------
grant execute on function public.submit_jimmy_score(uuid, text, int) to anon, authenticated;
grant execute on function public.get_jimmy_board(uuid) to anon, authenticated;
grant execute on function public.submit_jimmy_daily(uuid, text, date, int) to anon, authenticated;
grant execute on function public.get_jimmy_daily_board(date, uuid) to anon, authenticated;
grant execute on function public.submit_mcmahon_score(uuid, text, int) to anon, authenticated;
grant execute on function public.get_mcmahon_board(uuid) to anon, authenticated;
grant execute on function public.submit_mcmahon_daily(uuid, text, date, int) to anon, authenticated;
grant execute on function public.get_mcmahon_daily_board(date, uuid) to anon, authenticated;
