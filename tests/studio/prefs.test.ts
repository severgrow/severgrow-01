// THE STUDIO REMEMBERS HOW YOU LIKE IT (owner, 2026-12-09: "make the menu more flexible and more
// customisable"). The make-clips settings survive a reload, and a set of them can be kept under a
// name (a preset) and brought back with one tap. Nothing here changes how a clip is built.
import { describe, expect, it } from 'vitest';
import { FORMATS } from '../../src/studio/script.js';
import { SPEEDS } from '../../src/studio/speed.js';
import {
  COUNTS, MAX_PRESETS, PRESET_NAME_MAX, STARTERS, defaultPrefs, describePrefs, emptyBook, parseBook, recipeFromQuery, recipeQuery, removePreset, savePreset, wantsShowcase, withLast,
} from '../../src/studio/prefs.js';

describe('studio settings: what is remembered', () => {
  it('starts from the page as it always opened: a week of 7, exciting moves only, background notes on', () => {
    const p = defaultPrefs(true);
    // (the melody, added 2026-12-11, is off until the owner switches it on)
    // (and so is the full music, added 2026-12-12: one more switch, the page still opens as it did)
    expect(p).toEqual({ format: 'week', count: 7, moves: 'any', difficulty: 'any', speed: 1, fps: 30, bed: true, melody: false, score: false, won: false, exciting: true, sets: true });
    expect(defaultPrefs(false).sets).toBe(false);
  });

  it('reads back exactly what was saved', () => {
    const last = { ...defaultPrefs(true), format: 'spot' as const, count: 3, difficulty: 'hard' as const, speed: 1.25, fps: 60 as const, won: true };
    const book = savePreset(withLast(emptyBook(true), last), 'Hard Spots', last);
    expect(parseBook(JSON.parse(JSON.stringify(book)), true)).toEqual(book);
  });

  it('never trusts the stored copy: anything unknown falls back to the default, field by field', () => {
    const book = parseBook({ last: { format: 'nope', count: 999, moves: '7', difficulty: 'insane', speed: 9, fps: 24, bed: 'yes', won: 1, exciting: null, sets: true, extra: 1 }, presets: 'x' }, false);
    expect(book.last).toEqual({ ...defaultPrefs(false), sets: true });
    expect(book.presets).toEqual([]);
    for (const junk of [null, undefined, 42, 'text', [], { last: [] }]) expect(parseBook(junk, true)).toEqual(emptyBook(true));
  });

  it('offers only choices the page really has', () => {
    expect(COUNTS).toEqual([1, 3, 5, 7, 10, 14]);
    for (const f of FORMATS) expect(parseBook({ last: { format: f } }, true).last.format).toBe(f);
    for (const s of SPEEDS) expect(parseBook({ last: { speed: s.value } }, true).last.speed).toBe(s.value);
  });
});

describe('studio presets', () => {
  const a = { ...defaultPrefs(true), format: 'flip' as const, count: 3 };
  const b = { ...defaultPrefs(true), format: 'story' as const, count: 1 };

  it('keeps the newest first and replaces one of the same name (any case)', () => {
    let book = savePreset(emptyBook(true), 'Big moments', a);
    book = savePreset(book, 'Stories', b);
    expect(book.presets.map((p) => p.name)).toEqual(['Stories', 'Big moments']);
    book = savePreset(book, '  big MOMENTS ', b);
    expect(book.presets.map((p) => p.name)).toEqual(['big MOMENTS', 'Stories']);
    expect(book.presets[0]!.prefs).toEqual(b);
  });

  it('holds a few, with short names, and ignores an empty name', () => {
    let book = emptyBook(true);
    for (let i = 0; i < MAX_PRESETS + 3; i++) book = savePreset(book, `Preset ${i}`, a);
    expect(book.presets).toHaveLength(MAX_PRESETS);
    expect(book.presets[0]!.name).toBe(`Preset ${MAX_PRESETS + 2}`);
    expect(savePreset(emptyBook(true), '   ', a).presets).toEqual([]);
    expect(savePreset(emptyBook(true), 'x'.repeat(80), a).presets[0]!.name).toHaveLength(PRESET_NAME_MAX);
  });

  it('removes one by name and leaves the rest', () => {
    const book = savePreset(savePreset(emptyBook(true), 'One', a), 'Two', b);
    expect(removePreset(book, 'one').presets.map((p) => p.name)).toEqual(['Two']);
  });

  it('describes a preset in a stranger\'s words', () => {
    expect(describePrefs(defaultPrefs(true))).toBe('7 clips · A week (sensible mix) · exciting moves only');
    expect(describePrefs({ ...a, exciting: false, won: true, speed: 1.25 })).toBe('3 clips · Satisfying Flip · won games first · Faster (1.25×)');
    expect(describePrefs({ ...b })).toBe('1 clip · Two Turns · exciting moves only');
  });

  it('comes with a few starting recipes for someone who has never used the studio', () => {
    expect(STARTERS.length).toBeGreaterThanOrEqual(3);
    for (const s of STARTERS) {
      expect(parseBook({ last: s.prefs }, true).last).toEqual(s.prefs);
      expect(s.name.length).toBeLessThanOrEqual(PRESET_NAME_MAX);
      expect(s.name).not.toMatch(/puzzle/i);
    }
  });
});

