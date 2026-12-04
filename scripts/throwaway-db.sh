#!/usr/bin/env bash
# THROWAWAY DATABASES for the real-Postgres suites (server/tests/*postgres*.integration.test.ts).
#
#   bash scripts/throwaway-db.sh up      # starts both, prints the env lines to export
#   bash scripts/throwaway-db.sh down    # removes them
#
# Two databases, because the suites were written for two:
#   - "supa": Supabase's own Postgres image, for DATABASE_URL. Every migration applies, including the
#     ones that need Supabase's pg_cron / pg_net (0005, 0034).
#   - "plain": a plain Postgres with Supabase-like `anon` / `authenticated` roles, for
#     LIVE_DATABASE_URL (the live-duel and accounts suites apply every migration except the
#     pg_cron/pg_net ones, which skip themselves on a database without those extensions).
#
# NEVER THE REAL PROJECT, AND NEVER ONLINE. The migrations schedule database jobs that call the LIVE
# server (keep-alive, sweep, alerts). Two separate guarantees stop that from ever happening here:
#   1. both containers sit on an `--internal` Docker network: no route to the internet at all;
#   2. pg_cron is told not to launch any job (`cron.launch_active_jobs = off`) before a migration runs.
# Needs Docker. Used by .github/workflows/database.yml and by hand.
set -euo pipefail

NET=futa-throwaway-db
SUPA=futa-db-supa
PLAIN=futa-db-plain
SUPA_IMAGE=supabase/postgres:15.8.1.085
PLAIN_IMAGE=postgres:16

down() {
  docker rm -f "$SUPA" "$PLAIN" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}

wait_ready() { # container, user
  for _ in $(seq 1 90); do
    if docker exec "$1" pg_isready -U "$2" -h localhost >/dev/null 2>&1 \
      && docker exec "$1" psql -h localhost -U "$2" -d postgres -tAc 'select 1' >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "::error::$1 did not become ready" >&2
  docker logs "$1" 2>&1 | tail -20 >&2
  return 1
}

ip_of() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$1"; }

up() {
  down
  docker network create --internal "$NET" >/dev/null
  docker run -d --name "$SUPA" --network "$NET" -e POSTGRES_PASSWORD=postgres "$SUPA_IMAGE" >/dev/null
  docker run -d --name "$PLAIN" --network "$NET" -e POSTGRES_PASSWORD=postgres "$PLAIN_IMAGE" >/dev/null
  wait_ready "$SUPA" supabase_admin
  wait_ready "$PLAIN" postgres

  # Guarantee 2, before any migration can schedule a job. Then enable the two extensions as the
  # image's admin, as they already are on the real project (the app role cannot create them here).
  docker exec "$SUPA" psql -v ON_ERROR_STOP=1 -h localhost -U supabase_admin -d postgres -q \
    -c "alter system set cron.launch_active_jobs = off" -c "select pg_reload_conf()" >/dev/null
  docker exec "$SUPA" psql -v ON_ERROR_STOP=1 -h localhost -U supabase_admin -d postgres -q \
    -c "create extension if not exists pg_cron" -c "create extension if not exists pg_net" >/dev/null
  [ "$(docker exec "$SUPA" psql -h localhost -U supabase_admin -d postgres -tAc 'show cron.launch_active_jobs')" = off ] \
    || { echo "::error::pg_cron job launching is still on" >&2; exit 1; }
  # Guarantee 1, proved rather than assumed: the database container cannot reach the internet.
  if docker exec "$SUPA" sh -c 'command -v wget >/dev/null && wget -q -T 5 -O /dev/null https://example.com' >/dev/null 2>&1; then
    echo "::error::the throwaway database can reach the internet" >&2; exit 1
  fi

  docker exec "$PLAIN" psql -v ON_ERROR_STOP=1 -h localhost -U postgres -d postgres -q \
    -c "create role anon nologin" -c "create role authenticated nologin" -c "create database futalive" >/dev/null

  local supa plain
  supa=$(ip_of "$SUPA"); plain=$(ip_of "$PLAIN")
  local env_lines="DATABASE_URL=postgres://postgres:postgres@$supa:5432/postgres
LIVE_DATABASE_URL=postgres://postgres:postgres@$plain:5432/futalive
PGSSL=disable
REQUIRE_DATABASE=1"

  # Apply the schema, as `npm run server:migrate` does for the real project. An image quirk, not a
  # project difference: this image's extension hook (supautils) lets one connection run only ONE
  # `create extension` of a Supabase extension (pgcrypto, pg_cron, pg_net); the next one in the same
  # connection fails with "permission denied for function pg_read_file". Each migration file applies
  # whole or rolls back whole, so running migrate again (a new connection) carries on exactly where
  # it stopped. The real project applies the same files in one go.
  local pass
  for pass in 1 2 3 4 5; do
    if env $env_lines npm run -s server:migrate >&2; then break; fi
    [ "$pass" = 5 ] && { echo "::error::migrations did not apply" >&2; exit 1; }
    echo "migrate pass $pass stopped on the image quirk above; running it again" >&2
  done
  echo "$env_lines"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  *) echo "usage: throwaway-db.sh up|down" >&2; exit 2 ;;
esac
