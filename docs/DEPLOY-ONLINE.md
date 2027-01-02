# Deploy FUTASAKU online (`/futa0.5/` preview)

> **Status pointer:** [`ONLINE.md`](ONLINE.md) is the index for the online-duels work; this is the live reference for deploying it.

Plain-English guide for the live duel API on the one Supabase project **FUTASAKU**
(`wbfrbeedlvjercrukngn`, eu-west-1).

The game site stays on GitHub Pages. The API runs as a **Supabase Edge Function** named `duel`.

## What is deployed today

| Piece | URL / place |
| --- | --- |
| Edge Function | `https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel` |
| Health | `…/duel/v1/health` (add `?db=1` for a real database ping **and** the pooler diagnostic) |
| CORS | Allow-list, defaulting to `https://severgrow.github.io` (no path on the origin). Add a custom domain without a rebuild via the comma-separated `CORS_ORIGINS` Edge secret — see [`CUSTOM-DOMAIN.md`](publish/CUSTOM-DOMAIN.md) |
| JWT gate | **Off** — guests use our own bearer tokens, not Supabase Auth |

**Current status (2026-10-12):** full `duel` Edge Function is live via CLI deploy (`verify_jwt` off, CORS locked to the GitHub Pages origin). Health is not a stub; `?db=1` returns `db.ok`; `npm run server:smoke` against the deployed URL passed. Redeploy after server changes with the CLI steps below (needs `SUPABASE_ACCESS_TOKEN` or `npx supabase login`).
> Moving the site to a **custom domain** (still GitHub Pages, Cloudflare as DNS) needs one Edge secret and no rebuild: see [`CUSTOM-DOMAIN.md`](publish/CUSTOM-DOMAIN.md).

## One-time: put the database secret on the Edge Function

**Use the Transaction pooler (port `6543`).** Migrations and local tests use the **Session** pooler
(port `5432`); the Edge Function must not.

### Why the Transaction pooler

The project (Pro plan since 2026-11-11; with the default Micro compute the limit is the same as the free tier) allows **`max_connections = 60`** Postgres backends, of which **3** are
reserved for the superuser, and Supabase's own services (PostgREST, pg_cron, pg_net, the exporter and
Supavisor itself) hold ~6. That leaves roughly **50 usable client connections**.

- The **Session** pooler (5432) **and the direct host `db.<ref>.supabase.co`** both pin **one
  Postgres backend per client connection**. Every warm Edge isolate holds up to `max` connections
  (currently **2**), so N isolates need up to `2 × N` backends. A burst of ~40 concurrent requests was
  measured to open **~48** `postgres.js` backends and push the project to **63/60** connections — new
  connections are then refused and the live API answers **500** for everyone (including real players).
- The **Transaction** pooler (6543) multiplexes many client connections onto a small, bounded
  server-side pool, so isolate count no longer multiplies backend count. It does **not** support
  named prepared statements, which is why the Edge client sets `prepare: false` (already coded, and
  enforced at build time).

### What we found and changed (2026-10-13)

The deployed `DATABASE_URL` secret was pointing at the **direct** host
(`db.wbfrbeedlvjercrukngn.supabase.co:5432`) — `GET /v1/health?db=1` reported
`"pooler":"direct","port":"5432"`. That is the connection-per-client worst case above. It was
switched to the project's **Transaction** pooler (`…pooler.supabase.com:6543`), the function was
redeployed, and `?db=1` then reported `"pooler":"transaction-pooler","port":"6543"`.

Measured effect of the same 40-concurrent-request burst, before → after:

| | Before (direct, 5432) | After (transaction, 6543) |
| --- | --- | --- |
| HTTP 500s | **33 / 40** (first run) | **0 / 40** (two runs) |
| Peak Postgres connections | **63** (of a 60 limit) | **19** |
| Edge-pinned `postgres.js` backends | **up to 48** | **0** (Supavisor multiplexes) |
| p50 under the burst | 462 ms (mostly failures) | ~0.99–1.04 s (all succeed) |

**To revert:** set the `DATABASE_URL` Edge secret back to the previous direct URI and redeploy. The
code changes (`server/src/storage/pool-config.ts`, `server/src/edge-entry.ts`) are pooler-agnostic
and safe on either.

### Exact clicks

