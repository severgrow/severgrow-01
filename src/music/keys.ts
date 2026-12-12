// THE SCORE — the keys the music travels through.
//
// Owner, 2026-12-12: "once in 30s or so the key changes".
//
// The game has one key: F sharp minor pentatonic (F# A B C# E), the notes its glass taps play. The
// score starts there and keeps coming back, and in between it moves to that key's neighbours: the
// keys a fifth up or down, which share four of its five notes, so a change is one note turning,
// never a lurch. Each key can be heard dark (minor: its home is the low note) or bright (major: the
// same five notes, home a third higher). Two fifths away is as far as it ever goes.
//
// A key is written as its five notes in semitones above F#3 (the bed's root), rising, all inside
// one octave from that root: so every key sits in the same register, and a note two keys share is
// the very same pitch in both.
//
// Pure and deterministic.

export type Mode = 'minor' | 'major';
export type Key = { /** Fifths above home (F sharp): -2 .. 2. */ fifths: number; mode: Mode };

export const HOME_KEY: Key = Object.freeze({ fifths: 0, mode: 'minor' as Mode });
/** The furthest the music goes from home, in fifths. */
export const FARTHEST = 2;

const MINOR: readonly number[] = [0, 3, 5, 7, 10];
const NAMES: readonly string[] = ['F#', 'G', 'G#', 'A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F'];
const pc = (n: number): number => ((n % 12) + 12) % 12;

/** The key's five notes as pitch classes (semitones above F sharp, 0..11). */
export const keyClasses = (k: Key): number[] => MINOR.map((s) => pc(7 * k.fifths + s));
/** Its home note, as a pitch class. */
export const tonicClass = (k: Key): number => pc(7 * k.fifths + (k.mode === 'major' ? 3 : 0));
export const keyName = (k: Key): string => `${NAMES[tonicClass(k)]!}${k.mode === 'minor' ? ' minor' : ' major'}`;
export const sameKey = (a: Key, b: Key): boolean => a.fifths === b.fifths && a.mode === b.mode;

/** The key's five notes in semitones above F#3, rising, inside the octave from F#3. */
export const keyScale = (k: Key): number[] => keyClasses(k).sort((a, b) => a - b);

/** Semitones above F#3 of scale step `n` of the key (step 5 is step 0 an octave up). */
export const keySemis = (k: Key, n: number): number => {
  const scale = keyScale(k);
  const i = Math.round(n);
  return 12 * Math.floor(i / 5) + scale[((i % 5) + 5) % 5]!;
};

/**
 * The places in the scale (0..4) where a phrase may come to rest: `home` is the key's home note and
 * its third; `open` the others, the fifth first.
 */
export const keyPlaces = (k: Key): { tonic: number; third: number; fifth: number; home: number[]; open: number[] } => {
  const scale = keyScale(k);
  const t = tonicClass(k);
  const at = (semis: number): number => scale.indexOf(pc(t + semis));
  const tonic = at(0);
  const third = at(k.mode === 'major' ? 4 : 3);
  const fifth = at(7);
  const rest = [0, 1, 2, 3, 4].filter((i) => i !== tonic && i !== third && i !== fifth);
  return { tonic, third, fifth, home: [tonic, third], open: [fifth, ...rest] };
};

/** The notes two keys share, as pitch classes. */
export const sharedClasses = (a: Key, b: Key): number[] => {
  const other = new Set(keyClasses(b));
  return keyClasses(a).filter((c) => other.has(c));
};

/** A small repeatable random source (the same one the melody uses). */
export const rng = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Mix a seed with a number into another seed. */
export const reseed = (seed: number, n: number): number => {
  let h = (seed ^ Math.imul((n | 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return (h ^ (h >>> 15)) >>> 0;
};

/**
 * THE JOURNEY: the key of every section, `count` of them, from a seed. It starts at home; every
 * section it moves one fifth (one note turns); it is home again at least every fourth section; it
 * does not rock back and forth between the same two keys; two fifths out is rare and is always
 * followed by a step back.
 */
export const journey = (seed: number, count: number): Key[] => {
  const rand = rng(reseed(seed, 0x4b455953));
  const out: Key[] = [];
  let cur: Key = HOME_KEY;
  let away = 0;
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      out.push(cur);
      continue;
    }
    const options: { key: Key; w: number }[] = [];
    for (const step of [-1, 1]) {
      const fifths = cur.fifths + step;
      if (Math.abs(fifths) > FARTHEST) continue;
      for (const mode of ['minor', 'major'] as const) {
        const key: Key = { fifths, mode };
        const home = sameKey(key, HOME_KEY);
        let w = fifths === 0 ? (mode === 'minor' ? 1 : 0.5) : Math.abs(fifths) === 1 ? (mode === 'minor' ? 0.8 : 0.7) : 0.22;
        // not back to where it was two sections ago, unless that is home
        const before = out[i - 2];
        if (!home && before && sameKey(before, key)) w *= 0.3;
        // too long away: home, if it is one step from here; else at least toward it
        if (away >= 3) w = home ? 1000 : Math.abs(fifths) < Math.abs(cur.fifths) ? w : 0;
        options.push({ key, w });
      }
    }
    let sum = 0;
    for (const o of options) sum += o.w;
    let x = rand() * sum;
    let chosen = options[options.length - 1]!.key;
    for (const o of options) {
      x -= o.w;
      if (x < 0) {
        chosen = o.key;
        break;
      }
    }
    cur = chosen;
    away = sameKey(cur, HOME_KEY) ? 0 : away + 1;
    out.push(cur);
  }
  return out;
};
