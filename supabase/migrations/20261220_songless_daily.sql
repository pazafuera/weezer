-- ============================================================================
-- SONGLESS DAILY CHALLENGE — DO NOT RUN WITHOUT MARK'S EXPLICIT APPROVAL.
--
-- My Name Is… gets a daily mode (Mark, Dec 20, 2026): the
-- same five songs for every player on a given day (the deal
-- is seeded by the date, client-side — nothing to configure),
-- one scored attempt per player per day, and a per-day board
-- next to the all-time one. Free play stays unlimited and
-- keeps feeding the all-time table (songless_scores); a daily
-- run ALSO lands here, one row per (player, day).
--
-- One scored attempt is enforced by the primary key: a second
-- insert for the same day conflicts and the client ignores
-- it. There is deliberately no update policy — a daily score,
-- once posted, stands.
--
-- RLS mirrors the songless_scores migration: owner reads and
-- inserts only their own rows; the day's standings are served
-- exclusively by the SECURITY DEFINER function below (named
-- players only, like the other boards).
--
-- Explicit Data API grants included per the Oct 30, 2026 rule
-- (new public tables get none automatically). No anon grant
-- on the table — the board function is the only public read.
-- ============================================================================

create table public.songless_daily (
  user_id uuid not null,
  day date not null,
  score integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.songless_daily enable row level security;

create policy "Songless daily: read own rows"
  on public.songless_daily for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Songless daily: insert own row"
  on public.songless_daily for insert
  to authenticated
  with check (auth.uid() = user_id);

grant select, insert on table public.songless_daily to authenticated;
grant select, insert, update, delete on table public.songless_daily to service_role;

-- One day's standings: username + score, best first. Only
-- players who have claimed a name appear — the same posture
-- as get_songless_leaderboard().
create or replace function public.get_songless_daily_board(p_day date)
returns table (
  username text,
  score integer
)
language sql
security definer
set search_path = public
as $$
  select
    p.username,
    d.score
  from public.songless_daily d
  join public.profiles p on p.id = d.user_id
  where d.day = p_day
    and p.username is not null
  order by d.score desc
  limit 100;
$$;

grant execute on function public.get_songless_daily_board(date) to anon, authenticated;
