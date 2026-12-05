-- FUTASAKU 0.5 — anonymous speed reports (owner, 2026-12-05).
--
-- One table. When the game goes out of view, a phone may send how the last stretch of play felt:
-- the number of taps, the typical worst tap and the worst one, frames that froze, start-up times,
-- the release, and a coarse kind of device (system and major version, browser engine, phone/tablet/
-- computer, home-screen app or not). No player, no IP address, no browser string, nothing typed.
-- Read it on the admin page (Health and ops -> Speed) or in Supabase: Table Editor -> speed_reports.
--
-- Additive and idempotent. P-21: RLS on, every right revoked from anon/authenticated (the same
-- lock-down as 0002/0006/0009), nothing in the realtime publication. Rows older than 90 days are
-- deleted every night (pg_cron, on Supabase only).

create table if not exists speed_reports (
  id          uuid    primary key default gen_random_uuid(),
  created_at  bigint  not null,
  site        text    not null check (site in ('live', 'test', 'other')),
  build       text    check (char_length(build) <= 120),
  report      jsonb   not null default '{}'::jsonb
);

create index if not exists speed_reports_created_idx on speed_reports (created_at desc);

alter table speed_reports enable row level security;

do $$
declare
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = client_role) then
      execute format('revoke all on speed_reports from %I', client_role);
    end if;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime drop table speed_reports';
    exception when undefined_object then null; when undefined_table then null; when sqlstate '42704' then null;
    end;
  end if;
end $$;

-- Privacy housekeeping (the privacy policy promises it): reports are kept 90 days. cron.schedule with
-- a job NAME replaces the job of that name, so re-running this file never adds a second job.
do $speed_retention$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule(
      'futasaku-speed-retention',
      '41 4 * * *',
      $cmd$delete from public.speed_reports where created_at < (extract(epoch from now()) * 1000)::bigint - 90 * 86400000$cmd$
    );
  end if;
end
$speed_retention$;
