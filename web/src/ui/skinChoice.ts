// WHICH SKIN THE PLANET AND THE BOARD WEAR (owner, 2026-11-14; two-axis model, 2026-11-20).
//
// TWO APPEARANCES, BECAUSE THEY ARE NOT THE SAME ANY MORE:
//   PLANET  `mine` / `theirs`      a real skin, or 'colour' (Slab: the plain owner colour).
//   MATCH   `mineGame` / `theirsGame` a real skin ONLY — the board has no plain-colour tiles.
// A real skin sets BOTH at once in one tap ("choosing the real skins … we change it for both planet
// and game"). 'Colour' sets the planet only, so it needs a game skin next; if the player has never
// chosen one, `mineGame` is null and the picker makes that second step unmissable rather than
// silently choosing for them (online/skin-switch.ts). Painting still gets a valid board skin through
// `gameSkinFor`, so a stored or half-made choice can never crash a match.
//
// ONE PLACE COERCES. `normaliseSkinChoice` is the ONLY code allowed to decide what the model means:
// a real planet skin with no match value follows the planet (so old saves and one-tap choices paint
// both), 'colour' keeps a valid game choice (or null), and every unknown/corrupt value falls back
// without throwing. `chooseSkin`, the stored-value read, another tab's write and the server's answer
// all go through it.
//
// THE GATE (owner, 2026-11-20): "unlock the skins to all players" — SIGNED-IN ACCOUNTS ONLY. A guest
// is pinned to the product skins and never sees a real-skin tile. This is a cosmetic gate, not a
// security boundary, and it is ONE predicate
// (`skinPickerVisible`) so it can be narrowed again in one line.
//
// THIS MODULE IS A COSMETIC CHOICE, NOT A RULE. src/engine/ is untouched by it.
import { practiceOpponentSkin } from './practice-skin.js';
import { campaignSkinsFor, unlockedByCampaign } from '../player/opponent-skin.js';
import { skinLockKind } from './skin-ids.js';
import type { SkinId, SkinLock } from './skin-ids.js';
import { skinsOnRoute } from '../test-route.js';
import { storedOnlineIdentity } from '../online/identity.js';
import { browserStorage } from '../../../server/src/client.js';
import { signedInNickname } from '../accounts/menu-key.js';
import { STORAGE_PREFIX } from '../channel.js';
import { BACKGROUNDS, TERRITORY_IDS, setFaBackground, setFaSides } from './forestAsh.js';
import type { BackgroundId, TerritoryId } from './forestAsh.js';
import {
  SKIN_COLOUR,
  SKIN_NAMES,
  boardSkinFor,
  isNewSkinId,
  isPlanetSkin,
  isSkinId,
} from './skin-catalogue.js';
import type { GameSkin, PlanetSkin } from './skin-catalogue.js';
import { contrastPartner, resolveSeatSkins } from './skin-contrast.js';

/**
 * The one account the gate can be narrowed back to: the owner's nickname, untagged, exactly as
 * `signedInNickname` reports it. Kept even while the picker is open to every account, so narrowing
 * is a one-line edit in `skinPickerVisible` (and nowhere else).
 */
export const SKIN_PICKER_ADMIN: string | null = 'RYK';

/** True when this device is signed in as the owner's account (used only by a narrowed gate). */
export const isSkinPickerAdmin = (): boolean =>
  SKIN_PICKER_ADMIN !== null && signedInNickname() === SKIN_PICKER_ADMIN;

/**
 * The gate the picker's section and its server sync stand behind: a SIGNED-IN ACCOUNT, not a guest.
 * To narrow it back to the owner, replace the body with `signedInNickname() === SKIN_PICKER_ADMIN`.
 */
// SKINS ARE LIVE (owner, 2026-12-08, the 0.9 release): the address no longer matters; the account
// does. (2026-11-23 to 12-08 they were /test only; web/src/test-route.ts keeps the one switch.)
export const skinPickerVisible = (): boolean => skinsOnRoute() && storedOnlineIdentity()?.kind === 'account';

// The switch's PLUMBING (storage read, server sync, mount) exists everywhere the product UI does.
// A guest gets the account prompt.
export const SKIN_SWITCH = true;

/** The stored choice's shape. `background` is the board backdrop, deliberately independent. */
export type SkinChoice = {
  /** The planet appearance. */
  mine: PlanetSkin;
  theirs: PlanetSkin;
  /** The match appearance; null only while a 'colour' planet has no real skin chosen yet. */
  mineGame: GameSkin | null;
  theirsGame: GameSkin | null;
  background: BackgroundId;
};

