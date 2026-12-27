-- Phase 3 relational schema (additive only): new tables beside shop_state.
-- Nothing is dropped or altered; shop_state stays the live source until the
-- owner verifies the migrated copy and flips the read path.
begin;
create table if not exists public.categories (
  id text primary key, slug text unique not null, name text not null,
  description text, sort_order int not null default 0, visible boolean not null default true,
  seo_title text, seo_description text, turnaround_text text);
create table if not exists public.products (
  id text primary key, slug text unique not null, name text not null,
  category_id text references public.categories(id), sale_mode text, pricing_mode text,
  active boolean not null default true, sort_order int not null default 0,
  description text, english_name text, image_url text, gallery jsonb, video jsonb,
  auto_pricing jsonb, details jsonb, starting_price numeric, quantities jsonb);
create index if not exists products_category_active on public.products(category_id, active);
create table if not exists public.choice_groups (id text primary key, name text not null, data jsonb);
create table if not exists public.choice_values (
  id text primary key, group_id text references public.choice_groups(id), label text, data jsonb);
create table if not exists public.product_choice_groups (
  product_id text references public.products(id), group_id text references public.choice_groups(id),
  primary key (product_id, group_id));
create table if not exists public.shop_settings (id smallint primary key check (id = 1), data jsonb not null default '{}');
create table if not exists public.shipping_zones (
  id text primary key, name text not null, fee numeric not null default 0, enabled boolean not null default false);
create table if not exists public.orders (
  id text primary key, number text unique not null, status text not null default 'new',
  customer_name text, customer_phone text, customer_email text, customer_address text,
  subtotal numeric, shipping_fee numeric, discount numeric, total numeric,
  source text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists orders_status_created on public.orders(status, created_at desc);
create index if not exists orders_phone on public.orders(customer_phone);
create table if not exists public.order_items (
  id text primary key, order_id text references public.orders(id), product_id text,
  product_name text, options_text text, selected_choices jsonb, quantity int,
  unit_price numeric, line_total numeric);
create table if not exists public.whatsapp_leads (
  id text primary key, status text not null default 'new', origin text, product_id text,
  product_name text, items jsonb, quantity int, shown_price numeric, preliminary_price boolean,
  customer_name text, customer_phone text, destination text, notes text, source text,
  referrer text, page text, created_at timestamptz not null default now());
create index if not exists whatsapp_leads_status_created on public.whatsapp_leads(status, created_at desc);
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key, actor text, action text,
  entity_type text, entity_id text, diff jsonb, created_at timestamptz not null default now());
create index if not exists audit_logs_created on public.audit_logs(created_at desc);
create table if not exists public.staff_users (
  id text primary key, email text unique, username text unique, name text,
  role text, permissions jsonb, active boolean not null default true);
insert into storage.buckets (id, name, public) values ('shop-media','shop-media',true)
on conflict (id) do nothing;
do $$ declare t text; begin
  foreach t in array array['categories','products','choice_groups','choice_values','product_choice_groups','shop_settings','shipping_zones','orders','order_items','whatsapp_leads','audit_logs','staff_users']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
commit;
