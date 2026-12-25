-- Book of Mormillion: global campaign leaderboard.
-- Ranks every player with submitted chapter scores by total points.
-- Returns the top p_limit plus the caller's own row when it falls outside.
create or replace function public.mormillion_global_board(p_device uuid, p_limit integer default 50)
returns table(rk bigint, name text, chapters bigint, total bigint, best integer, is_you boolean)
language sql
security definer
set search_path = public
as $$
  with agg as (
    select s.device_id,
           count(*)::bigint as chapters,
           sum(s.best)::bigint as total,
           max(s.best) as best
    from public.mormillion_chapter_scores s
    group by s.device_id
  ),
  ranked as (
    select a.device_id, a.chapters, a.total, a.best,
           row_number() over (order by a.total desc, a.chapters desc, a.best desc) as rk,
           (a.device_id = p_device) as is_you
    from agg a
  )
  select r.rk,
         coalesce(p.name, 'Someone') as name,
         r.chapters,
         r.total,
         r.best,
         r.is_you
  from ranked r
  left join public.mormillion_players p on p.device_id = r.device_id
  where r.rk <= least(greatest(p_limit, 1), 200) or r.is_you
  order by r.rk;
$$;

grant execute on function public.mormillion_global_board(uuid, integer) to anon, authenticated, service_role;
