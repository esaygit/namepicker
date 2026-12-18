create table if not exists public.gift_name_pool (
  id bigint generated always as identity primary key,
  name text not null check (name <> '' and name = btrim(name)),
  drawn_at timestamptz
);

create unique index if not exists gift_name_pool_name_normalized_key
  on public.gift_name_pool (lower(btrim(name)));

create table if not exists public.gift_draw_mutex (
  id integer primary key check (id = 1)
);

insert into public.gift_draw_mutex (id)
values (1)
on conflict (id) do nothing;

create table if not exists public.gift_draw_requests (
  request_id uuid primary key default pg_catalog.gen_random_uuid(),
  name_id bigint not null unique references public.gift_name_pool (id),
  drawer_id bigint references public.gift_name_pool (id),
  drawn_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.gift_draw_requests
  add column if not exists drawer_id bigint references public.gift_name_pool (id);

alter table public.gift_draw_requests
  add column if not exists drawn_at timestamptz;

alter table public.gift_draw_requests
  alter column request_id set default pg_catalog.gen_random_uuid();

create unique index if not exists gift_draw_requests_drawer_key
  on public.gift_draw_requests (drawer_id)
  where drawer_id is not null;

alter table public.gift_name_pool enable row level security;
alter table public.gift_draw_mutex enable row level security;
alter table public.gift_draw_requests enable row level security;

revoke all on table public.gift_name_pool from public, anon, authenticated;
revoke all on table public.gift_draw_mutex from public, anon, authenticated;
revoke all on table public.gift_draw_requests from public, anon, authenticated;

create or replace function public.get_draw_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  total_count bigint;
  drawn_count bigint;
begin
  select pg_catalog.count(*)
  into total_count
  from public.gift_name_pool;

  select pg_catalog.count(*)
  into drawn_count
  from public.gift_draw_requests
  where drawer_id is not null and drawn_at is not null;

  return pg_catalog.jsonb_build_object(
    'total', total_count,
    'remaining', total_count - drawn_count
  );
end;
$$;

drop function if exists public.draw_random_name(uuid);

create or replace function public.draw_random_name(p_drawer_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_drawer_id bigint;
  v_recipient_id bigint;
  v_recipient_name text;
  v_previous_drawn_at timestamptz;
  v_total_count bigint;
  v_assignment_count bigint;
  v_drawn_count bigint;
  v_giver_ids bigint[];
  v_recipient_ids bigint[];
begin
  perform 1
  from public.gift_draw_mutex
  where id = 1
  for update;

  if p_drawer_name is null or pg_catalog.btrim(p_drawer_name) = '' then
    return pg_catalog.jsonb_build_object('error', 'name_required');
  end if;

  select id
  into v_drawer_id
  from public.gift_name_pool
  where pg_catalog.lower(pg_catalog.btrim(name)) =
    pg_catalog.lower(pg_catalog.btrim(p_drawer_name));

  if not found then
    return pg_catalog.jsonb_build_object('error', 'name_not_found');
  end if;

  select pg_catalog.count(*)
  into v_total_count
  from public.gift_name_pool;

  if v_total_count < 2 then
    return pg_catalog.jsonb_build_object(
      'error', 'not_enough_names',
      'total', v_total_count
    );
  end if;

  select pg_catalog.count(*)
  into v_assignment_count
  from public.gift_draw_requests;

  if v_assignment_count = 0 then
    select pg_catalog.array_agg(id order by id)
    into v_giver_ids
    from public.gift_name_pool;

    loop
      select pg_catalog.array_agg(id order by pg_catalog.random())
      into v_recipient_ids
      from public.gift_name_pool;

      exit when not exists (
        select 1
        from pg_catalog.unnest(v_giver_ids) with ordinality as giver(id, idx)
        join pg_catalog.unnest(v_recipient_ids) with ordinality as recipient(id, idx)
          using (idx)
        where giver.id = recipient.id
      );
    end loop;

    insert into public.gift_draw_requests (name_id, drawer_id)
    select recipient.id, giver.id
    from pg_catalog.unnest(v_giver_ids) with ordinality as giver(id, idx)
    join pg_catalog.unnest(v_recipient_ids) with ordinality as recipient(id, idx)
      using (idx);
  elsif v_assignment_count <> v_total_count
    or exists (
      select 1
      from public.gift_draw_requests
      where drawer_id is null
    )
    or exists (
      select 1
      from public.gift_draw_requests
      where drawer_id = name_id
    )
  then
    return pg_catalog.jsonb_build_object('error', 'draw_setup');
  end if;

  select name_id, drawn_at
  into v_recipient_id, v_previous_drawn_at
  from public.gift_draw_requests
  where drawer_id = v_drawer_id;

  if not found then
    return pg_catalog.jsonb_build_object('error', 'draw_setup');
  end if;

  select name
  into v_recipient_name
  from public.gift_name_pool
  where id = v_recipient_id;

  update public.gift_draw_requests
  set drawn_at = coalesce(drawn_at, pg_catalog.now())
  where drawer_id = v_drawer_id;

  select pg_catalog.count(*)
  into v_drawn_count
  from public.gift_draw_requests
  where drawer_id is not null and drawn_at is not null;

  return pg_catalog.jsonb_build_object(
    'name', v_recipient_name,
    'total', v_total_count,
    'remaining', v_total_count - v_drawn_count,
    'already_drawn', v_previous_drawn_at is not null
  );
end;
$$;

revoke all on function public.get_draw_status() from public;
revoke all on function public.draw_random_name(text) from public;
grant execute on function public.get_draw_status() to anon, authenticated;
grant execute on function public.draw_random_name(text) to anon, authenticated;

-- After running this schema, add the final participant names in the Supabase SQL Editor:
-- insert into public.gift_name_pool (name)
-- values ('First participant'), ('Second participant'), ('Third participant');