1. Open [https://supabase.com/dashboard](https://supabase.com/dashboard) → project **FUTASAKU**.
2. Left sidebar → **Project Settings** (gear) → **Database**.
3. Under **Connection string**, choose type **Transaction**, port **6543**, copy the URI.
4. Left sidebar → **Edge Functions** → open **Secrets** (or **Project Settings → Edge Functions → Manage secrets**).
5. **Add new secret**
   - Name: `DATABASE_URL`
   - Value: paste the Transaction URI (same database password you already set)
6. Save. Never paste this into chat, GitHub, or the repo.

### Verify it from outside (no secret needed)

`GET /v1/health?db=1` now reports the pooler the secret actually points at — classification only,
never the URL, host or password:

```sh
curl -sS 'https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel/v1/health?db=1'
# {"ok":true,"rulesVersion":"…","serverNow":…,"db":{"ok":true,"ms":173,
#   "pooler":"transaction-pooler","port":"6543"}}
```

| `db.pooler` | Meaning |
| --- | --- |
| `transaction-pooler` | Correct — the 6543 Supavisor pooler. |
| `session-pooler` | Wrong pooler for Edge — switch the secret to 6543 (above). |
| `direct` | `db.<ref>.supabase.co` — switch the secret to 6543. |
| `local` / `unknown` | Not a managed pooler; re-copy the Transaction URI. |

### Tuning the Edge pool without a code change

Every value is an Edge secret with a safe clamp (see `server/src/storage/pool-config.ts`):

| Secret | Default | Clamp | Meaning |
| --- | --- | --- | --- |
| `EDGE_POOL_MAX` | `2` | 1–4 | Connections one warm isolate may hold |
| `EDGE_POOL_IDLE_TIMEOUT` | `10` | 2–120 | Seconds an idle connection may sit |
| `EDGE_POOL_MAX_LIFETIME` | `60` | 15–900 | Seconds before a connection is recycled |
| `EDGE_POOL_CONNECT_TIMEOUT` | `8` | 2–30 | Seconds to wait for a new connection |
| `EDGE_QUERY_STALL_MS` | `10000` | 3000–30000 | A database call silent this long fails as 503 and the isolate opens fresh connections (`server/src/storage/stall-guard.ts`) |

**A stuck connection heals itself (2026-11-18).** Measured that day: 1 of 10 one-line pings
(`/v1/health?db=1`) hung 25 s while 9 answered in 0.6 s and the database answered a ping in 3 ms;
guest creation, chat and wallet reads went silent the same way. Every database call now has the
stall limit above: past it the request gets a clean `DB_UNAVAILABLE` (503, retried by the page) and
the isolate swaps in a fresh postgres client, closing the stuck one (`EDGE_DB_STALL_RECYCLE` in
the Edge logs). A stalled statement is never sent again by the server; the page's own retry decides.

**The server deploys only when it changed (2026-11-18).** `deploy-server.yml` compares the Edge bundle
and `server/migrations/` with the last successfully deployed commit and skips the deploy when both
are the same (a manual run always deploys). Every push used to restart the Edge function cold under
live players, even for page-only changes.

**Database migrations are applied on every server run (2026-12-06).** The step used to run only
with a changed server and, without the `DATABASE_URL` repository secret, warned and passed: the runs
of Dec 3 and Dec 5 were green while 0035-0038 were never applied. Now `deploy-server.yml` looks on
every run (after CI, before the deploy) and applies what is pending:

- with the `DATABASE_URL` repository secret: `npm run server:migrate` (a direct connection);
- without it, through the access token the job already deploys with (owner, 2026-12-06):
  `npm run server:migrate-api` (`server/scripts/migrate-over-api.ts`). Each migration goes to
  Supabase's "run SQL" endpoint as one request (a one-transaction guard, the migration, its
  `schema_migrations` record), so it is applied and recorded or not at all. It refuses, writing
  nothing, when the record does not make sense: no or empty `schema_migrations`, a changed applied
  migration, a gap, a database newer than the commit, or a connection that writes as another role
  than the owner of the earlier tables.

Same files, checksums and record either way. A failed or refused migration fails the job before the
deploy. To look without changing anything, with a token in the environment:
`PROJECT_REF=<ref> npm run server:migrate-api -- --status`. Proof of the one-request batch on a real
Postgres: `server/tests/migrate-over-api-postgres.integration.test.ts` (`database.yml`).

Do **not** raise `EDGE_POOL_MAX` to "fix" 500s on the Session pooler: more connections per isolate
makes the exhaustion worse. Switch to the Transaction pooler instead. Redeploy after changing a
secret so a fresh isolate picks it up.

