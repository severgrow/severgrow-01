// CHAPTERS: KEY AREAS AND MOODS (owner, 2026-12-13: "The music engine sounds good, but it's still
// repetitive, find ways how to always keep it fresh - maybe every 2 mins it changes key? And we have
// few keys that work for Futasaku? ... so it does not always sound the same. Still cheap to run tho,
// generative, random, changing moods a bit more than now tho").
//
// The game's music used to keep to the taps' five notes for a whole sitting. It is now written in
// chapters of four sections (a little over two minutes): every chapter moves the key one fifth,
// between the three key areas that work with the game's sounds, and has a mood of its own.
import { describe, expect, it } from 'vitest';
import { CHAPTER_SECTIONS, GAME_AREAS, HOME_KEY, TAPS, areas, journey, keyClasses, keyName, sameKey, sharedClasses, tapRubs } from '../../src/music/keys.js';
import { MOODS, MOOD_NAMES, SCORE, bedSteps, moods, partsOf, planClip, planStream, scenes } from '../../src/music/score.js';
import type { Mood, Parts, Plan } from '../../src/music/score.js';
import { GAME, renderParts, streamSection } from '../../src/music/render.js';
import { integratedLufs } from '../../src/studio/loudness.js';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);
const pc = (n: number): number => ((n % 12) + 12) % 12;
const section = (seed: number, i: number): { plan: Plan; parts: Parts } => {
  const plan = planStream(seed, i, 1, 'game');
  return { plan, parts: partsOf(plan) };
};

describe('a chapter is about two minutes', () => {
  it('four sections of 32 seconds', () => {
    expect(CHAPTER_SECTIONS).toBe(4);
    expect((CHAPTER_SECTIONS * SCORE.sectionNotes * SCORE.noteMs) / 1000).toBeCloseTo(128, 3);
  });
});

describe('the keys that work for FUTASAKU', () => {
  it('home, one fifth down and two fifths down: F# A B C# E, B D E F# A, E G A B D', () => {
    expect([...GAME_AREAS]).toEqual([0, -1, -2]);
    const names = (fifths: number): string => keyClasses({ fifths, mode: 'minor' }).map((c) => ['F#', 'G', 'G#', 'A', 'A#', 'B', 'C', 'C#', 'D', 'D#', 'E', 'F'][c]!).sort().join(' ');
    expect(names(0)).toBe('A B C# E F#');
    expect(names(-1)).toBe('A B D E F#');
    expect(names(-2)).toBe('A B D E G');
  });
  it('THE RULE: in none of them does a note of the music lie a semitone below a note the taps play', () => {
    expect([...TAPS]).toEqual([0, 3, 5, 7, 10]);
    for (const fifths of GAME_AREAS) expect(tapRubs(fifths), `area ${fifths}`).toEqual([]);
    // and that rule is what keeps the music off the sharp side and from going further down
    expect(tapRubs(1)).toEqual([3]); // G sharp under the taps' A
    expect(tapRubs(2).length).toBeGreaterThan(0);
    expect(tapRubs(-3)).toEqual([7]); // C under the taps' C sharp
  });
  it('the three areas and the taps together are the seven notes of ONE scale (D major), so nothing can turn sour', () => {
    // (pitch classes above F sharp: D 8, E 10, F# 0, G 1, A 3, B 5, C# 7)
    const all = new Set<number>(TAPS);
    for (const fifths of GAME_AREAS) for (const c of keyClasses({ fifths, mode: 'minor' })) all.add(c);
    expect([...all].sort((x, y) => x - y)).toEqual([0, 1, 3, 5, 7, 8, 10]);
    // one more step either way leaves it
    for (const fifths of [1, -3]) expect(keyClasses({ fifths, mode: 'minor' }).every((c) => all.has(c))).toBe(false);
  });
});