/**
 * THE PRODUCT'S DEFAULT LOOK, unchanged (owner, 2026-11-16): your own tiles are Forest (the nine
 * grass grounds, home-tree), your opponent's are Ash (the nine ash grounds, home-volcano). Both
 * appearances are Forest/Ash, so the default BOARD is exactly the board this game shipped.
 */
export const DEFAULT_SKIN: SkinChoice = {
  mine: 'forest',
  theirs: 'ash',
  mineGame: 'forest',
  theirsGame: 'ash',
  background: 'slate',
};

const KEY = 'severgrow.board-skin.v1';

const planet = (value: unknown, fallback: PlanetSkin): PlanetSkin =>
  isPlanetSkin(value) ? value : fallback;

const game = (value: unknown): GameSkin | null => (isSkinId(value) ? value : null);

/**
 * THE INVARIANT, IN ONE PLACE. Given a (possibly partial, possibly corrupt) choice and the value it
 * is being applied over, return the one valid shape:
 *  - a real planet skin with no valid match value follows the planet (old saves; one-tap choices);
 *  - an explicit valid game value is kept, so a match can diverge from the planet;
 *  - 'colour' keeps a valid game skin, otherwise null; an explicit null clears it (the picker's
 *    required second step).
 *  - invalid planet/game/background values fall back to `base`, never throw.
 * Pure: no storage, no clock, no gate.
 */
export const normaliseSkinChoice = (
  input: Partial<SkinChoice> | null | undefined,
  base: SkinChoice = DEFAULT_SKIN,
): SkinChoice => {
  const side = (
    planetValue: unknown,
    gameValue: unknown,
    basePlanet: PlanetSkin,
    baseGame: GameSkin | null,
  ): { planet: PlanetSkin; game: GameSkin | null } => {
    const p = planet(planetValue, basePlanet);
    if (p !== SKIN_COLOUR) {
      // A real planet skin is a real match skin too: a missing/invalid game value (an old save, a
      // corrupt one) follows the planet. An EXPLICIT valid game value is kept, so the match row can
      // diverge after the one-tap choice (the owner's "another one is chosen for the game only").
      return { planet: p, game: game(gameValue) ?? p };
    }
    // 'colour' is planet-only: keep the game appearance the player already has (or the one this
    // same call supplies). An EXPLICIT null clears it — that is how choosing Colour asks for a
    // fresh match skin instead of silently inheriting the previous one.
    if (gameValue === null) return { planet: p, game: null };
    return { planet: p, game: game(gameValue) ?? game(baseGame) };
  };
  const mine = side(input?.mine, input?.mineGame, base.mine, base.mineGame);
  const theirs = side(input?.theirs, input?.theirsGame, base.theirs, base.theirsGame);
  const background = BACKGROUNDS.some((b) => b.id === input?.background) ? input!.background! : base.background;
  return {
    mine: mine.planet,
    theirs: theirs.planet,
    mineGame: mine.game,
    theirsGame: theirs.game,
    background,
  };
};

/**
 * The board skin the painter must use for a seat. A 'colour' planet with no game skin chosen yet
 * resolves to the product fallback, so a half-made choice paints a real board instead of crashing.
 */
export const gameSkinFor = (choice: SkinChoice, seat: 'mine' | 'theirs'): GameSkin =>
  (seat === 'mine' ? choice.mineGame : choice.theirsGame) ?? (seat === 'mine' ? 'forest' : 'ash');

/** True while a chosen 'colour' planet still has no match skin (the picker's required second step). */
export const awaitingGameSkin = (choice: SkinChoice): boolean =>
  (choice.mine === SKIN_COLOUR && choice.mineGame === null) ||
  (choice.theirs === SKIN_COLOUR && choice.theirsGame === null);

/**
 * A guest is pinned to the product SKINS, exactly as before the unlock, but keeps the plain Colour
 * appearance: Colour is not a skin, and the twenty colours were always everyone's. The board
 * BACKGROUND is left as stored too (the owner asked for default skins only, never for the backdrop).
 * Signed-in accounts keep whatever they chose.
 */
const valid = (input: Partial<SkinChoice> | null | undefined): SkinChoice => {
  const picked = normaliseSkinChoice(input);
  return skinPickerVisible()
    ? picked
    : {
        ...picked,
        mine: picked.mine === SKIN_COLOUR ? SKIN_COLOUR : 'forest',
        theirs: picked.theirs === SKIN_COLOUR ? SKIN_COLOUR : 'ash',
        mineGame: 'forest',
        theirsGame: 'ash',
      };
};

