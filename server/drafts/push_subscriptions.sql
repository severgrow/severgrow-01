-- DRAFT, NOT APPLIED. "Your move" notifications (docs/online/YOUR-MOVE-PUSH.md), written 2026-12-20.
--
-- This file lives in server/drafts/ ON PURPOSE: anything in server/migrations/ is applied to the LIVE
-- database by the "Deploy server" workflow on the next push to futa0.5-online. It moves there (with
-- the next free number) only after the owner says "go" for the database change.
--
-- One table, additive and idempotent. A device that turned on Your move alerts: the account, the
-- browser's push address and its two keys, and the bookkeeping the send rules need
-- (server/src/push/your-move.ts). No player can read it: RLS on, every right revoked from the
-- client roles (the same lock-down as 0030/0038), nothing in the realtime publication. Erasing an
-- account erases its rows (on delete cascade). A row the push service answers 404/410 for is deleted.

create table if not exists push_subscriptions (
  id              uuid    primary key default gen_random_uuid(),
  player_id       uuid    not null references players(id) on delete cascade,
  endpoint        text    not null unique check (char_length(endpoint) <= 1024 and endpoint like 'https://%'),
  p256dh          text    not null check (char_length(p256dh) between 86 and 90),
  auth            text    not null check (char_length(auth) between 22 and 26),
  created_at      bigint  not null,
  last_sent_at    bigint,
  failures        integer not null default 0
);

create index if not exists push_subscriptions_player_idx on push_subscriptions (player_id, created_at);

-- One "your move" per match per ten minutes: the last alert sent for each (match, player).
create table if not exists push_match_sent (
  match_id   text    not null,
  player_id  uuid    not null references players(id) on delete cascade,
  sent_at    bigint  not null,
  primary key (match_id, player_id)
);

alter table push_subscriptions enable row level security;
alter table push_match_sent enable row level security;

do $$
declare
  client_role text;
  t text;
begin
  foreach client_role in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = client_role) then
      foreach t in array array['push_subscriptions', 'push_match_sent']
      loop
        execute format('revoke all on %I from %I', t, client_role);
      end loop;
    end if;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime drop table push_subscriptions';
    exception when undefined_object then null; when undefined_table then null; when sqlstate '42704' then null;
    end;
    begin
      execute 'alter publication supabase_realtime drop table push_match_sent';
    exception when undefined_object then null; when undefined_table then null; when sqlstate '42704' then null;
    end;
  end if;
end $$;
