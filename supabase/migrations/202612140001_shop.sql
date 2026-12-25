-- Matba3ty shop schema.
--
-- Idempotent and reconciling (launch audit 2026-12-25): Supabase Preview
-- failed with `relation "shop_state" already exists` because a preview
-- database can already carry this schema while its migration history does
-- not record this migration. Every statement below is therefore safe to
-- run on a clean database AND on one where the objects already exist:
-- missing objects/columns are created, existing rows are never dropped,
-- truncated or overwritten, and an existing object with an incompatible
-- shape raises a clear error instead of being silently altered.

begin;

create table if not exists public.shop_state (
  id smallint primary key check (id = 1),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.request_limits (
  bucket_key text primary key,
  hits integer not null check (hits > 0),
  expires_at timestamptz not null
);

-- Reconcile columns if a pre-existing table is missing any of them.
alter table public.shop_state
  add column if not exists id smallint,
  add column if not exists value jsonb,
  add column if not exists revision bigint not null default 1,
  add column if not exists updated_at timestamptz not null default now();

alter table public.request_limits
  add column if not exists bucket_key text,
  add column if not exists hits integer not null default 1,
  add column if not exists expires_at timestamptz not null default now();

-- Fail loudly on an incompatible pre-existing shape rather than guessing.
do $$
declare
  bad text;
begin
  select string_agg(table_name || '.' || column_name || ' is ' || data_type, ', ')
    into bad
    from information_schema.columns
   where table_schema = 'public'
     and (
       (table_name = 'shop_state' and (
         (column_name = 'id' and data_type <> 'smallint') or
         (column_name = 'value' and data_type <> 'jsonb') or
         (column_name = 'revision' and data_type <> 'bigint') or
         (column_name = 'updated_at' and data_type <> 'timestamp with time zone'))) or
       (table_name = 'request_limits' and (
         (column_name = 'bucket_key' and data_type <> 'text') or
         (column_name = 'hits' and data_type <> 'integer') or
         (column_name = 'expires_at' and data_type <> 'timestamp with time zone')))
     );
  if bad is not null then
    raise exception 'Matba3ty migration: existing schema is incompatible (%); fix it manually, nothing was changed', bad;
  end if;
end
$$;

-- Primary keys / checks, added only when absent.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.shop_state'::regclass and contype = 'p'
  ) then
    alter table public.shop_state add primary key (id);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.shop_state'::regclass and conname = 'shop_state_id_check'
  ) then
    alter table public.shop_state add constraint shop_state_id_check check (id = 1);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.shop_state'::regclass and conname = 'shop_state_value_check'
  ) then
    alter table public.shop_state
      add constraint shop_state_value_check check (jsonb_typeof(value) = 'object');
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.shop_state'::regclass and conname = 'shop_state_revision_check'
  ) then
    alter table public.shop_state
      add constraint shop_state_revision_check check (revision > 0);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.request_limits'::regclass and contype = 'p'
  ) then
    alter table public.request_limits add primary key (bucket_key);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.request_limits'::regclass and conname = 'request_limits_hits_check'
  ) then
    alter table public.request_limits
      add constraint request_limits_hits_check check (hits > 0);
  end if;
end
$$;

create index if not exists request_limits_expiry on public.request_limits(expires_at);

alter table public.shop_state enable row level security;
alter table public.request_limits enable row level security;
revoke all on public.shop_state, public.request_limits from public, anon, authenticated;
grant select, insert, update on public.shop_state to service_role;
grant select, insert, update, delete on public.request_limits to service_role;

create or replace function public.save_shop_state(expected_revision bigint, next_value jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.shop_state
     set value = next_value, revision = revision + 1, updated_at = now()
   where id = 1 and revision = expected_revision;
  return found;
end;
$$;

create or replace function public.take_rate_limit(bucket_key text, max_requests integer, window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_count integer;
begin
  if max_requests < 1 or max_requests > 10000 or window_seconds < 1 or window_seconds > 86400 or length(bucket_key) > 200 then
    return false;
  end if;
  insert into public.request_limits as existing (bucket_key, hits, expires_at)
  values (take_rate_limit.bucket_key, 1, now() + make_interval(secs => window_seconds))
  on conflict on constraint request_limits_pkey do update
    set hits = case when existing.expires_at <= now() then 1 else least(existing.hits + 1, max_requests + 1) end,
        expires_at = case when existing.expires_at <= now() then now() + make_interval(secs => window_seconds) else existing.expires_at end
  returning hits into request_count;
  return request_count <= max_requests;
end;
$$;

revoke all on function public.save_shop_state(bigint, jsonb) from public, anon, authenticated;
revoke all on function public.take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.save_shop_state(bigint, jsonb) to service_role;
grant execute on function public.take_rate_limit(text, integer, integer) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-designs', 'private-designs', false, 20971520, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/octet-stream'];

commit;