let current: SkinChoice = DEFAULT_SKIN;
if (SKIN_SWITCH) {
  try { current = valid(JSON.parse(browserStorage()?.get(KEY) ?? 'null') as Partial<SkinChoice> | null); }
  catch { current = DEFAULT_SKIN; }
}

/**
 * Bumped by every DELIBERATE choice (a tap, and the account read that agrees with it). A server read
 * records the number it STARTED at, so an answer that was already on its way when the player chose
 * is recognisable as out of date and is dropped rather than written back (adoptServerSkin).
 */
let revision = 0;
/** The practice game on the board, by its seed; null outside practice (setPracticeOpponent). */
let practiceSeed: number | null = null;
/** The campaign level on the board, by its number; null outside the campaign (setCampaignSkins). */
let campaignNumber: number | null = null;
/** The campaign levels this player has won (main.ts provides the live record). */
let campaignClears: () => readonly string[] = () => [];

/**
 * THE SETS YOUR OWN SIDE MAY WEAR IN A MATCH (owner, 2026-12-03): Garden and Volcano from the start,
 * then each set the campaign gives you (player/opponent-skin.ts). The opponent is not limited: a
 * set you have not won yet is exactly what you see it wear.
 */
export const unlockedGameSkins = (): readonly SkinId[] => unlockedByCampaign(campaignClears());

/**
 * WHO MAY WEAR WHAT (owner, 2026-12-03: "give 2 or 3 for progression and the rest to be sold", then
 * "Ok do it"; ui/skin-ids.ts). Your own side, in a match and on the planet, may wear:
 *   - Garden and Volcano, always;
 *   - Dune, Ocean and Void once the campaign has given them (levels 30, 60, 100: on this device's
 *     record, or the server's own verified one);
 *   - Sakura, Toxic and Cap once the account owns them (GET /v1/world/skins/owned).
 * The opponent is never limited. OWNER CHANGED THE RULE: this replaces the 2026-12-03 "every player
 * owns every set on /test for now"; `setSkinsAllOwned(true)` is kept only as a switch for tests.
 */
let allOwned = false;
export const skinsAllOwned = (): boolean => allOwned;
export const setSkinsAllOwned = (on: boolean): void => {
  if (allOwned === on) return;
  allOwned = on;
  apply(); // what your side may wear changed: the board repaints at once
  announce();
};

/** What the server says this account owns, and whether it refuses other saves yet. */
let ownership: { owned: readonly string[]; enforced: boolean } | null = null;
export const setSkinOwnership = (next: { owned: readonly string[]; enforced: boolean } | null): void => {
  const was = JSON.stringify(ownership);
  ownership = next;
  if (JSON.stringify(ownership) === was) return;
  apply(); // a set you now own (or no longer) shows on your board at once
  announce();
};

/** Is this set yours? Free, earned in the campaign, or owned on the account. */
export const ownsSkin = (id: SkinId): boolean =>
  allOwned || unlockedGameSkins().includes(id) || !!ownership?.owned.includes(id);
/** Why a set is closed to you right now, or null when it is yours. */
export const skinLockFor = (id: SkinId): SkinLock | null => (ownsSkin(id) ? null : skinLockKind(id));

export const gameSkinOpen = (id: SkinId): boolean => ownsSkin(id);
/** The planet: the same sets, plus plain colour (always open). */
export const planetSkinOpen = (id: PlanetSkin): boolean => id === SKIN_COLOUR || ownsSkin(id as SkinId);

/** The name of the set you wear, for the profile: your Planet set, else the one your board wears. */
/** The set this player wears, as an id: the planet set when it is a real one, else the match set. */
export const ownSkinId = (): SkinId => {
  const planetSet = current.mine !== SKIN_COLOUR && planetSkinOpen(current.mine) ? (current.mine as SkinId) : null;
  const picked = gameSkinFor(current, 'mine');
  return planetSet ?? (gameSkinOpen(picked) ? picked : 'forest');
};

export const ownSkinName = (): string => SKIN_NAMES[ownSkinId()];

/**
 * The board's two sides, from the MATCH appearance (never the planet's 'colour').
 *
 * ONE PAINTER. Every skin is a picture set in the territory painter's own atlas (`setFaSides`), so
 * every one of the eight choices paints something real.
 *
 * CONTRAST (owner, 2026-11-20): when both seats chose the same game skin, only the opponent's
 * tiles in THIS view wear the fixed contrast partner (`resolveSeatSkins`). The stored choice is
 * never rewritten — the collision is paint-only.
 */