## The inbox: migration 0040 + bundle (2027-01-01)

Additive and safe in either order ([online/INBOX.md](online/INBOX.md)). `deploy-server.yml` does both.

1. `server/migrations/0040_inbox.sql`: two new tables (RLS on), nothing that exists changes.
2. The rebuilt bundle adds `/v1/inbox`, `/v1/admin/inbox` and `inbox` in `/v1/health` features. Giving Seeds or a skin, pausing a
   chat, resetting a name and resolving a report now also leave a message; should that fail, the action itself still stands.
3. The live page does not know the routes. A page that does shows no key while the server lacks them.
4. `/admin/` is built from the LIVE commit, so its Messages page arrives with the next promote, not with /test.

To take it back: deploy the bundle before it. The tables can stay.

## Ranked: migration 0039 + bundle (2026-12-27)

Additive and safe in either order (docs/game/RANKED.md; owner: "Yes, on test"). `deploy-server.yml` does both.

1. `server/migrations/0039_ranked.sql`: three new tables (RLS on) and `matches.ranked`, false for every other match.
2. The rebuilt bundle adds `/v1/ranked/*`, `ranked` in `/v1/health` features and the error `ACCOUNT_NEEDED`. It also
   drops one unused optional hook from the bots (left over from PACT); no bot plays differently (`levels-frozen`).
3. A page on futasaku.com never calls the new routes. A page on /test talking to a server without them shows no key.

To take it back: the page switch is enough (`RANKED_LIVE` stays false, remove the /test gate). The tables can stay.

## Anonymous speed reports: migration 0038 + bundle (2026-12-05)

Additive and safe in either order (performance pass; privacy policy "Speed reports"):

1. Apply `server/migrations/0038_speed_reports.sql` (one table `speed_reports`, RLS on, and the
   nightly job `futasaku-speed-retention` that deletes rows after 90 days). `deploy-server.yml` does
   it (see "Database migrations are applied on every server run"); by hand: `npm run server:migrate`.
2. Deploy the rebuilt bundle. It adds `POST /v1/speed` (plain text from `navigator.sendBeacon`, no
   token, 30 per IP per hour) and `GET /v1/admin/speed` (admin page: Health and ops → Speed).
3. A page built before this sends nothing; a page built after it, talking to a server without the
   route, gets a 404 it never reads. Nothing a player sees changes either way.

Check: the admin page's "Speed on real devices" card lists the newest release once a phone has
played and put the game in the background.

## Skin ownership: migration 0037 + bundle (2026-12-03)

Additive and safe in either order (docs/game/SKINS.md "Ownership (server)"):

1. Apply `server/migrations/0037_skin_ownership.sql` (one new table, RLS on). `deploy-server.yml`
   does it (see "Database migrations are applied on every server run"); by hand: `npm run server:migrate`.
2. Deploy the rebuilt bundle `supabase/functions/duel/bundle.ts` (`npm run server:build-edge`, then
   the steps below). It adds `GET /v1/world/skins/owned` and `POST /v1/admin/players/<id>/skins`.
3. Leave the Edge secret `SKIN_OWNERSHIP_ENFORCED` **unset** until payments go live. Off, nothing a
   player sees changes; saves of unowned sets show up as `SKIN_NOT_OWNED_ACCEPTED` in the logs. To
   switch on later: set `SKIN_OWNERSHIP_ENFORCED=1`, then redeploy so a fresh isolate reads it.

Check: `GET …/duel/v1/world/skins/owned` with a player token answers
`{"ok":true,"owned":["forest","ash"],"enforced":false}` for a player with no grants.

## Deploy the full duel API from this repo

On a machine that has this branch and Node 20+:

```sh
# 1) Build the Deno bundle (minified, postgres stays as npm: import)
node server/scripts/build-edge.mjs

# 2) Log in once (browser window)
npx supabase login

# 3) Deploy (JWT verification stays off — our own bearer tokens)
npx supabase functions deploy duel --project-ref wbfrbeedlvjercrukngn --no-verify-jwt
```

**If you prefer the dashboard:** Edge Functions → **duel** → deploy from CLI is the supported path for this sized bundle; the agent can also redeploy via MCP once `DATABASE_URL` is set.

## Rate limits (Edge secrets — tune without a code change)