describe('the journey of the game\'s music', () => {
  it('EVERY CHAPTER THE KEY MOVES: one fifth, never staying, home first and again at least every fourth chapter', () => {
    const visited = new Set<number>();
    for (const seed of SEEDS) {
      const a = areas(seed, 30);
      expect(a[0]).toBe(0);
      let away = 0;
      for (let i = 0; i < a.length; i++) {
        expect(GAME_AREAS).toContain(a[i]);
        visited.add(a[i]!);
        if (i > 0) expect(Math.abs(a[i]! - a[i - 1]!), `seed ${seed} chapter ${i}`).toBe(1);
        away = a[i] === 0 ? 0 : away + 1;
        expect(away).toBeLessThanOrEqual(3);
      }
      expect(areas(seed, 30)).toEqual(a);
    }
    expect([...visited].sort((x, y) => x - y)).toEqual([-2, -1, 0]);
    // the far area is the rarer one
    const far = SEEDS.reduce((n, seed) => n + areas(seed, 30).filter((x) => x === -2).length, 0);
    expect(far / (SEEDS.length * 30)).toBeGreaterThan(0.06);
    expect(far / (SEEDS.length * 30)).toBeLessThan(0.2);
  });
  it('a chapter is one key area; inside it every section is another home of the same five notes', () => {
    const names = new Set<string>();
    for (const seed of SEEDS) {
      const keys = journey(seed, 48, { stay: true });
      const a = areas(seed, 12);
      expect(sameKey(keys[0]!, HOME_KEY)).toBe(true);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        expect(k.fifths, `seed ${seed} section ${i}`).toBe(a[Math.floor(i / CHAPTER_SECTIONS)]);
        names.add(keyName(k));
        if (i > 0) expect(sameKey(k, keys[i - 1]!), `seed ${seed} section ${i} stays in ${keyName(k)}`).toBe(false);
        // a chapter opens by naming its key: the home chapter on F sharp minor, the others on a home with a third
        if (i % CHAPTER_SECTIONS === 0) expect(k.fifths === 0 ? k.mode === 'minor' : k.mode === 'minor' || k.mode === 'major', `seed ${seed} section ${i} opens on ${keyName(k)}`).toBe(true);
      }
      expect(journey(seed, 48, { stay: true })).toEqual(keys);
    }
    // fifteen homes in all: five for each area
    expect(names.size).toBe(15);
    for (const name of ['F# minor', 'A major', 'B minor', 'D major', 'E minor', 'G major']) expect(names.has(name), name).toBe(true);
  });
  it('every voice plays only the five notes of its section\'s key, always', () => {
    for (const seed of SEEDS.slice(0, 20)) for (let i = 0; i < 20; i++) {
      const { plan, parts } = section(seed, i);
      const key = new Set(keyClasses(plan.sections[0]!.key));
      for (const name of ['bed', 'lead', 'pluck', 'arp'] as const) for (const t of parts[name]) expect(key.has(pc(t.semis)), `seed ${seed} section ${i}: ${name} plays ${t.semis} in ${keyName(plan.sections[0]!.key)}`).toBe(true);
      // (the pad also holds the pivot into the next key, which both keys have)
      const next = plan.sections[0]!.next!;
      const both = new Set([...key, ...keyClasses(next)]);
      for (const t of parts.pad) expect(both.has(pc(t.semis))).toBe(true);
    }
  });
  it('A NEW CHAPTER IS PREPARED like every key change: the bed leaves and arrives on notes both keys have', () => {
    let seen = 0;
    for (const seed of SEEDS.slice(0, 20)) for (let c = 1; c < 6; c++) {
      const last = planStream(seed, c * CHAPTER_SECTIONS - 1, 1, 'game').sections[0]!;
      const first = planStream(seed, c * CHAPTER_SECTIONS, 1, 'game').sections[0]!;
      expect(last.key.fifths).not.toBe(first.key.fifths);
      const common = new Set(sharedClasses(last.key, first.key));
      expect(common.size).toBe(4);
      const scaleOf = (s: typeof last): number[] => keyClasses(s.key).sort((x, y) => x - y);
      const out = bedSteps(last);
      for (const step of out.slice(-3)) if (step >= 0) expect(common.has(scaleOf(last)[step % 5]!), `seed ${seed} chapter ${c}: leaves on a note the new key lacks`).toBe(true);
      const into = bedSteps(first);
      for (const step of into.slice(0, 2)) if (step >= 0) expect(common.has(scaleOf(first)[step % 5]!), `seed ${seed} chapter ${c}: arrives on a note the old key lacks`).toBe(true);
      seen++;
    }
    expect(seen).toBe(100);
  });
  it('the first chapter is the music as it was, and clips and the full score are untouched', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      for (let i = 0; i < CHAPTER_SECTIONS; i++) {
        const s = planStream(seed, i, 1, 'game').sections[0]!;
        expect(s.key.fifths).toBe(0);
        expect(s.mood).toBe('drift');
      }
      for (let i = 0; i < 12; i++) expect(planStream(seed, i, 1, 'full').sections[0]!.mood).toBe('drift');
      for (const s of planClip(24_000, seed, true).sections) expect(s.mood).toBe('drift');
    }
  });
});

