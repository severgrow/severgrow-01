// PLAYFUL SOUND (owner, 2026-12-02: "make the bloom sounds more unpredictable: 50% of times how it
// is, but 50% the notes are randomised so they're creating different melodies ... find another 3
// tricks how to make the whole sound system a bit more creative and fun").
//
// Pure and deterministic: what plays is decided by the game itself (its seed, the turn, who moved),
// never by a dice roll of the browser's. To the player it is a surprise; a replay still sounds like the game did.
// Every result is a step of the key (0-8: the nine notes of a note set, ui/recorded.ts), so whatever
// is chosen here is always in tune with everything else.

/** The highest step of a note set. */
const TOP = 8;

const hash = (text: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
};
/** A small seeded generator (mulberry32): the same key always gives the same run of numbers. */
const dice = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** What makes one Bloom itself: the match, the turn, who played it and how many tiles. */
export const melodyKey = (seed: number, turn: number, player: number, tiles: number): string => `${seed}:${turn}:${player}:${tiles}`;

/**
 * A BLOOM'S TUNE: one step of the key per tile. Half of all Blooms climb the key as they always did
 * (0, 1, 2 ...). The other half play a tune of their own: a short walk through the key that never
 * repeats a note and always ends on its highest one, so the ring that follows resolves upward.
 */
export const bloomMelody = (tiles: number, key: string): number[] => {
  const n = Math.max(1, Math.floor(tiles));
  const ladder = Array.from({ length: n }, (_, i) => Math.min(TOP, i));
  if (n < 3) return ladder;
  const roll = dice(hash(key));
  if (roll() < 0.5) return ladder;
  // the moves a tune may make from one note to the next: steps and small leaps, down as often as up
  const MOVES = [-3, -2, -2, -1, -1, 1, 1, 2, 2, 3];
  // it opens in the middle of the key, so it has room to fall as well as rise
  const tune: number[] = [1 + Math.floor(roll() * 5)];
  for (let i = 1; i < n - 1; i++) {
    const prev = tune[i - 1]!;
    let next = prev;
    for (let tries = 0; tries < 8 && (next === prev || next < 0 || next > TOP - 1); tries++) next = prev + MOVES[Math.floor(roll() * MOVES.length)]!;
    if (next === prev || next < 0 || next > TOP - 1) next = prev < TOP - 1 ? prev + 1 : prev - 1;
    tune.push(next);
  }
  // the last note is the highest: one or two steps above everything before it
  tune.push(Math.min(TOP, Math.max(...tune) + 1 + Math.floor(roll() * 2)));
  // a walk that happens to be the plain ladder would not be a surprise: turn its opening round
  if (tune.join() === ladder.join()) [tune[0], tune[1]] = [tune[1]!, tune[0]!];
  return tune;
};

/**
 * A COUNT IS A LITTLE FIGURE (Seeds counted up): two notes up, one back, climbing (0 2 1 3 2 4 ...),
 * so a payout sounds like a tune being played rather than a ladder being climbed.
 */
export const countFigure = (i: number): number => {
  const k = Math.max(0, Math.floor(i));
  return Math.min(TOP, k % 2 === 0 ? k / 2 : (k + 3) / 2);
};

/**
 * A GOLD HEX answers with one of three small figures, in turn: one tap, two rising notes, three
 * rising notes. `down` is how many notes below the top one; `delay` is seconds after the first.
 */
export const goldFigure = (turn: number): { down: number; delay: number }[] => {
  const shapes: { down: number; delay: number }[][] = [
    [{ down: 0, delay: 0 }],
    [{ down: 2, delay: 0 }, { down: 0, delay: 0.085 }],
    [{ down: 3, delay: 0 }, { down: 1, delay: 0.075 }, { down: 0, delay: 0.15 }],
  ];
  return shapes[((Math.floor(turn) % 3) + 3) % 3]!;
};
