-- Groups + campaign board for Book of Mormillion
-- (rankingweezer.com/mormillion).
--
-- Same pattern as the other boards: no accounts — a device
-- id plus a chosen display name; access only through the
-- SECURITY DEFINER RPCs below; the tables grant nothing to
-- anon/authenticated. Groups are invite-only (6-letter code);
-- standings are visible only to members.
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

create or replace function public.clean_group_name(p_name text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      left(regexp_replace(trim(coalesce(p_name, '')), '[\x00-\x1F\x7F]', '', 'g'), 40),
      ''
    ),
    'My Group'
  )
$$;

-- ---------- tables ----------
create table if not exists public.mormillion_players (
  device_id uuid primary key,
  name text not null,
  updated_at timestamptz not null default now()
);
alter table public.mormillion_players enable row level security;

create table if not exists public.mormillion_groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  creator uuid not null,
  created_at timestamptz not null default now()
);
alter table public.mormillion_groups enable row level security;

create table if not exists public.mormillion_members (
  group_id uuid not null references public.mormillion_groups(id) on delete cascade,
  device_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (group_id, device_id)
);
alter table public.mormillion_members enable row level security;

create table if not exists public.mormillion_chapter_scores (
  device_id uuid not null,
  chapter int not null,
  best int not null,
  updated_at timestamptz not null default now(),
  primary key (device_id, chapter)
);
alter table public.mormillion_chapter_scores enable row level security;

grant select, insert, update, delete on
  public.mormillion_players, public.mormillion_groups,
  public.mormillion_members, public.mormillion_chapter_scores
to service_role;

-- ---------- internal helper ----------
create or replace function public.mormillion_upsert_player(p_device uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into mormillion_players (device_id, name)
  values (p_device, clean_board_name(p_name))
  on conflict (device_id) do update
    set name = excluded.name, updated_at = now();
end
$$;
revoke execute on function public.mormillion_upsert_player(uuid, text) from public;

-- ---------- RPCs ----------
create or replace function public.mormillion_set_name(p_device uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform mormillion_upsert_player(p_device, p_name);
end
$$;

create or replace function public.mormillion_submit_chapter(p_device uuid, p_name text, p_chapter int, p_score int)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_chapter < 1 or p_chapter > 45 then return; end if;
  perform mormillion_upsert_player(p_device, p_name);
  insert into mormillion_chapter_scores (device_id, chapter, best)
  values (p_device, p_chapter, greatest(0, least(p_score, 700)))
  on conflict (device_id, chapter) do update
    set best = greatest(mormillion_chapter_scores.best, excluded.best),
        updated_at = now();
end
$$;

create or replace function public.mormillion_create_group(p_device uuid, p_name text, p_group_name text)
returns table (group_id uuid, group_name text, code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_id uuid;
  v_alpha text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i int;
begin
  perform mormillion_upsert_player(p_device, p_name);
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from mormillion_groups g where g.code = v_code);
  end loop;
  insert into mormillion_groups (code, name, creator)
  values (v_code, clean_group_name(p_group_name), p_device)
  returning id into v_id;
  insert into mormillion_members (group_id, device_id)
  values (v_id, p_device)
  on conflict do nothing;
  return query select v_id, clean_group_name(p_group_name), v_code;
end
$$;

create or replace function public.mormillion_join_group(p_device uuid, p_name text, p_code text)
returns table (group_id uuid, group_name text, members int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text;
begin
  select g.id, g.name into v_id, v_name
  from mormillion_groups g
  where g.code = upper(trim(coalesce(p_code, '')));
  if v_id is null then return; end if;
  perform mormillion_upsert_player(p_device, p_name);
  insert into mormillion_members (group_id, device_id)
  values (v_id, p_device)
  on conflict do nothing;
  return query
    select v_id, v_name,
      (select count(*)::int from mormillion_members m where m.group_id = v_id);
end
$$;

create or replace function public.mormillion_my_groups(p_device uuid)
returns table (group_id uuid, group_name text, code text, members int, my_total int, my_chapters int)
language sql
security definer
set search_path = public
as $$
  select g.id, g.name, g.code,
    (select count(*)::int from mormillion_members m2 where m2.group_id = g.id),
    coalesce((select sum(s.best)::int from mormillion_chapter_scores s where s.device_id = p_device), 0),
    coalesce((select count(*)::int from mormillion_chapter_scores s where s.device_id = p_device), 0)
  from mormillion_groups g
  join mormillion_members m on m.group_id = g.id and m.device_id = p_device
  order by g.created_at
$$;

create or replace function public.mormillion_group_board(p_device uuid, p_group_id uuid)
returns table (name text, chapters int, total int, best int, is_you boolean)
language sql
security definer
set search_path = public
as $$
  select p.name,
    count(s.chapter)::int,
    coalesce(sum(s.best), 0)::int,
    coalesce(max(s.best), 0),
    (m.device_id = p_device)
  from mormillion_members m
  join mormillion_players p on p.device_id = m.device_id
  left join mormillion_chapter_scores s on s.device_id = m.device_id
  where m.group_id = p_group_id
    and exists (
      select 1 from mormillion_members me
      where me.group_id = p_group_id and me.device_id = p_device
    )
  group by p.name, m.device_id
  order by total desc, chapters desc, p.name
$$;

create or replace function public.mormillion_leave_group(p_device uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from mormillion_members
  where group_id = p_group_id and device_id = p_device;
end
$$;

-- ---------- execute grants (RPC-only access) ----------
grant execute on function public.mormillion_set_name(uuid, text) to anon, authenticated;
grant execute on function public.mormillion_submit_chapter(uuid, text, int, int) to anon, authenticated;
grant execute on function public.mormillion_create_group(uuid, text, text) to anon, authenticated;
grant execute on function public.mormillion_join_group(uuid, text, text) to anon, authenticated;
grant execute on function public.mormillion_my_groups(uuid) to anon, authenticated;
grant execute on function public.mormillion_group_board(uuid, uuid) to anon, authenticated;
grant execute on function public.mormillion_leave_group(uuid, uuid) to anon, authenticated;
