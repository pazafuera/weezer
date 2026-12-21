-- ============================================================================
-- SONGLESS DAILY WINNERS + STREAK DATA — DO NOT RUN WITHOUT
-- MARK'S EXPLICIT APPROVAL.
--
-- Mark, Dec 21, 2026: keep a history of daily winners, show
-- each player a tally of the days they've won, and add a
-- daily streak counter.
--
-- Two read functions over the existing songless_daily table —
-- no new tables, no writes:
--
--   get_songless_daily_winners(p_today, p_limit)
--     For each completed day (day < p_today, so today's winner
--     is never crowned early), the named player(s) holding the
--     day's top score. The day's field is named players only —
--     the same posture as the boards: a guest's score can be
--     the day's best on the device, but the official winner is
--     the top CLAIMED score. Ties share the win: every player
--     at the top score is returned for that day.
--
--   get_songless_daily_mine(p_today)
--     For the signed-in caller: every day they have a daily
--     score (the client counts the current streak back from
--     today/yesterday), how many completed days they won
--     (their score equals the named field's top score that
--     day; ties count), and their average finishing rank
--     across completed days (1 + the named players ahead of
--     them that day; ties share the better rank).
--
-- Both are SECURITY DEFINER, matching the existing board
-- functions. Execute grants included per the Oct 30, 2026
-- rule.
-- ============================================================================

create or replace function public.get_songless_daily_winners(
  p_today date,
  p_limit integer default 30
)
returns table (
  day date,
  username text,
  score integer
)
language sql
security definer
set search_path = public
as $$
  with named as (
    select d.day, d.score, p.username
    from public.songless_daily d
    join public.profiles p on p.id = d.user_id
    where p.username is not null
  ),
  recent_days as (
    select distinct n.day
    from named n
    where n.day < p_today
    order by n.day desc
    limit p_limit
  ),
  day_max as (
    select n.day, max(n.score) as top_score
    from named n
    join recent_days r on r.day = n.day
    group by n.day
  )
  select n.day, n.username, n.score
  from named n
  join day_max m on m.day = n.day and n.score = m.top_score
  order by n.day desc, n.username asc;
$$;

grant execute on function public.get_songless_daily_winners(date, integer) to anon, authenticated;

-- The return shape grew a column after the first run of
-- this file (avg_rank), and Postgres will not change an
-- existing function's return type in place — drop first.
drop function if exists public.get_songless_daily_mine(date);

create or replace function public.get_songless_daily_mine(
  p_today date
)
returns table (
  played_days date[],
  wins integer,
  avg_rank numeric
)
language sql
security definer
set search_path = public
as $$
  select
    coalesce(
      (select array_agg(d.day order by d.day)
       from public.songless_daily d
       where d.user_id = auth.uid()),
      '{}'::date[]
    ),
    coalesce(
      (select count(*)::integer
       from public.songless_daily mine
       where mine.user_id = auth.uid()
         and mine.day < p_today
         and mine.score = (
           select max(x.score)
           from public.songless_daily x
           join public.profiles xp on xp.id = x.user_id
           where x.day = mine.day
             and xp.username is not null
         )),
      0
    ),
    (
      select round(avg(r.rnk)::numeric, 1)
      from (
        select 1 + (
          select count(*)
          from public.songless_daily x
          join public.profiles xp on xp.id = x.user_id
          where x.day = mine.day
            and xp.username is not null
            and x.score > mine.score
        ) as rnk
        from public.songless_daily mine
        where mine.user_id = auth.uid()
          and mine.day < p_today
      ) r
    );
$$;

grant execute on function public.get_songless_daily_mine(date) to authenticated;