const sidesFor = (seed: number | null, campaign: number | null): readonly [TerritoryId, TerritoryId] => {
  // THE OPPONENT WEARS YOUR SET'S RIVAL (owner, 2026-11-24: "if i pick dungeon, offline opponent
  // will automatically use the [rival] ... offline opponent always have the opposite skin from the
  // set"). Garden<->Volcano, Ocean<->Toxic, Cap<->Sakura, Dune<->Void (ui/skin-contrast.ts).
  // A PRACTICE GAME'S OPPONENT WEARS A RANDOM SET (owner, 2026-12-03), decided by its seed
  // (ui/practice-skin.ts): never Void, never yours. Only where skins are on at all.
  // A CAMPAIGN LEVEL WEARS ITS CHAPTER'S PAIR on both sides (owner, 2026-12-03, "Your exact pairs";
  // player/opponent-skin.ts), whatever the player picked: the chapter is the costume.
  const level = campaign !== null && skinPickerVisible() ? campaignSkinsFor(campaign) : null;
  // A set not won yet stays in the picker, locked; a stored pick of one paints Garden until it is.
  const picked = gameSkinFor(current, 'mine');
  const mine = level?.mine ?? (gameSkinOpen(picked) ? picked : 'forest');
  const theirs = level?.theirs
    ?? (seed !== null && skinPickerVisible() ? practiceOpponentSkin(mine, seed) : contrastPartner(mine));
  const paint = resolveSeatSkins(mine, theirs);
  return [boardSkinFor(paint.mine, 'forest'), boardSkinFor(paint.theirs, 'ash')];
};
const apply = () => {
  setFaSides(...sidesFor(practiceSeed, campaignNumber));
  setFaBackground(current.background);
  // Skins on: the page's skins-only styles (the board's edge is the live one either way).
  if (typeof document !== 'undefined') document.documentElement?.classList?.toggle('skins-on', skinPickerVisible());
};
/**
 * The two sides the board WILL wear for a game: a practice game's seed (or null), and a campaign
 * level's number (or null). Changes nothing (the deal decodes these pictures before the board shows:
 * ui/skin-feel.ts).
 */
export const boardSidesFor = (practice: number | null, campaign: number | null = null): readonly [TerritoryId, TerritoryId] => sidesFor(practice, campaign);
apply();

/**
 * A practice game opens (its seed) or a game that is not practice does (null). The opponent's set
 * follows at once; nothing is stored, since the seed decides it again on a resume.
 */
export const setPracticeOpponent = (seed: number | null): void => {
  if (practiceSeed === seed) return;
  practiceSeed = seed;
  apply();
};

/** main.ts hands over the live campaign record once; the board and the picker read it when needed. */
export const provideCampaignClears = (read: () => readonly string[]): void => {
  campaignClears = read;
  apply();
  announce();
};

/**
 * A campaign level opens (its number, 1-100) or a game that is not campaign does (null). Both sides
 * wear the chapter's pair at once; nothing is stored and the player's own pick is untouched.
 */
export const setCampaignSkins = (levelNumber: number | null): void => {
  if (campaignNumber === levelNumber) return;
  campaignNumber = levelNumber;
  apply();
};

/**
 * ONE NOTIFICATION FOR EVERY CHANGE, whoever made it: a tap, an account read that agrees, or another
 * tab. The pane marks what it hears, so it can never show a skin the board is not wearing.
 */
type ChangeListener = () => void;
const listeners = new Set<ChangeListener>();
const announce = () => {
  for (const listener of listeners) {
    try { listener(); } catch { /* a pane repaint must never break the choice */ }
  }
};
export const onSkinChoice = (listener: ChangeListener): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const skinChoice = (): SkinChoice => current;

/** The number a read must quote back to adopt its answer (see adoptServerSkin). */
export const skinRevision = (): number => revision;

/** Store and apply a new choice; the next board set up (the next match) wears it. */
export const chooseSkin = (next: Partial<SkinChoice>): SkinChoice => {
  // A REAL SKIN IS ONE TAP FOR BOTH APPEARANCES (owner, 2026-11-20). This is the intent half of
  // the rule; `normaliseSkinChoice` is the validity half. A call that names a real planet skin and
  // NO match skin must not keep the previous match skin — unless the same call names a match skin
  // explicitly (a restore of the whole choice, or the picker's match row).
  const merged: Partial<SkinChoice> = { ...current, ...next };
  if (next.mine !== undefined && next.mineGame === undefined && isPlanetSkin(next.mine) && next.mine !== SKIN_COLOUR) merged.mineGame = next.mine;
  if (next.theirs !== undefined && next.theirsGame === undefined && isPlanetSkin(next.theirs) && next.theirs !== SKIN_COLOUR) merged.theirsGame = next.theirs;
  current = valid(merged);
  revision++;
  apply();
  try { browserStorage()?.set(KEY, JSON.stringify(current)); } catch { /* private mode: this visit only */ }
  announce();
  return current;
};

