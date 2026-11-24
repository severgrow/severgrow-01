-- KINGDOM AND DUNGEON (owner, 2026-11-24): two more public Planet appearances. Additive only: the
-- check on player_tile_skins.skin_id is widened from the four sets to six. Every stored value stays
-- valid; nothing is rewritten. A server deployed before this runs answers a Kingdom/Dungeon save with
-- "skins are being updated" (server/src/seeds/postgres.ts setSkinChoice), never an error.
alter table player_tile_skins drop constraint if exists player_tile_skins_skin_id_check;
alter table player_tile_skins add constraint player_tile_skins_skin_id_check
  check (skin_id in ('forest', 'ash', 'water', 'toxic', 'kingdom', 'dungeon'));
