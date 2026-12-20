-- ============================================================================
-- SONGLESS LEADERBOARD — DO NOT RUN WITHOUT MARK'S EXPLICIT APPROVAL.
--
-- Name That Intro (the Weezer Songless) keeps its standings in
-- this table: one row per player, their best and worst finished
-- run scores (out of 50,000), a running total (the board's
-- average is total / runs), and how many runs they have
-- finished. Runs are random, so the board shows all three —
-- high, low, and average (Mark, Dec 20, 2026).
--
-- WHY ITS OWN TABLE: the Shack board's standings live in
-- public.fanhood's `games` jsonb map, and get_fanhood_leaderboard()
-- SUMS every key in that map into a player's total. A songless
-- run is worth up to 50,000 points against trivia's ~16,000
-- ceiling, so parking songless scores in that map would swamp
-- the trivia board. Songless mirrors the fanhood conventions
-- instead — same owner-only row, same SECURITY DEFINER board
-- read, same claim plumbing (ShellClaimCard / shell accounts):
-- a guest's runs are keyed to their anonymous user id and only
-- surface on the board once the account carries a username,
-- because the board function joins profiles and filters
-- username is not null — exactly how the Shack board behaves.
--
-- The client (app/lib/songlessScores.ts) degrades silently
-- until this migration is applied — every read and write
-- resolves quietly and the game plays exactly as the
-- local-only version. Shipping the client first is safe.
--
-- RLS mirrors the fanhood migration (20261027_fanhood.sql):
-- a user can read, insert and update only their own row;
-- nobody can read anyone else's scores through the table.
-- The board is served exclusively by the function below.
--
-- Explicit Data API grants are included below: from Oct 30,
-- 2026, NEW tables in the public schema no longer receive
-- automatic Data API grants, and without them PostgREST
-- returns "permission denied" (recorded in AGENTS.md for both
-- Supabase projects). No anon grant on the table — anonymous
-- visitors reach the standings only through the function.
-- ============================================================================

create table public.songless_scores (
  user_id uuid primary key,
  best_score integer not null default 0,
  low_score integer,
  total_score integer not null default 0,
  runs integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.songless_scores enable row level security;

create policy "Songless scores: read own row"
  on public.songless_scores for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Songless scores: insert own row"
  on public.songless_scores for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Songless scores: update own row"
  on public.songless_scores for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on table public.songless_scores to authenticated;
grant select, insert, update, delete on table public.songless_scores to service_role;

-- The board: public standings only (username + high / low /
-- average), never user ids. Mirrors get_fanhood_leaderboard()'s
-- posture — a SECURITY DEFINER read the whole site, signed out
-- included, can call, returning only players who have claimed
-- a name and finished at least one run.
create or replace function public.get_songless_leaderboard()
returns table (
  username text,
  best_score integer,
  low_score integer,
  avg_score integer,
  runs integer
)
language sql
security definer
set search_path = public
as $$
  select
    p.username,
    s.best_score,
    s.low_score,
    round(s.total_score::numeric / s.runs)::integer as avg_score,
    s.runs
  from public.songless_scores s
  join public.profiles p on p.id = s.user_id
  where p.username is not null
    and s.runs > 0
  order by s.best_score desc
  limit 100;
$$;

grant execute on function public.get_songless_leaderboard() to anon, authenticated;
