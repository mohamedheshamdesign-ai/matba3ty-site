-- Run by the owner in the SQL editor of the live project. It is kept out of
-- supabase/migrations so no connected service can run it on its own.
--
-- Tracking: encrypted platform tokens, the server's event queue and log, and
-- the ad numbers of visitors who agreed. Additive only: no existing table is
-- touched, and running it twice changes nothing.
--
-- Rollback (nothing else reads these tables):
--   drop table if exists public.tracking_events, public.tracking_secrets, public.lead_attribution;
begin;

create table if not exists public.tracking_secrets (
  platform text not null check (platform in ('meta','ga4','tiktok','snapchat')),
  account text not null check (length(account) between 4 and 60),
  cipher text not null check (length(cipher) <= 4000),
  last4 text not null check (length(last4) <= 4),
  updated_at timestamptz not null default now(),
  primary key (platform, account)
);

create table if not exists public.tracking_events (
  id bigint generated always as identity primary key,
  -- The same number on the browser's copy and the server's copy of one moment.
  event_id text not null check (length(event_id) between 8 and 80),
  event text not null check (length(event) <= 40),
  platform text not null check (length(platform) <= 20),
  account text not null default '' check (length(account) <= 60),
  channel text not null check (channel in ('browser','server')),
  status text not null check (status in ('queued','sending','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  reason text not null default '' check (length(reason) <= 300),
  -- What still has to be sent. Emptied as soon as it is sent or given up.
  payload jsonb,
  created_at timestamptz not null default now(),
  next_at timestamptz not null default now(),
  unique (event_id, event, platform, account, channel)
);
create index if not exists tracking_events_created on public.tracking_events(created_at desc);
create index if not exists tracking_events_waiting on public.tracking_events(next_at) where status in ('queued','sending');

create table if not exists public.lead_attribution (
  code text primary key check (length(code) between 4 and 40),
  -- The browser's own number for the press, so the visitor can take it back.
  event_id text not null check (length(event_id) between 8 and 80),
  details jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists lead_attribution_expiry on public.lead_attribution(expires_at);
create index if not exists lead_attribution_event on public.lead_attribution(event_id);

do $$ declare t text; begin
  foreach t in array array['tracking_secrets','tracking_events','lead_attribution']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
commit;
