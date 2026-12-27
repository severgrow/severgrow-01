-- FUTASAKU — Ranked (owner, 2026-12-27: "Yes, on test"; docs/RANKED.md).
--
-- Three new tables and one new column with a default. Nothing that exists changes: every match made
-- before this, and every match made any other way, is simply `ranked = false`.
--
--   ranked_searches  who is looking for a ranked game right now (one row a player)
--   ranked_players   each player's record: the hidden rating, games counted, the rank they see
--   ranked_results   one row per finished ranked match; its primary key is what makes a result count once
--
-- Additive and idempotent. P-21: RLS on, every right revoked from anon/authenticated, nothing in the
-- realtime publication (the same lock-down as 0002/0006/0009/0038).

alter table matches add column if not exists ranked boolean not null default false;

create table if not exists ranked_searches (
  player_id  uuid   primary key references players (id) on delete cascade,
  since      bigint not null,
  seen_at    bigint not null,
  -- The match this search became. The row stays until the next search, so a lost reply is asked again.
  match_id   uuid   references matches (id) on delete set null
);

create index if not exists ranked_searches_seen_idx on ranked_searches (seen_at) where match_id is null;

create table if not exists ranked_players (
  player_id   uuid     primary key references players (id) on delete cascade,
  rating      integer  not null,
  games       integer  not null check (games >= 0),
  rank        smallint check (rank between 1 and 9),
  updated_at  bigint   not null
);

create table if not exists ranked_results (
  -- No foreign key: a finished match is pruned in time (server/src/retention.ts), its result is not.
  match_id    uuid     primary key,
  day         date     not null,
  player0     uuid     not null references players (id) on delete cascade,
  player1     uuid     not null references players (id) on delete cascade,
  winner      smallint check (winner in (0, 1)),
  rated       boolean  not null,
  -- Each seat's record before and after, for the result card; null once that player erases their account.
  seat0       jsonb,
  seat1       jsonb,
  created_at  bigint   not null
);

create index if not exists ranked_results_day_idx on ranked_results (day, player0, player1) where rated;

alter table ranked_searches enable row level security;
alter table ranked_players enable row level security;
alter table ranked_results enable row level security;

do $$
declare
  client_role text;
  one_table text;
begin
  foreach client_role in array array['anon', 'authenticated']
  loop
    if exists (select 1 from pg_roles where rolname = client_role) then
      execute format('revoke all on ranked_searches, ranked_players, ranked_results from %I', client_role);
    end if;
  end loop;
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach one_table in array array['ranked_searches', 'ranked_players', 'ranked_results']
    loop
      begin
        execute format('alter publication supabase_realtime drop table %I', one_table);
      exception when undefined_object then null; when undefined_table then null;
      end;
    end loop;
  end if;
end $$;
