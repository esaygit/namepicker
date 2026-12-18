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
  request_id uuid primary key,
  name_id bigint not null unique references public.gift_name_pool (id),
  created_at timestamptz not null default now()
);

alter table public.gift_name_pool enable row level security;
alter table public.gift_draw_mutex enable row level security;
alter table public.gift_draw_requests enable row level security;

revoke all on table public.gift_name_pool from public, anon, authenticated;
revoke all on table public.gift_draw_mutex from public, anon, authenticated;
revoke all on table public.gift_draw_requests from public, anon, authenticated;

create or replace function public.get_draw_status()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'total', pg_catalog.count(*),
    'remaining', pg_catalog.count(*) filter (where drawn_at is null)
  )
  from public.gift_name_pool;
$$;

create or replace function public.draw_random_name(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_id bigint;
  selected_name text;
  total_count bigint;
  remaining_count bigint;
begin
  if p_request_id is null then
    raise exception 'A request ID is required';
  end if;

  perform 1
  from public.gift_draw_mutex
  where id = 1
  for update;

  select pool.name
  into selected_name
  from public.gift_draw_requests as requests
  join public.gift_name_pool as pool on pool.id = requests.name_id
  where requests.request_id = p_request_id;

  if found then
    select
      pg_catalog.count(*),
      pg_catalog.count(*) filter (where drawn_at is null)
    into total_count, remaining_count
    from public.gift_name_pool;

    return pg_catalog.jsonb_build_object(
      'name', selected_name,
      'total', total_count,
      'remaining', remaining_count
    );
  end if;

  select id, name
  into selected_id, selected_name
  from public.gift_name_pool
  where drawn_at is null
  order by pg_catalog.random()
  limit 1
  for update;

  if not found then
    select pg_catalog.count(*)
    into total_count
    from public.gift_name_pool;

    return pg_catalog.jsonb_build_object(
      'name', null,
      'total', total_count,
      'remaining', 0
    );
  end if;

  update public.gift_name_pool
  set drawn_at = pg_catalog.now()
  where id = selected_id;

  insert into public.gift_draw_requests (request_id, name_id)
  values (p_request_id, selected_id);

  select
    pg_catalog.count(*),
    pg_catalog.count(*) filter (where drawn_at is null)
  into total_count, remaining_count
  from public.gift_name_pool;

  return pg_catalog.jsonb_build_object(
    'name', selected_name,
    'total', total_count,
    'remaining', remaining_count
  );
end;
$$;

revoke all on function public.get_draw_status() from public;
revoke all on function public.draw_random_name(uuid) from public;
grant execute on function public.get_draw_status() to anon, authenticated;
grant execute on function public.draw_random_name(uuid) to anon, authenticated;

-- After running this schema, add the final participant names in the Supabase SQL Editor:
-- insert into public.gift_name_pool (name)
-- values ('First participant'), ('Second participant'), ('Third participant');
