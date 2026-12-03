-- SKIN OWNERSHIP (owner, 2026-12-03: "Build now, switch on with payments"). Additive only: one new
-- table, nothing existing changes. docs/SKINS.md "Ownership (server)".
--
-- Garden (forest) and Volcano (ash) are free for everyone and never stored. Every other set is owned
-- through a row here: 'purchase' (real-money checkout, not built yet), 'campaign' (a set earned in
-- the campaign) or 'grant' (the owner, from the admin API or by hand). Void is never sold: the server
-- also counts it as owned once the player's verified campaign receipts reach level 100.
--
-- Safe in either order with server code: a server without this table reads "free sets only" and
-- the admin grant answers "being updated". Nothing is enforced until SKIN_OWNERSHIP_ENFORCED is set.
create table if not exists player_skin_ownership (
  player_id uuid not null references players(id) on delete cascade,
  skin_id text not null check (skin_id in ('forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void')),
  source text not null check (source in ('purchase', 'campaign', 'grant')),
  granted_at bigint not null,
  primary key (player_id, skin_id)
);

alter table player_skin_ownership enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on player_skin_ownership from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on player_skin_ownership from authenticated';
  end if;
end $$;
