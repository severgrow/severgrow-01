// MODES OPEN AS YOU PLAY (owner, 2026-12-27: "plan how face down and ranked would be unlocked gradually ...
// Game should look very simple to start with, easy to learn and depth should be added as people go").
//
//   a new device      PLAY, and PLAY starts game 1. Nothing else to choose.
//   after level 3     Practice and Play online
//   after level 10    The Planet (level 10 is what pays the first Seeds)
//   after level 20    Face Down
//   5 online games    Ranked (docs/RANKED.md)
//
// NOBODY LOSES ANYTHING: a device that had ever played before this existed keeps every mode, for good
// (`veteran`, decided once and remembered). A signed-in account opens the menu too, and its levels count
// as much as this device's. A mode that is not open yet is simply not there: no padlocks, no greyed keys,
// one quiet line that names the next one.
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
export const RANKED_AFTER_DUELS = 5;

export const modeOpen = (mode: Mode, f: UnlockFacts): boolean => {
  if (mode === 'ranked') return f.duels >= RANKED_AFTER_DUELS;
  if (f.veteran) return true;
  if (mode === 'face-down') return f.level >= OPENS_AT_LEVEL['face-down'];
  if (f.account || (f.metOnline && mode !== 'planet')) return true;
  return f.level >= OPENS_AT_LEVEL[mode];
};

/** PLAY has only one thing behind it: it starts the level itself, with no menu in between. */
export const playGoesStraightIn = (f: UnlockFacts): boolean => !modeOpen('practice', f) && !modeOpen('online', f);

/** The next mode a level will open, and which level. Null once the levels have opened everything. */
export const nextByLevel = (f: UnlockFacts, offered: (mode: Mode) => boolean = () => true): { mode: Mode; level: number } | null => {
  for (const mode of ['practice', 'planet', 'face-down'] as const) {
    if (offered(mode) && !modeOpen(mode, f)) return { mode, level: OPENS_AT_LEVEL[mode] };
  }
  return null;
};

/** What winning this level has just opened (never for a veteran: it was open already). */
export const openedBy = (level: number, f: UnlockFacts): Mode[] =>
  f.veteran || f.account ? [] : (Object.keys(OPENS_AT_LEVEL) as (keyof typeof OPENS_AT_LEVEL)[]).filter((m) => OPENS_AT_LEVEL[m] === level);
