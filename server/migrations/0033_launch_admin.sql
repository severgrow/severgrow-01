-- LAUNCH ADMIN (launch readiness, 2026-11-23). Additive only: new nullable columns and new tables,
-- nothing existing is changed or removed. A server without them keeps working: the admin shows chat
-- reports as unhandled, global chat stays on, and alerts are not deduplicated.
--
-- 1. Player reports about chat messages get a "handled" mark (who and when), so the admin's PROBLEMS
--    page can list what still needs a look. Until now these reports reached no admin screen.
alter table territory_chat_reports add column if not exists handled_at bigint;
alter table territory_chat_reports add column if not exists handled_by uuid;
alter table match_chat_reports add column if not exists handled_at bigint;
alter table match_chat_reports add column if not exists handled_by uuid;
create index if not exists territory_chat_reports_open on territory_chat_reports (created_at desc) where handled_at is null;
create index if not exists match_chat_reports_open on match_chat_reports (created_at desc) where handled_at is null;

-- 2. Owner switches the server reads at run time (first: global chat on/off, from the admin).
create table if not exists server_flags (
  key text primary key,
  value jsonb not null,
  updated_at bigint not null,
  updated_by uuid
);

-- 3. When each alert was last emailed, so one problem sends one email an hour, not one a minute.
create table if not exists alert_log (
  kind text primary key,
  last_sent_at bigint not null,
  detail text not null default ''
);

alter table server_flags enable row level security;
alter table alert_log enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on server_flags, alert_log from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on server_flags, alert_log from authenticated';
  end if;
end $$;
