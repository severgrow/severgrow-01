// CONTENT STUDIO — the make-clips settings: what the page remembers and the presets kept by name
// (owner, 2026-12-09: "make the menu more flexible and more customisable"). Pure: the page reads and
// writes the stored copy (web/src/studio/store.ts) and passes it through here, so a broken or old copy
// can never reach the clip builder. Nothing here changes how a clip is built.
import { FORMATS, FORMAT_INFO } from './script.js';
import type { FormatId } from './script.js';
import { SPEEDS } from './speed.js';

export const COUNTS = [1, 3, 5, 7, 10, 14] as const;
export const MOVES = ['any', '1', '2', '3'] as const;
export const DIFFICULTIES = ['any', 'easy', 'medium', 'hard'] as const;
export const MAX_PRESETS = 8;
export const PRESET_NAME_MAX = 24;

export type StudioPrefs = {
  format: FormatId | 'week';
  count: number;
  moves: (typeof MOVES)[number];
  difficulty: (typeof DIFFICULTIES)[number];
  speed: number;
  fps: 30 | 60;
  /** The quiet background notes under every clip. */
  bed: boolean;
  /** A quiet melody over those notes, composed afresh for each clip (owner, 2026-12-11). Off until switched on. */
  melody: boolean;
  /**
   * THE FULL MUSIC (owner, 2026-12-12): the score of src/music: the bed, the melody, a pad and a
   * pluck taking turns, a key change in the longer clips, and a record's crackle and wobble over
   * all of it. It takes the place of the two above. Off until switched on.
   */
  score: boolean;
  /** Won games first: their clips end on the planet. */
  won: boolean;
  exciting: boolean;
  /** Every third clip wears an earned set. */
  sets: boolean;
};
export type Preset = { name: string; prefs: StudioPrefs };
export type PrefsBook = { last: StudioPrefs; presets: Preset[] };

export const WEEK_NAME = 'A week (sensible mix)';

/** The page as it always opened. `setsLive` is SETS_LIVE (src/studio/sets.ts). */
export const defaultPrefs = (setsLive: boolean): StudioPrefs => ({
  format: 'week', count: 7, moves: 'any', difficulty: 'any', speed: 1, fps: 30, bed: true, melody: false, score: false, won: false, exciting: true, sets: setsLive,
});
export const emptyBook = (setsLive: boolean): PrefsBook => ({ last: defaultPrefs(setsLive), presets: [] });

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const oneOf = <T>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** One stored set of settings, field by field: anything unknown takes the default. */
export const parsePrefs = (raw: unknown, setsLive: boolean): StudioPrefs => {
  const d = defaultPrefs(setsLive);
  const r = record(raw);
  if (!r) return d;
  return {
    format: oneOf<StudioPrefs['format']>(['week', ...FORMATS], r.format, d.format),
    count: oneOf<number>(COUNTS, r.count, d.count),
    moves: oneOf(MOVES, r.moves, d.moves),
    difficulty: oneOf(DIFFICULTIES, r.difficulty, d.difficulty),
    speed: oneOf<number>(SPEEDS.map((s) => s.value), r.speed, d.speed),
    fps: oneOf<30 | 60>([30, 60], r.fps, d.fps),
    bed: flag(r.bed, d.bed),
    melody: flag(r.melody, d.melody),
    score: flag(r.score, d.score),
    won: flag(r.won, d.won),
    exciting: flag(r.exciting, d.exciting),
    sets: flag(r.sets, d.sets),
  };
};

const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ').slice(0, PRESET_NAME_MAX);