Per-IP limits are **NAT-friendly** because a household / cafe / office / mobile carrier shares one
public IP. The **per-player** limits (keyed by each player's token) are the real anti-abuse control
and stay tight. The client IP is read from `cf-connecting-ip` (Cloudflare-protected), then
`x-real-ip`, then the leftmost *public* `x-forwarded-for` entry — real players are never dumped into
a shared `unknown` bucket. See [`BACKEND.md`](online/BACKEND.md#rate-limits-nat-friendly) for the full model.

Every limit is overridable with an Edge Function secret/env var; the code default is the value in
brackets. Set only the ones you want to change:

| Secret / env var | Default | Meaning |
| --- | --- | --- |
| `RATE_GUEST_PER_IP_PER_HOUR` | `600` | Guest creations per IP per hour |
| `RATE_JOIN_PER_PLAYER_PER_HOUR` | `60` | Joins per **player** per hour (anti-abuse) |
| `RATE_JOIN_PER_IP_PER_HOUR` | `400` | Joins per IP per hour |
| `RATE_LINK_CODE_PER_PLAYER_PER_HOUR` | `10` | Link codes per player per hour |
| `RATE_LINK_REDEEM_PER_IP_PER_HOUR` | `20` | Link-code redemptions per IP per hour |
| `RATE_ACTIONS_PER_PLAYER_PER_MINUTE` | `120` | Actions per player per minute |
| `RATE_SWEEP_PER_IP_PER_HOUR` | `120` | Sweeps per IP per hour |
| `SWEEP_CRON_TOKEN` | unset | Shared secret so a cron/CI sweeper gets its own bucket |

When `SWEEP_CRON_TOKEN` is set, a caller sending the matching `x-futasaku-cron: <token>` header on
`POST /v1/sweep` uses the dedicated `sweep:internal` bucket, so player traffic can never exhaust the
housekeeping budget. Without it, sweeps use the normal per-IP bucket.

```sh
# Optional: set one or more overrides (never print the values afterwards)
npx supabase secrets set --project-ref wbfrbeedlvjercrukngn RATE_GUEST_PER_IP_PER_HOUR=600
# Then redeploy so a fresh isolate picks them up.
```

### Smoke the deployed URL

```sh
curl -sS 'https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel/v1/health'
curl -sS 'https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel/v1/health?db=1'
# Expect: ok, rulesVersion, serverNow, and db.ok when the full bundle + secret are live
```

Or point a local smoke at it (no secrets printed):

```sh
BASE_URL=https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel npm run server:smoke
```

## If you see 500s (`code: "INTERNAL"`)

The most common live failure is the shared project running out of **database connections**, not a
game bug. Work through this list:

1. **Confirm the pooler.** `curl -sS '…/duel/v1/health?db=1'` → `db.pooler` must be
   `transaction-pooler` on port `6543`. If it says `session-pooler` or `direct`, switch the
   `DATABASE_URL` secret to the Transaction URI (above) and redeploy. This is the durable fix.
2. **Check how close the project is to its limit.** The free tier allows **60** connections with
   **3** reserved and ~6 used by Supabase services (~50 usable). Bursts that open many connections
   at once are the risk, especially with more than one load driver or a redeploy in flight.
3. **Isolate the cause.** `400`/`409`/`422` are correct refusals (bad input, stale revision, illegal
   action) — only `500`/`503` are infrastructure. A `503` with `code: "DB_UNAVAILABLE"` is the
   bounded, retried "the pooler was briefly saturated" path; it is expected to be rare.
4. **A redeploy drops in-flight invocations.** The platform logs `Shutdown … reason: "EarlyDrop"`.
   Those requests can surface as a one-off 500; the client retries safely with a stable `requestId`,
   so a player sees at worst a short pause.
5. **Do not raise `EDGE_POOL_MAX` to chase 500s** — that adds connections per isolate. Lower it, or
   shorten `EDGE_POOL_MAX_LIFETIME`, only to *reduce* the project's footprint on the Session pooler;
   the real fix is the Transaction pooler.
6. **Reproduce lightly.** A short burst of 20–40 concurrent `?db=1` calls (they are not rate
   limited) is enough to see exhaustion without disturbing the shared project:

   ```sh
   for i in $(seq 1 40); do
     curl -sS -o /dev/null -w '%{http_code}\n' '…/duel/v1/health?db=1' &
   done > /tmp/duel-codes.txt; wait
   sort /tmp/duel-codes.txt | uniq -c
   # Expect: 40  200. Many 500s ⇒ check step 1.
   ```

7. **Only one driver at a time.** The function is shared; two agents (or a soak plus a redeploy) at
   once is the worst case for the free tier and produces 500s that are not a code defect.

## GitHub Actions variables (public — not Secrets)

Repo → **Settings** → **Secrets and variables** → **Actions** → tab **Variables** → **New repository variable**:

| Name | Value |
| --- | --- |
| `FUTA05_API_URL` | `https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel` |
| `VITE_DUEL_API_URL` | same as above (for the web build later) |
| `VITE_SUPABASE_URL` | `https://wbfrbeedlvjercrukngn.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Project Settings → **API Keys** → **anon** / **public** key |

The anon key is public by design. Never put the **service_role** key or `DATABASE_URL` in Variables.

`FUTA05_API_URL` is now used only by the preview build (`.github/workflows/futa05-preview.yml`); the
keep-alive no longer reads it (see below).

## Keep-alive (P-2) — Supabase-native, no GitHub

The keep-alive now lives **inside the database**, not in GitHub Actions. Migration
`server/migrations/0005_keepalive_cron.sql` enables `pg_cron` + `pg_net` and schedules one named
job:

| | |
| --- | --- |
| Job name | `futasaku-keepalive` |
| Schedule | `17 6 * * *` — **06:17 UTC every day** (quiet hour) — see migration `0007_daily_sweeper.sql` |
| Runs as | `postgres` (the role that created it) |
| Step 1 | `GET …/duel/v1/health?db=1` — a **real database round trip** |
| Step 2 | `POST …/duel/v1/sweep` — finishes overdue matches / expires waiting matches |

**Why `?db=1` matters.** The plain `/v1/health` route answers from the Edge isolate and touches
nothing. With `?db=1` the function runs `service.pingStorage()` — a live query against Postgres.
That round trip is what resets the free-tier inactivity clock; a bare liveness ping would not. The
sweeper call is the same database work with a purpose: matches past their deadline, waiting matches
past the 48 h expiry and stale guests are cleaned up even when no client visits.

**Why daily (migration `0007_daily_sweeper.sql`).** The job originally ran every 2 days
(`17 6 */2 * *`). A fully abandoned match can then sit expired-but-unfinished for up to ~2 days past
its 48-hour expiry window. Expiry is also evaluated lazily on any join / list / view, so in practice
any visit by either player finishes it instantly — the cron is only the backstop for matches nobody
ever revisits. Running **daily** at the same 06:17 UTC hour closes that gap: an unvisited expired
match is now cleaned up within a day instead of up to two. The migration `ALTER`s the existing
job's schedule in place (`cron.alter_job`), so the job name, role, command (`/v1/health?db=1` then
`/v1/sweep`), the `postgres` role and the `cron.job_run_details` history are all unchanged; only the
cadence moves. The health ping is untouched — it is what keeps the free project from pausing.

**Why it moved off GitHub.** `.github/workflows/futa05-keepalive.yml` had **never run** — GitHub
only fires `schedule`/`workflow_dispatch` for a workflow file present on the DEFAULT branch
(`main`), and that file existed only on `futa0.5-online`. GitHub also disables scheduled workflows
after ~60 days without repository activity. Running the ping in the database removes both
dependencies, and nothing has to land on `main`. *The redundant GitHub workflow was **deleted** so
there is exactly one mechanism and nobody mistakes the inert one for the keep-alive.*

**No secret is stored.** `/v1/sweep` only needs the `x-futasaku-cron` header (`SWEEP_CRON_TOKEN`)
to get a dedicated rate-limit bucket. At one sweep a day the ordinary per-IP budget (120/h) can
never be exhausted, so the job sends **no** header and the migration embeds no
credential. If a token is ever wanted, put it in Supabase Vault — never in the migration.

### Inspect it (SQL Editor runs as `postgres`, the job's role)

```sql
-- the scheduled job (name, cadence, target URL, role):
select jobid, jobname, schedule, command, username, active from cron.job;

-- the last runs (status should be 'succeeded'):
select jobid, runid, status, return_message, start_time, end_time
  from cron.job_run_details order by start_time desc limit 10;

-- what the calls actually got back (health db.ok + sweep counters):
select id, status_code, timed_out, error_msg, created, content
  from net._http_response order by created desc limit 10;
```

A healthy run shows the health response in `net._http_response.content` containing
`"db":{"ok":true,…}` and the matching `cron.job_run_details` row with `status = 'succeeded'`.

### Pause / resume / change the cadence

```sql
-- Pause (remove) the job:
select cron.unschedule('futasaku-keepalive');

-- Recreate the migration defaults (idempotent):
--   npm run server:migrate

-- Or just change the schedule, e.g. hourly (the job ships DAILY, '17 6 * * *'):
select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'futasaku-keepalive'),
                      schedule := '17 * * * *');
