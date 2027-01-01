// MODES OPEN AS YOU PLAY (owner, 2026-12-27: "plan how face down and ranked would be unlocked gradually ...
// Game should look very simple to start with, easy to learn and depth should be added as people go").
//
//   a new device      PLAY, and PLAY starts game 1. Nothing else to choose.
//   after level 3     Practice and Play online
//   after level 10    The Planet (level 10 is what pays the first Seeds)
//   after level 20    Face Down
//   5 online games    Ranked (docs/game/RANKED.md)
//
// NOBODY LOSES ANYTHING: a device that had ever played before this existed keeps every mode, for good
// (`veteran`, decided once and remembered). A signed-in account opens the menu too, and its levels count
// as much as this device's. A mode that is not open yet is simply not there: no padlocks, no greyed keys,
// and nothing that says it will come (owner, 2026-12-27: "player shouldn't see it until reaching that
// level"). The win that opens one says so.
//
// THE NEW START (owner, 2026-12-31, NEW_START_LIVE; docs/game/FIRST-GAMES.md) changes two things: Play online
// opens after level 10, the Planet after level 5 (owner, same day: "i think the planet should unlock by level 5 ... show the
// depth early to get hooked on but without being too noisy"), and once level 1 is won Practice and Play online are on the menu SHUT: dark keys that say
// "Finish level 3" / "Finish level 10" when tapped (menu/shut-door.ts). Whoever had Play online before this keeps it. Everything later still simply appears.
//
// Pure: facts in, answers out. web/src/menu/unlocks.ts reads the device and paints the menu.

export type Mode = 'practice' | 'online' | 'planet' | 'face-down' | 'ranked';

export type UnlockFacts = {
  /** This device had played before modes opened gradually. */
  veteran: boolean;
  /** Signed in with an account (not a guest). */
  account: boolean;
  /** The furthest level won, on this device or on the account. */
  level: number;
  /** Online games finished. */
  duels: number;
  /** This player has had an online game (an invite link counts). */
  metOnline: boolean;
};

export const OPENS_AT_LEVEL = Object.freeze({ practice: 3, online: 3, planet: 10, 'face-down': 20 } as const);
/** The new start's doors. */
export const NEW_START_DOORS = Object.freeze({ practice: 3, online: 10, planet: 5, 'face-down': 20 } as const);
type Doors = Readonly<Record<keyof typeof OPENS_AT_LEVEL, number>>;
export const RANKED_AFTER_DUELS = 5;

export const modeOpen = (mode: Mode, f: UnlockFacts, doors: Doors = OPENS_AT_LEVEL): boolean => {
  if (mode === 'ranked') return f.duels >= RANKED_AFTER_DUELS;
  if (f.veteran) return true;
  if (mode === 'face-down') return f.level >= doors['face-down'];
  if (f.account || (f.metOnline && mode !== 'planet')) return true;
  return f.level >= doors[mode];
};

/** PLAY has only one thing behind it: it starts the level itself, with no menu in between. */
export const playGoesStraightIn = (f: UnlockFacts): boolean => !modeOpen('practice', f) && !modeOpen('online', f);

/** The new start: the level whose win opens this key, while it is on the menu shut; null when it is open, or not there yet. */
export const shutUntil = (mode: 'practice' | 'online', f: UnlockFacts): number | null =>
  f.level < 1 || modeOpen(mode, f, NEW_START_DOORS) ? null : NEW_START_DOORS[mode];

/** What winning this level has just opened: never a mode this player already had (a veteran, an account, a friend's link). */
export const openedBy = (level: number, f: UnlockFacts, doors: Doors = OPENS_AT_LEVEL): Mode[] =>
  (Object.keys(doors) as (keyof Doors)[]).filter((m) => doors[m] === level && !modeOpen(m, { ...f, level: level - 1 }, doors));