export const parseBook = (raw: unknown, setsLive: boolean): PrefsBook => {
  const r = record(raw);
  if (!r) return emptyBook(setsLive);
  const presets: Preset[] = [];
  if (Array.isArray(r.presets)) {
    for (const p of r.presets) {
      const pr = record(p);
      const name = typeof pr?.name === 'string' ? cleanName(pr.name) : '';
      if (!name || presets.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
      presets.push({ name, prefs: parsePrefs(pr?.prefs, setsLive) });
      if (presets.length >= MAX_PRESETS) break;
    }
  }
  return { last: parsePrefs(r.last, setsLive), presets };
};

export const withLast = (book: PrefsBook, last: StudioPrefs): PrefsBook => ({ ...book, last: { ...last } });

/** Keep these settings under a name: newest first, one per name (any case), at most MAX_PRESETS. */
export const savePreset = (book: PrefsBook, name: string, prefs: StudioPrefs): PrefsBook => {
  const clean = cleanName(name);
  if (!clean) return book;
  const rest = book.presets.filter((p) => p.name.toLowerCase() !== clean.toLowerCase());
  return { ...book, presets: [{ name: clean, prefs: { ...prefs } }, ...rest].slice(0, MAX_PRESETS) };
};

export const removePreset = (book: PrefsBook, name: string): PrefsBook => ({
  ...book, presets: book.presets.filter((p) => p.name.toLowerCase() !== cleanName(name).toLowerCase()),
});

export const formatName = (format: StudioPrefs['format']): string => (format === 'week' ? WEEK_NAME : FORMAT_INFO[format].name);

/** One line a stranger can read: what this set of settings makes. */
export const describePrefs = (p: StudioPrefs): string => {
  const parts = [`${p.count} clip${p.count === 1 ? '' : 's'}`, formatName(p.format)];
  if (p.format === 'week' && p.moves !== 'any') parts.push(`${p.moves} move${p.moves === '1' ? '' : 's'} each`);
  if (p.difficulty !== 'any' && p.format !== 'week') parts.push(`${p.difficulty} only`);
  if (p.won) parts.push('won games first');
  if (p.exciting) parts.push('exciting moves only');
  if (p.speed !== 1) parts.push(SPEEDS.find((s) => s.value === p.speed)!.name);
  if (p.fps === 60) parts.push('60 fps');
  if (p.score) parts.push('full music');
  else if (p.melody) parts.push('with melody');
  return parts.join(' · ');
};

/** Starting recipes for someone who has never used the studio. Kept to real formats and plain words. */
export const STARTERS: readonly Preset[] = Object.freeze([
  { name: 'A week of posts', prefs: { ...defaultPrefs(true), format: 'week', count: 7 } },
  { name: 'Big moments', prefs: { ...defaultPrefs(true), format: 'flip', count: 3, won: true } },
  { name: 'Spot the move', prefs: { ...defaultPrefs(true), format: 'spot', count: 5 } },
  { name: 'Whole stories', prefs: { ...defaultPrefs(true), format: 'saga', count: 1, won: true } },
] satisfies Preset[]);

// ---- A RECIPE IN A LINK (owner, 2026-12-09, idea 6) ------------------------------------------------
// `?make=flip&n=3&won=1`: what to make and how many always, then only what differs from the page as
// it first opens. Read field by field like a stored copy: a wrong value takes the default.
const KEYS = ['make', 'n', 'moves', 'level', 'speed', 'fps', 'notes', 'melody', 'score', 'won', 'exciting', 'sets'] as const;
const bit = (on: boolean): string => (on ? '1' : '0');
const valuesOf = (p: StudioPrefs): Record<(typeof KEYS)[number], string> => ({
  make: p.format, n: String(p.count), moves: p.moves, level: p.difficulty, speed: String(p.speed), fps: String(p.fps),
  notes: bit(p.bed), melody: bit(p.melody), score: bit(p.score), won: bit(p.won), exciting: bit(p.exciting), sets: bit(p.sets),
});

/** The query part of a recipe link (no "?"). */
export const recipeQuery = (p: StudioPrefs): string => {
  const mine = valuesOf(p);
  const base = valuesOf(defaultPrefs(true));
  return KEYS.filter((k) => k === 'make' || k === 'n' || mine[k] !== base[k]).map((k) => `${k}=${encodeURIComponent(mine[k])}`).join('&');
};

/** The recipe a page address carries, or null when it carries none (no `make`). */
export const recipeFromQuery = (search: string, setsLive: boolean): StudioPrefs | null => {
  const q = new URLSearchParams(search);
  if (!q.has('make')) return null;
  const flagOf = (k: string): boolean | undefined => (q.get(k) === '1' ? true : q.get(k) === '0' ? false : undefined);
  return parsePrefs({
    format: q.get('make'),
    count: Number(q.get('n')),
    moves: q.get('moves'),
    difficulty: q.get('level'),
    speed: Number(q.get('speed')),
    fps: Number(q.get('fps')),
    bed: flagOf('notes'),
    melody: flagOf('melody'),
    score: flagOf('score'),
    won: flagOf('won'),
    exciting: flagOf('exciting'),
    sets: flagOf('sets'),
  }, setsLive);
};

/** `?show` (or `show=1`) opens the showcase reel. */
export const wantsShowcase = (search: string): boolean => {
  const q = new URLSearchParams(search);
  return q.has('show') && q.get('show') !== '0';
};
