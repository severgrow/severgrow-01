-- CAP, DUNE, SAKURA AND VOID (owner, 2026-12-03): four new public Planet appearances; Kingdom and
-- Dungeon are removed. Stored Kingdom choices become Forest ("Garden") and Dungeon choices become
-- Ash ("Volcano"), each set's old rival pairing, so no saved row is left invalid. Then the check on
-- player_tile_skins.skin_id is the eight sets.
--
-- Safe in either order with the server code:
--   * this migration first, older server: a Kingdom/Dungeon save fails the new check (23514) and is
--     answered "skins are being updated" (server/src/seeds/postgres.ts setSkinChoice), never an error;
--   * newer server first, this migration later: a Cap/Dune/Sakura/Void save fails the OLD check the
--     same way, and the /test page keeps that pick on the device until it saves (docs/SKINS.md).
update player_tile_skins set skin_id = 'forest' where skin_id = 'kingdom';
update player_tile_skins set skin_id = 'ash' where skin_id = 'dungeon';
alter table player_tile_skins drop constraint if exists player_tile_skins_skin_id_check;
alter table player_tile_skins add constraint player_tile_skins_skin_id_check
  check (skin_id in ('forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void'));
