// THE FIRST REAL MATCH IS THE NEXT STEP. While the lessons last, LEVEL n is the lit key in PLAY. After
// the tenth nothing was lit, so a player who had just heard "you can play Futasaku" met five equal keys
// (the new player's walk, 2026-12-22; owner: "smooth the way from lesson 1 to a first real match").
// Now the light moves on: to PLAY ONLINE, and inside it to FIND OPPONENT, until this player has a
// duel. Then it goes out for good.
//
// Same light as every suggested key (`.suggest`): static, one key per screen, no words, no timer. It
// costs no request: it reads the match list the menu and the hub already fetch. An unread list lights
// nothing, so a returning player never sees it by mistake.
import type { KeyValue } from '../../../../server/src/client.js';

/** Remembered on the device: a list that later empties (old duels leave it) must not relight the key. */
export const DUEL_MET_KEY = 'severgrow.online.met.v1';
/** The ten lessons are levels 1-10: the light moves on once the next level is past them. */
export const FIRST_LEVEL_AFTER_LESSONS = 11;

export const firstDuelSuggested = (level: number, matches: number, met: boolean): boolean =>
  level >= FIRST_LEVEL_AFTER_LESSONS && matches === 0 && !met;

/** This player has a duel now. Said the moment its board opens, not when a list is next read: someone new who came by a
 *  friend's link and closed the page must find the way back to that match on the menu (../../menu/unlocks.ts). */
export const markDuelMet = (storage: KeyValue | null): void => {
  try { if (storage?.get(DUEL_MET_KEY) !== '1') storage?.set(DUEL_MET_KEY, '1'); } catch { /* blocked storage: everything is open there */ }
};

export type FirstDuelLend = {
  readonly storage: KeyValue | null;
  /** The level the PLAY entry opens. */
  readonly level: () => number;
  readonly doc?: Pick<Document, 'getElementById'>;
};

/** Returns the one call to make whenever a fresh match list has been read. */
export const mountFirstDuel = ({ storage, level, doc = document }: FirstDuelLend) => (matches: number): void => {
  let met = false;
  try {
    met = storage?.get(DUEL_MET_KEY) === '1';
  } catch { /* blocked storage: this visit's list alone decides */ }
  if (matches > 0) markDuelMet(storage);
  const on = firstDuelSuggested(level(), matches, met);
  for (const id of ['menu-online', 'online-find']) doc.getElementById(id)?.classList.toggle('suggest', on);
};