```

`postgres` has **read-only** access to `cron.job`, so pause with `cron.unschedule`, not an `UPDATE`.

The **daily** cadence (`17 6 * * *`) keeps the free project awake (the pause threshold is ~1 week)
and finishes unvisited overdue matches within a day instead of up to two. A more frequent sweeper —
e.g. hourly — is a one-line `cron.alter_job` change if the owner wants overdue matches finished
sooner; daily at 06:17 UTC is the default, set by migration `0007_daily_sweeper.sql`.

### If the Supabase project pauses anyway

1. Dashboard → **FUTASAKU** → **Restore** / resume the project.
2. Confirm the job survived: `select * from cron.job;` — pg_cron metadata lives in the database, so
   it is intact across a pause. If it is missing, re-run `npm run server:migrate`.
3. Confirm `…/v1/health?db=1` returns `ok` with `db.ok`.

### Free-tier reasoning

- `pg_cron` and `pg_net` ship on the free plan and are already in the server's
  `shared_preload_libraries`, so enabling them from SQL is enough (no dashboard toggle required).
- Daily ⇒ ~30 runs/month, two outbound requests each — negligible against the free-tier Edge
  invocation budget (500k/mo).
- The round trip is one small query (~100 ms end to end, measured).
- The job is the ONLY scheduled mechanism; there is nothing else to check or keep enabled.

## Read logs

1. Dashboard → **Edge Functions** → **duel** → **Logs**.
2. Or: `npx supabase functions logs duel --project-ref wbfrbeedlvjercrukngn`

Logs show method, path, status and duration only — never tokens or request bodies.

## Rotate keys

| Key | How |
| --- | --- |
| Database password | Dashboard → Project Settings → Database → **Reset database password**, then update local `.env` **and** the Edge Function `DATABASE_URL` secret (Transaction URI with the new password). |
| Anon key | Rarely needed; if rotated, update the GitHub Variable `VITE_SUPABASE_ANON_KEY` and redeploy the web preview. |
| Guest player tokens | Not rotatable in bulk yet — each browser holds its own token (see Settings “another browser” link-code in later phases). |

## Preview channel `/futa0.5/` (Phase 8)

```sh
CHANNEL=futa05 VITE_FIND_OPPONENT=1 \
  VITE_DUEL_API_URL=https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel \
  npm run web:build
