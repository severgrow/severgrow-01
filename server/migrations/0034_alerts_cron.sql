-- OWNER ALERTS (launch readiness, 2026-11-23; the owner chose email). Every 5 minutes the database's
-- own scheduler asks the server to check for problems (POST /v1/alerts/check, server/src/admin/alerts.ts):
-- the database not answering, an error spike, new chat messages reported by players, new "Report a
-- problem" messages. The server emails the owner at most once per kind per hour (alert_log, 0033).
--
-- NO SECRET IS EMBEDDED, like the 0005 keep-alive: the check needs none. It only reads a few counts and
-- can only email the address set in the Edge secret ALERT_EMAIL_TO, and it is rate-limited.
-- Without the Edge secrets ALERT_EMAIL_KEY and ALERT_EMAIL_TO the check runs and logs, sending nothing.
-- Needs 0033 (alert_log) first. Additive and idempotent; undo with:
--   select cron.unschedule('futasaku-alerts');
-- A database without the scheduler (a local or CI test database) skips this quietly: alerts are a
-- production matter, and every other migration must still apply there.
do $alerts$
declare
  v_job text := 'futasaku-alerts';
  v_cmd text := $cmd$
    select net.http_post(
      url := 'https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel/v1/alerts/check',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb,
      timeout_milliseconds := 15000
    ) as alerts_request_id
  $cmd$;
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net not available: the alert job is not scheduled on this database';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  if exists (select 1 from cron.job where jobname = v_job) then
    perform cron.unschedule(v_job);
  end if;
  perform cron.schedule(v_job, '*/5 * * * *', v_cmd);
end
$alerts$;