/**
 * ANOTHER TAB'S CHOICE IS THIS TAB'S CHOICE. Storage is shared but module state is not, so a second
 * tab can change the skin while this one is open; without this, this tab would keep wearing (and
 * drawing) its own old value for the rest of the visit. The browser only fires `storage` in the
 * OTHER tabs, so this never echoes a write back. Matching the exact prefixed key keeps the
 * channels apart: `main2:` and `futa05-test:` are different lines on one origin.
 */
if (SKIN_SWITCH && typeof window !== 'undefined') {
  const sharedKey = `${STORAGE_PREFIX}${KEY}`;
  window.addEventListener('storage', (event) => {
    if (event.key !== sharedKey) return;
    try { current = event.newValue === null ? DEFAULT_SKIN : valid(JSON.parse(event.newValue) as Partial<SkinChoice> | null); }
    catch { return; /* a corrupt write is not a choice */ }
    revision++;
    apply();
    announce();
  });
}

/**
 * Take the account's own saved skin (the server's `skin` column) from a read that
 * STARTED at revision `issued`, and say whether it moved the choice. Three answers are refused, each
 * deliberately:
 *  - one from a guest: the product defaults are theirs (the gate above);
 *  - one that is out of date (`issued` is older than a choice made while it was in flight), so a
 *    slow read can never undo the player's tap;
 *  - one for a player whose local choice the server cannot represent (Slab), or may not yet: a
 *    local Cap, Dune, Sakura or Void stands against an older answer from the first four sets,
 *    because until migration 0036 is deployed the server refuses to store them (docs/game/SKINS.md), and
 *    adopting its answer would silently undo the player's pick.
 */
export const adoptServerSkin = (saved: TerritoryId | null, issued: number): boolean => {
  if (!skinPickerVisible()) return false;
  if (!saved || !TERRITORY_IDS.includes(saved)) return false;
  if (issued !== revision) return false;
  // Slab is not a server value; a local new-set choice must not be overwritten by an older
  // first-four answer (see above). A new-set ANSWER is always taken: the server stored it.
  if (!(TERRITORY_IDS as readonly string[]).includes(current.mine)) return false;
  if (isNewSkinId(current.mine) && !isNewSkinId(saved)) return false;
  if (saved === current.mine) return false;
  chooseSkin({ mine: saved });
  return true;
};

/**
 * The territory set a claimed tile wears ON THE PLANET, for every viewer (web/src/sphere/ground.ts
 * reads it as `claim.skin`). Each player's land wears the skin THAT player chose, and plain colour
 * when they chose none — for the admin, a signed-in player and a signed-out visitor alike.
 *
 * The server's public `skin` field carries any of the eight sets once migration 0036 is deployed;
 * an unknown stored value paints plain colour.
 */
export const planetSkinFor = (_ownerId: string, _me: string | null, stored: TerritoryId | null | undefined): TerritoryId | null => {
  if (!stored || !TERRITORY_IDS.includes(stored)) return null;
  // Where skins are off (web/src/test-route.ts), the planet's atlas has only the four first sets
  // (ui/forestAsh.ts faPlanetAllUrl): Cap, Dune, Sakura or Void land is plain colour there, because
  // a slot past that atlas would sample outside it. With skins live every address paints all eight.
  if (isNewSkinId(stored) && !skinsOnRoute()) return null;
  return stored;
};

/**
 * The viewer's OWN land, filled from this device when the server has no choice for it yet: only for
 * a viewer who can pick, and only for a set the planet renderer can paint today. Everyone else's own
 * land is never filled with the board's default: unchosen land is plain colour.
 */
export const planetOwnSkin = (): TerritoryId | undefined => {
  if (!skinPickerVisible()) return undefined;
  const mine = current.mine;
  if (!planetSkinOpen(mine)) return undefined;
  return (TERRITORY_IDS as readonly string[]).includes(mine) ? (mine as TerritoryId) : undefined;
};

/**
 * The set one claimed tile wears on the planet. The viewer's OWN land wears the pick on this device,
 * so a tap on the planet's skin pane shows on the planet at once; every other tile follows
 * `planetSkinFor`.
 */
export const planetClaimSkin = (ownerId: string, me: string | null, stored: TerritoryId | null | undefined): TerritoryId | null => {
  const own = me !== null && ownerId === me ? planetOwnSkin() : undefined;
  return own ?? planetSkinFor(ownerId, me, stored);
};