describe('moods', () => {
  it('five of them; drift is the music as written', () => {
    expect([...MOOD_NAMES]).toEqual(['drift', 'mist', 'rain', 'song', 'night']);
    const d = MOODS.drift;
    expect(Object.values(d.scenes).every((x) => x === 1)).toBe(true);
    expect([d.arp, d.lead, d.pluckLevel, d.pad, d.room]).toEqual([1, 1, 1, 1, 1]);
    expect(d.lowpassHz).toBe(GAME.lowpassHz);
    expect(d.bedRest).toBe(0.1);
    expect(d.leadRests).toBe(1);
  });
  it('EVERY CHAPTER ANOTHER MOOD: drift first, never the same twice running, nor the one before last', () => {
    const count: Record<string, number> = {};
    for (const seed of SEEDS) {
      const m = moods(seed, 30);
      expect(m[0]).toBe('drift');
      for (let i = 0; i < m.length; i++) {
        count[m[i]!] = (count[m[i]!] ?? 0) + 1;
        if (i > 0) expect(m[i]).not.toBe(m[i - 1]);
        if (i > 1) expect(m[i]).not.toBe(m[i - 2]);
      }
      expect(moods(seed, 30)).toEqual(m);
      for (let i = 0; i < 24; i++) expect(planStream(seed, i, 1, 'game').sections[0]!.mood).toBe(m[Math.floor(i / CHAPTER_SECTIONS)]);
    }
    // each is heard about as often as the others
    for (const name of MOOD_NAMES) expect(count[name]! / (SEEDS.length * 30), name).toBeGreaterThan(0.14);
  });
  it('a mood stays inside the game\'s limits: never louder in front than a fifth more, never brighter than 6 kHz', () => {
    for (const name of MOOD_NAMES) {
      const m = MOODS[name];
      for (const x of [m.lead, m.pluckLevel, m.pad, m.room]) {
        expect(x).toBeGreaterThanOrEqual(0.8);
        expect(x).toBeLessThanOrEqual(1.3);
      }
      expect(m.lead * GAME.lead).toBeLessThan(0.9);
      expect(m.pluckLevel * GAME.pluck).toBeLessThan(0.9);
      expect(m.lowpassHz).toBeLessThanOrEqual(6000);
      expect(m.lowpassHz).toBeGreaterThanOrEqual(3400);
      expect(m.bedRest).toBeLessThanOrEqual(0.35);
    }
  });
  it('THEY ARE HEARD IN WHAT IS WRITTEN: who speaks, how often the arp comes, how much the bed rests', () => {
    const tally: Record<Mood, { sections: number; held: number; lead: number; pluck: number; arps: number; bedNotes: number; spoken: number }> = Object.fromEntries(MOOD_NAMES.map((m) => [m, { sections: 0, held: 0, lead: 0, pluck: 0, arps: 0, bedNotes: 0, spoken: 0 }])) as never;
    for (const seed of SEEDS) for (let i = 0; i < 40; i++) {
      const { plan, parts } = section(seed, i);
      const s = plan.sections[0]!;
      const t = tally[s.mood];
      t.sections++;
      if (s.scene === 'pad' || s.scene === 'still') t.held++;
      if (s.scene === 'lead' || s.scene === 'duet') t.lead++;
      if (s.scene === 'pluck' || s.scene === 'duet') t.pluck++;
      if (s.arp) t.arps++;
      t.bedNotes += parts.bed.length;
      t.spoken += parts.lead.length + parts.pluck.length + parts.arp.length;
    }
    const share = (m: Mood, k: 'held' | 'lead' | 'pluck' | 'arps'): number => tally[m][k] / tally[m].sections;
    for (const m of MOOD_NAMES) expect(tally[m].sections, m).toBeGreaterThan(150);
    // mist and night hold chords; song sings; rain plucks and has the arps
    expect(share('mist', 'held')).toBeGreaterThan(share('drift', 'held') + 0.06);
    expect(share('night', 'held')).toBeGreaterThan(share('drift', 'held') + 0.06);
    expect(share('song', 'lead')).toBeGreaterThan(share('drift', 'lead') + 0.12);
    expect(share('rain', 'pluck')).toBeGreaterThan(share('drift', 'pluck') + 0.12);
    expect(share('rain', 'arps')).toBeGreaterThan(share('drift', 'arps') * 1.4);
    expect(share('mist', 'arps')).toBeLessThan(share('drift', 'arps'));
    // the bed breathes more in the quiet moods
    const bed = (m: Mood): number => tally[m].bedNotes / tally[m].sections;
    expect(bed('night')).toBeLessThan(bed('drift') - 1.5);
    expect(bed('mist')).toBeLessThan(bed('drift') - 0.6);
    // NEVER BUSY, whatever the mood: under 0.6 of a note a second while it lasts, under half over all
    let all = 0;
    let secs = 0;
    for (const m of MOOD_NAMES) {
      expect(tally[m].spoken / (tally[m].sections * 32), m).toBeLessThan(0.6);
      all += tally[m].spoken;
      secs += tally[m].sections * 32;
    }
    expect(all / secs).toBeLessThan(0.5);
    // night says the least
    expect(tally.night.spoken / tally.night.sections).toBeLessThan(tally.drift.spoken / tally.drift.sections);
  });
  it('the scenes still never follow themselves, and a breath is still followed by a voice', () => {
    for (const seed of SEEDS) {
      const kinds = scenes(seed, 60, false, 'game');
      for (let i = 1; i < kinds.length; i++) {
        expect(kinds[i]).not.toBe(kinds[i - 1]);
        const held = (x: string): boolean => x === 'pad' || x === 'still';
        expect(held(kinds[i]!) && held(kinds[i - 1]!)).toBe(false);
      }
    }
  });
  it('THEY ARE HEARD IN HOW IT IS PLAYED: the same notes are darker and further in mist than in rain, and no mood is much louder', () => {
    const SR = 24_000;
    const seed = 20261212;
    const plan = planStream(seed, 1, 1, 'game');
    const parts = partsOf(plan);
    const as = (mood: Mood): [Float32Array, Float32Array] => renderParts(parts, { ...plan, sections: plan.sections.map((s) => ({ ...s, mood })) }, SR, { seed, vinyl: false });
    /** How much of the sound is above about 4.5 kHz, in dB against the whole (a steep split: two filters in a row). */
    const top = (x: Float32Array): number => {
      const w = (2 * Math.PI * 4500) / SR;
      const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      const b = [(1 + cos) / 2 / a0, -(1 + cos) / a0, (1 + cos) / 2 / a0];
      const a = [(-2 * cos) / a0, (1 - alpha) / a0];
      const pass = (input: Float32Array): Float32Array => {
        const out = new Float32Array(input.length);
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < input.length; i++) {
          const y = b[0]! * input[i]! + b[1]! * x1 + b[2]! * x2 - a[0]! * y1 - a[1]! * y2;
          x2 = x1; x1 = input[i]!; y2 = y1; y1 = y;
          out[i] = y;
        }
        return out;
      };
      const high = pass(pass(x));
      let hi = 0;
      let all = 0;
      for (let i = 0; i < x.length; i++) {
        hi += high[i]! * high[i]!;
        all += x[i]! * x[i]!;
      }
      return 10 * Math.log10(hi / all + 1e-20);
    };
    const drift = as('drift');
    const mist = as('mist');
    const rain = as('rain');
    const night = as('night');
    expect(top(rain[0]) - top(mist[0])).toBeGreaterThan(1.5);
    expect(top(drift[0]) - top(night[0])).toBeGreaterThan(1.5);
    const level = integratedLufs(drift, SR);
    for (const played of [mist, rain, night, as('song')]) expect(Math.abs(integratedLufs(played, SR) - level)).toBeLessThan(2);
    // and the first chapter is exactly the music as it was played before moods
    expect(streamSection(seed, 1, SR, { vinyl: false, style: 'game' }).channels[0].subarray(0, 32 * SR)).toEqual(drift[0].subarray(0, 32 * SR));
  }, 180_000);
});
