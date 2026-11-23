-- COUNTING EVERY NEW PLAYER (launch readiness, 2026-11-23; server/src/activity.ts).
-- Additive only: three new tables, nothing existing is altered. A server without them answers 404 on
-- POST /v1/players/me/activity and the page keeps its queue, so any deploy order is safe.
--
-- One row per player per UTC day they had the game open ("here today"); each first-session milestone
-- once, at its first time; and where the player's FIRST visit came from (a link's ?from= tag and the
-- referring site's domain only). Linked to the player, so deleting a player deletes these too.
create table if not exists player_days (
  player_id uuid not null references players(id) on delete cascade,
  day date not null,
  primary key (player_id, day)
);
create index if not exists player_days_day on player_days (day);

create table if not exists player_milestones (
  player_id uuid not null references players(id) on delete cascade,
  milestone text not null,
  at bigint not null,
  primary key (player_id, milestone)
);
create index if not exists player_milestones_milestone on player_milestones (milestone);

create table if not exists player_sources (
  player_id uuid primary key references players(id) on delete cascade,
  source text,
  referrer text,
  first_at bigint not null
);

alter table player_days enable row level security;
alter table player_milestones enable row level security;
alter table player_sources enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on player_days, player_milestones, player_sources from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on player_days, player_milestones, player_sources from authenticated';
  end if;
end $$;
