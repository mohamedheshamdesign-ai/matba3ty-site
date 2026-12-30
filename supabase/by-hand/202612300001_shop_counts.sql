-- Run by the owner in the SQL editor of the live project. It is kept out of
-- supabase/migrations so no connected service can run it on its own.
--
-- How many visits and product pages a day had, as plain totals. No address,
-- device, cookie or person is written. Additive only, and running it twice
-- changes nothing.
--
-- Rollback (nothing else reads this table):
--   drop function if exists public.count_shop_moment(text, text);
--   drop table if exists public.shop_counts;
begin;

create table if not exists public.shop_counts (
  day date not null,
  kind text not null check (kind in ('visit','product')),
  product text not null default '' check (length(product) <= 100),
  hits integer not null default 0 check (hits >= 0),
  primary key (day, kind, product)
);

create or replace function public.count_shop_moment(moment_kind text, moment_product text default '')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  today date := (now() at time zone 'Africa/Cairo')::date;
begin
  if moment_kind not in ('visit','product') or length(coalesce(moment_product, '')) > 100 then return; end if;
  update public.shop_counts set hits = least(hits + 1, 1000000000)
    where day = today and kind = moment_kind and product = coalesce(moment_product, '');
  if found then return; end if;
  -- Made-up product names may not fill the table.
  if moment_kind = 'product' and (select count(*) from public.shop_counts where day = today) >= 400 then return; end if;
  insert into public.shop_counts as existing (day, kind, product, hits)
    values (today, moment_kind, coalesce(moment_product, ''), 1)
    on conflict (day, kind, product) do update set hits = existing.hits + 1;
end;
$$;

alter table public.shop_counts enable row level security;
revoke all on public.shop_counts from public, anon, authenticated;
grant select on public.shop_counts to service_role;
revoke all on function public.count_shop_moment(text, text) from public, anon, authenticated;
grant execute on function public.count_shop_moment(text, text) to service_role;
commit;
