// THE EIGHT SKINS, IN ONE TABLE (owner, 2026-12-03). Every id, name and base colour lives here; the
// picker, the board, the planet and the tests all read this file and keep no second copy.
//
// EIGHT PICTURE SETS, ONE KIND. Each skin is nine plain grounds and a home, cut from a supplied sheet
// by scripts/build-forest-ash.py, and a cell of the planet's tile atlas. The skins are also the
// `TerritoryId`s (ui/forestAsh.ts), so the board, the planet and the server's `skin` column all speak
// the same eight ids.
//
// THE IDS ARE WIRE VALUES, THE NAMES ARE NOT (owner, 2026-12-03: "change forest to Garden, ash to
// Volcano, Water to Ocean, and keep Toxic toxic"). The first four ids stay `forest / ash / water /
// toxic`: saves, the account column and every old answer keep working. Only the names change.
//
// Removed (owner, 2026-12-03): Kingdom and Dungeon (pixel art), and the six CSS recipes (Console,
// Voxel, Brushed, Carrara, Nero, Hypnosis). A stored choice naming one falls back through
// `normaliseSkinChoice` (ui/skinChoice.ts) like any unknown value.
//
// A GAME appearance is any of the eight. A PLANET appearance is any of the eight OR 'colour' (Slab:
// the plain owner colour, planet-only).
import { TERRITORY_BASE_COLOUR, TERRITORY_IDS } from './forestAsh.js';
import type { TerritoryId } from './forestAsh.js';

/** All eight, in picker order: the four first sets, then Cap, Dune, Sakura and Void. */
export const SKIN_IDS = TERRITORY_IDS;
export type SkinId = TerritoryId;

/** The four sets the live server accepted before migration 0036 (the newer four are /test only). */
export const LEGACY_SKIN_IDS = ['forest', 'ash', 'water', 'toxic'] as const satisfies readonly SkinId[];

/** Slab: the plain owner colour. A planet appearance, never a game appearance. */
export const SKIN_COLOUR = 'colour' as const;

/**
 * HOW A PLAYER GETS EACH SET (owner, 2026-12-03: "give 2 or 3 for progression and the rest to be
 * sold"; my proposal, answered "Ok do it"). The one list the picker, the board, the planet and the
 * server (server/src/seeds/types.ts CAMPAIGN_SKIN_LEVELS) agree on:
 *   - Garden and Volcano are everyone's from the start;
 *   - Dune, Ocean and Void are EARNED by clearing campaign level 30, 60 and 100 (Void is never sold);
 *   - Sakura, Toxic and Cap are SOLD. Until the shop opens they show a padlock and "Coming soon".
 * The campaign still dresses you in a paid set for its chapters (player/opponent-skin.ts): you play
 * it before you buy it.
 */
export const FREE_SKINS = ['forest', 'ash'] as const satisfies readonly SkinId[];
export const EARNED_SKIN_LEVEL: Readonly<Partial<Record<SkinId, number>>> = Object.freeze({ dune: 30, water: 60, void: 100 });
export const SKINS_FOR_SALE = ['sakura', 'toxic', 'cap'] as const satisfies readonly SkinId[];
/** Why a set is closed to you: a campaign level still to clear, or the shop. */
export type SkinLock = 'campaign' | 'paid';
export const skinLockKind = (id: SkinId): SkinLock | null =>
  (FREE_SKINS as readonly SkinId[]).includes(id) ? null : (SKINS_FOR_SALE as readonly SkinId[]).includes(id) ? 'paid' : 'campaign';

/** What the PLANET shows: a real skin, or the plain owner colour. */
export type PlanetSkin = SkinId | typeof SKIN_COLOUR;
/** What a MATCH shows: always a real skin (there are no plain-colour board tiles). */
export type GameSkin = SkinId;

export const isSkinId = (value: unknown): value is SkinId =>
  typeof value === 'string' && (SKIN_IDS as readonly string[]).includes(value);

export const isPlanetSkin = (value: unknown): value is PlanetSkin =>
  value === SKIN_COLOUR || isSkinId(value);

/** Player-facing names. One table, so the picker, the docs and a screen reader agree. */
export const SKIN_NAMES: Readonly<Record<PlanetSkin, string>> = {
  colour: 'Colour',
  forest: 'Garden',
  ash: 'Volcano',
  water: 'Ocean',
  toxic: 'Toxic',
  cap: 'Cap',
  dune: 'Dune',
  sakura: 'Sakura',
  void: 'Void',
};

/**
 * The colour under each skin's art — what shows at a hex's softened corners, and what the board
 * paints under a picture that has not loaded, so an unloaded tile still reads as its own family.
 */
export const SKIN_BASE_COLOUR: Readonly<Record<SkinId, string>> = TERRITORY_BASE_COLOUR;

/**
 * The set a seat paints for a game appearance, or the seat's product fallback for a missing or
 * unknown value. Never returns 'colour': a game appearance is always a real skin.
 */
export const boardSkinFor = (skin: GameSkin | null | undefined, fallback: SkinId): SkinId =>
  isSkinId(skin) ? skin : fallback;