// A RECIPE IN A LINK (owner, 2026-12-09, idea 6: "shareable recipe links"): the make-clips settings
// ride on the page's address, so one link opens the studio set up exactly so, on any device.
describe('studio recipe links', () => {
  it('remembers the melody switch, says so in the one-line summary, and carries it in a recipe link (owner, 2026-12-11)', () => {
    const withMelody = { ...defaultPrefs(true), melody: true };
    expect(parseBook(JSON.parse(JSON.stringify(withLast(emptyBook(true), withMelody))), true).last.melody).toBe(true);
    // a copy stored before the switch existed opens with it off
    const { melody: _gone, ...old } = defaultPrefs(true);
    expect(parseBook({ last: old, presets: [] }, true).last.melody).toBe(false);
    expect(parseBook({ last: { ...old, melody: 'yes' }, presets: [] }, true).last.melody).toBe(false);
    expect(describePrefs(withMelody)).toContain('with melody');
    expect(describePrefs(defaultPrefs(true))).not.toContain('melody');
    expect(recipeQuery(withMelody)).toBe('make=week&n=7&melody=1');
    expect(recipeFromQuery('?make=week&n=7&melody=1', true)).toEqual(withMelody);
    expect(recipeFromQuery('?make=week&n=7', true)?.melody).toBe(false);
  });

  it('remembers the full-music switch, says so in the summary, and carries it in a recipe link (owner, 2026-12-12)', () => {
    const withScore = { ...defaultPrefs(true), score: true };
    expect(parseBook(JSON.parse(JSON.stringify(withLast(emptyBook(true), withScore))), true).last.score).toBe(true);
    // a copy stored before the switch existed opens with it off
    const { score: _gone, ...old } = defaultPrefs(true);
    expect(parseBook({ last: old, presets: [] }, true).last.score).toBe(false);
    expect(parseBook({ last: { ...old, score: 1 }, presets: [] }, true).last.score).toBe(false);
    expect(describePrefs(withScore)).toContain('full music');
    // (it takes the melody's place, so the line says one or the other)
    expect(describePrefs({ ...withScore, melody: true })).not.toContain('with melody');
    expect(describePrefs(defaultPrefs(true))).not.toContain('music');
    expect(recipeQuery(withScore)).toBe('make=week&n=7&score=1');
    expect(recipeFromQuery('?make=week&n=7&score=1', true)).toEqual(withScore);
    expect(recipeFromQuery('?make=week&n=7', true)?.score).toBe(false);
  });

  const flip = { ...defaultPrefs(true), format: 'flip' as const, count: 3, won: true, speed: 1.25 };

  it('writes a short, readable query: what to make and how many, then only what differs', () => {
    expect(recipeQuery(defaultPrefs(true))).toBe('make=week&n=7');
    expect(recipeQuery(flip)).toBe('make=flip&n=3&speed=1.25&won=1');
    expect(recipeQuery({ ...defaultPrefs(true), exciting: false, bed: false, sets: false, fps: 60, moves: '2' })).toBe('make=week&n=7&moves=2&fps=60&notes=0&exciting=0&sets=0');
  });

  it('reads back exactly what was written, for every choice the page has', () => {
    for (const p of [defaultPrefs(true), flip, { ...defaultPrefs(true), format: 'spot' as const, count: 14, difficulty: 'hard' as const, fps: 60 as const, bed: false, exciting: false, sets: false }]) {
      expect(recipeFromQuery(`?${recipeQuery(p)}`, true)).toEqual(p);
    }
    for (const f of FORMATS) expect(recipeFromQuery(`make=${f}`, true)?.format).toBe(f);
  });

  it('is only a recipe when it says what to make; anything unknown takes the default, field by field', () => {
    expect(recipeFromQuery('', true)).toBeNull();
    expect(recipeFromQuery('?show', true)).toBeNull();
    expect(recipeFromQuery('?from=tiktok', true)).toBeNull();
    expect(recipeFromQuery('?make=puzzle&n=999&speed=9&fps=24&won=yes&level=insane', false)).toEqual(defaultPrefs(false));
    expect(recipeFromQuery('?make=comeback&exciting=0', false)).toEqual({ ...defaultPrefs(false), format: 'comeback', exciting: false });
  });

  it('can ask for the showcase', () => {
    expect(wantsShowcase('?show')).toBe(true);
    expect(wantsShowcase('?make=flip&show=1')).toBe(true);
    expect(wantsShowcase('?make=flip')).toBe(false);
    expect(wantsShowcase('?show=0')).toBe(false);
  });
});
