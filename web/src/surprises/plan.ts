// SMALL SURPRISES: which, when and how, pure (owner, 2026-12-31: "suprpisinf with some mini random things around that
// rise curiosity ... screen glitch, dot character in kanji showing somewhere on screen but not too often - some live
// effects that connect to music generator and current Melodies"). docs/game/FIRST-GAMES.md has the rules.
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';

export type Surprise = 'sky' | 'hum' | 'slip';

/** A fixed number for a match and a question about it: the same match always surprises the same way. */
const roll = (seed: number, ask: number): number => {
  let h = Math.imul(seed ^ Math.imul(ask + 1, 0x9e3779b1), 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
};

/**
 * What happens as my `turn`-th turn of this match opens. The first games have theirs at a set moment, so everybody
 * meets them once, on a turn when no words are up (first-games/words.ts); after that about one match in three writes in the sky, one in three hums, one in three is quiet.
 */
export const atTurn = (o: { seed: number; level: number; turn: number; left: number }): Surprise | null => {
  if (o.level === 1) return o.turn === 1 ? 'sky' : null;
  if (o.level === 2) return o.turn === 3 ? 'hum' : null;
  if (o.level === 3) return null;
  if (o.left <= 6 || o.turn !== 3 + (roll(o.seed, 1) % 4)) return null;
  return (['sky', 'hum', null] as const)[roll(o.seed, 2) % 3]!;
};

/** The picture slips: the first time something of yours is lost, in game 2; when the first Blast lands, in game 3; later a big Cut does it, one in eight. */
export const atCut = (o: { seed: number; level: number; turn: number; tiles: number; mine: boolean }): Surprise | null => {
  if (o.level === 2) return o.mine ? 'slip' : null;
  if (o.level === 3) return o.mine ? null : 'slip';
  return o.level !== 1 && o.tiles >= 6 && roll(o.seed, 100 + o.turn) % 8 === 0 ? 'slip' : null;
};

/** 16 by 16 dots, four hex digits a row (Unifont's own bitmaps): sprout, flower, forest, fire, star, wind, mountain, root, moon, stone. */
export const KANJI: readonly (readonly [char: string, rows: string])[] = Object.freeze([
  ['芽', '042004207ffe042004203ffe081008107fff0050009003100c10701000700000'],
  ['花', '041004107fff04100410044008400846187828404840084008410841083f0000'],
  ['森', '008000801ffc01c002a00490188c080808087f7f08081c1c2a2a494908080000'],
  ['火', '0080008108810882088210841088214001400220021004080804100260010000'],
  ['星', '00000ff808080ff8080808080ff808800ffc108020800ff8008000807fff0000'],
  ['風', '00003ff8200820e82f0821082fe8292829282fe82108212441f55e1500020000'],
  ['山', '00800080008000800080208220822082208220822082208220823ffe00000000'],
  ['根', '100011fc11047d0411fc1104390435fc3521512251141118110811e417030000'],
  ['月', '000007f804080408040807f804080408040807f8040808080808100820380000'],
  ['石', '00007ffe020002000400040008001ffc2804480408040804080408040ffc0000'],
] as const);
/** The first game writes "sprout"; after that any of them. */
export const kanjiFor = (seed: number, level = 0): readonly [string, string] => KANJI[level === 1 ? 0 : roll(seed, 3) % KANJI.length]!;

export type Dot = { x: number; y: number };
/** The dots in the order a hand would reach them: from the top left, each time to the nearest one not written yet. */
export const traced = (rows: string): Dot[] => {
  const left: Dot[] = [];
  for (let y = 0; y < 16; y++) {
    const bits = parseInt(rows.slice(y * 4, y * 4 + 4), 16);
    for (let x = 0; x < 16; x++) if (bits & (1 << (15 - x))) left.push({ x, y });
  }
  const out: Dot[] = [];
  let at: Dot = { x: 0, y: 0 };
  while (left.length) {
    let best = 0, far = Infinity;
    left.forEach((d, i) => { const f = (d.x - at.x) ** 2 + (d.y - at.y) ** 2 * 1.1; if (f < far) { far = f; best = i; } });
    at = left.splice(best, 1)[0]!;
    out.push(at);
  }
  return out;
};
/** ...in `n` strokes of about the same length, one for each note. */
export const strokes = (rows: string, n: number): Dot[][] => {
  const dots = traced(rows);
  return Array.from({ length: n }, (_, i) => dots.slice(Math.round((i * dots.length) / n), Math.round(((i + 1) * dots.length) / n)));
};

/** The way over my own land from home to its farthest tile, home first. */
export const landWalk = (home: string, mine: ReadonlySet<string>, most = 8): string[] => {
  const back = new Map<string, string | null>([[home, null]]), queue = [home];
  for (let i = 0; i < queue.length; i++) for (const n of allNeighbors(parseKey(queue[i]!))) {
    const key = coordKey(n);
    if (mine.has(key) && !back.has(key)) { back.set(key, queue[i]!); queue.push(key); }
  }
  const way: string[] = [];
  for (let at: string | null | undefined = queue.at(-1); at; at = back.get(at)) way.unshift(at);
  return way.slice(0, most);
};

export const BEAT = Object.freeze({ /** Without music, a beat of its own, s. */ gap: .34, /** Nothing blinks faster than this, s. */ least: .2, /** A tune this sparse is not waited for, s. */ longest: 6.5 });
/** When each of `n` steps happens, seconds from now: on the melody's next notes, or on a calm beat without them. */
export const onTheBeat = (notes: readonly number[] | null, n: number): number[] => {
  const out: number[] = [];
  for (const at of notes ?? []) if (out.length < n && at >= .15 && at <= BEAT.longest && at - (out.at(-1) ?? -1) >= BEAT.least) out.push(at);
  while (out.length < n) out.push((out.at(-1) ?? .15) + BEAT.gap);
  return out;
};