# Compose into an existing Pages site tree (keeps Main / futa0.4):
node scripts/compose-futa05-preview.mjs site web/dist "$(git rev-parse HEAD)"
```

CI builds the dist on branch `futa0.5-online` via `.github/workflows/futa05-preview.yml` (artifact only — does not wipe other Pages routes). Find Opponent stays **off** on product `futa04` builds.

## Local development (unchanged)

```sh
# Session pooler in .env (port 5432) — never commit .env
npm run server:migrate
npm run server:dev          # CORS * for local
CORS_ORIGIN=https://severgrow.github.io npm run server:dev   # single production CORS origin locally
CORS_ORIGINS=https://severgrow.github.io,https://your-domain.example npm run server:dev  # allow-list locally
npm run server:verify
```

**Live-duel database tests.** The live tables (`live_challenges`, the `live_*` columns, presence) live
in the SAME database, so set `LIVE_DATABASE_URL` in the git-ignored `.env` to the same session-pooler
string as `DATABASE_URL`. `npm run server:live-db-test` then runs the live-duel DB layer for real —
P-21 `42501` denial for `anon`/`authenticated`, an empty realtime publication, the one-pending
challenge index, and the row-locked races. Without `LIVE_DATABASE_URL` that suite skips in
`npm run check`, so the pinned script is what proves the live-duel DB layer. The suite removes every
row it creates.

## Security reminder (P-21)

Every new table must enable RLS and `revoke all from anon, authenticated` in the same migration. Supabase grants those roles full access by default. See `docs/online/BACKEND.md` and `docs/history/ONLINE-PLAN.md`.
