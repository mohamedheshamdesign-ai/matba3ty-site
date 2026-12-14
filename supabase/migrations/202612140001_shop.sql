begin;

create table public.shop_state (
  id smallint primary key check (id = 1),
  value jsonb not null check (jsonb_typeof(value) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

create table public.request_limits (
  bucket_key text primary key,
  hits integer not null check (hits > 0),
  expires_at timestamptz not null
);
create index request_limits_expiry on public.request_limits(expires_at);

alter table public.shop_state enable row level security;
alter table public.request_limits enable row level security;
revoke all on public.shop_state, public.request_limits from public, anon, authenticated;
grant select, insert, update on public.shop_state to service_role;
grant select, insert, update, delete on public.request_limits to service_role;

create function public.save_shop_state(expected_revision bigint, next_value jsonb)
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

create function public.take_rate_limit(bucket_key text, max_requests integer, window_seconds integer)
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
