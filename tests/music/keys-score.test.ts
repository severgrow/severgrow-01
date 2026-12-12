// THE SCORE (owner, 2026-12-12): the keys it travels through and what every voice is given to play.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bedTempo } from '../../src/studio/ambience.js';
import { LEAD } from '../../src/studio/melody.js';
import { HOME_KEY, journey, keyClasses, keyName, keyPlaces, keyScale, keySemis, sameKey, sharedClasses, tonicClass } from '../../src/music/keys.js';
import type { Key } from '../../src/music/keys.js';
import { SCORE, bedSteps, partsOf, pivot, planClip, planStream, scenes } from '../../src/music/score.js';
import type { Parts, Plan, Tone } from '../../src/music/score.js';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);
const pc = (n: number): number => ((n % 12) + 12) % 12;
const ALL_KEYS: Key[] = [-2, -1, 0, 1, 2].flatMap((fifths) => (['minor', 'major'] as const).map((mode) => ({ fifths, mode })));

describe('the keys', () => {
  it('home is the game\'s one key, note for note', () => {
    expect(keyScale(HOME_KEY)).toEqual([...LEAD.key]);
    expect(keyName(HOME_KEY)).toBe('F# minor');
    expect(keyPlaces(HOME_KEY).home).toEqual([0, 1]);
  });

  it('every key is five notes inside one octave from F#3, and step 5 is step 0 an octave up', () => {
    for (const k of ALL_KEYS) {
      const scale = keyScale(k);
      expect(scale.length).toBe(5);
      expect(new Set(scale).size).toBe(5);
      for (const s of scale) expect(s >= 0 && s < 12).toBe(true);
      expect(keySemis(k, 5)).toBe(scale[0]! + 12);
      expect(keySemis(k, 12)).toBe(scale[2]! + 24);
      const p = keyPlaces(k);
      expect(pc(scale[p.tonic]!)).toBe(tonicClass(k));
      expect(pc(scale[p.fifth]! - scale[p.tonic]!)).toBe(7);
      expect(pc(scale[p.third]! - scale[p.tonic]!)).toBe(k.mode === 'major' ? 4 : 3);
      expect(new Set([...p.home, ...p.open]).size).toBe(5);
    }
  });

  it('a fifth away, four of the five notes stay: one note turns', () => {
    for (const k of ALL_KEYS) for (const step of [-1, 1]) {
      const other: Key = { fifths: k.fifths + step, mode: 'minor' };
      if (Math.abs(other.fifths) > 2) continue;
      expect(sharedClasses(k, other).length, `${keyName(k)} -> ${keyName(other)}`).toBe(4);
    }
    expect(sharedClasses({ fifths: 0, mode: 'minor' }, { fifths: 0, mode: 'major' }).length).toBe(5);
  });

  it('the journey starts at home, moves one fifth every section, and is home at least every fourth', () => {
    for (const seed of SEEDS) {
      const keys = journey(seed, 60);
      expect(sameKey(keys[0]!, HOME_KEY)).toBe(true);
      let away = 0;
      for (let i = 1; i < keys.length; i++) {
        expect(Math.abs(keys[i]!.fifths - keys[i - 1]!.fifths), `seed ${seed} section ${i}`).toBe(1);
        expect(Math.abs(keys[i]!.fifths)).toBeLessThanOrEqual(2);
        away = sameKey(keys[i]!, HOME_KEY) ? 0 : away + 1;
        expect(away, `seed ${seed} section ${i}: sections away from home`).toBeLessThanOrEqual(5);
      }
    }
  });

  it('goes two fifths out only now and then, visits many keys, and is the same for the same seed', () => {
    const seen = new Set<string>();
    let far = 0;
    let total = 0;
    for (const seed of SEEDS) {
      const keys = journey(seed, 60);
      expect(journey(seed, 60)).toEqual(keys);
      // (a longer journey starts the same way)
      expect(journey(seed, 80).slice(0, 60)).toEqual(keys);
      for (const k of keys) {
        seen.add(keyName(k));
        total++;
        if (Math.abs(k.fifths) === 2) far++;
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(8);
    expect(far / total).toBeLessThan(0.15);
    expect(far).toBeGreaterThan(0);
    expect(new Set(SEEDS.map((s) => journey(s, 12).map(keyName).join())).size).toBeGreaterThanOrEqual(30);
  });
});

const inWindow = (list: readonly Tone[], from: number, to: number): Tone[] => list.filter((t) => t.at >= from && t.at < to);
const streamPlans = (seed: number, count: number): { plan: Plan; parts: Parts }[] => Array.from({ length: count }, (_, k) => {
  const plan = planStream(seed, k, 1);
  return { plan, parts: partsOf(plan) };
});

describe('the plan', () => {
  it('a short clip is one section at home; a long one changes key once, on a bar line, to a neighbour', () => {
    for (const seed of SEEDS.slice(0, 12)) {
      const short = planClip(10_500, seed, true);
      expect(short.sections.length).toBe(1);
      expect(sameKey(short.sections[0]!.key, HOME_KEY)).toBe(true);
      expect(short.notes).toBe(bedTempo(10_500).notes);
      const long = planClip(27_000, seed, true);
      expect(long.sections.length).toBe(2);
      expect(long.notes).toBe(bedTempo(27_000).notes);
      expect(long.sections[0]!.notes + long.sections[1]!.notes).toBe(long.notes);
      expect(long.sections[1]!.from % 2).toBe(0);
      expect(Math.abs(long.sections[1]!.key.fifths)).toBe(1);
      // a loop leads back home
      expect(sameKey(long.sections[1]!.next!, HOME_KEY)).toBe(true);
      expect(planClip(27_000, seed, false).sections[1]!.next).toBeNull();
    }
  });

  it('the endless score is sections of twelve bars, 32 seconds, each the same whenever it is asked for', () => {
    const all = planStream(77, 0, 6);
    expect(all.sections.length).toBe(6);
    expect((SCORE.sectionNotes * SCORE.noteMs) / 1000).toBeCloseTo(32, 6);
    for (let k = 0; k < 6; k++) {
      const one = planStream(77, k, 1);
      expect(one.origin).toBeCloseTo(k * 32, 6);
      expect({ ...one.sections[0]!, from: 0 }).toEqual({ ...all.sections[k]!, from: 0 });
      expect(one.sections[0]!.next).toEqual(planStream(77, k + 1, 1).sections[0]!.key);
    }
  });

  it('no scene follows itself, a breath is followed by a voice, and every scene has its turn', () => {
    const count: Record<string, number> = {};
    for (const seed of SEEDS) {
      const list = scenes(seed, 40, false);
      expect(list[0]).toBe('pad');
      for (let i = 1; i < list.length; i++) {
        expect(list[i]).not.toBe(list[i - 1]);
        const quiet = (s: string): boolean => s === 'pad' || s === 'still';
        expect(quiet(list[i]!) && quiet(list[i - 1]!)).toBe(false);
      }
      for (const s of list) count[s] = (count[s] ?? 0) + 1;
      expect(scenes(seed, 2, true).includes('still')).toBe(false);
    }
    for (const s of ['lead', 'duet', 'pluck', 'pad', 'still']) expect(count[s], s).toBeGreaterThan(40);
  });
});

describe('what the voices are given', () => {
  it('every note of every voice belongs to its section\'s key', () => {
    for (const seed of SEEDS.slice(0, 16)) for (const { plan, parts } of streamPlans(seed, 6)) {
      const key = plan.sections[0]!.key;
      const next = plan.sections[0]!.next!;
      const classes = new Set(keyClasses(key));
      const end = plan.notes * plan.noteMs;
      for (const name of ['bed', 'lead', 'pluck'] as const) for (const t of parts[name]) expect(classes.has(pc(t.semis)), `${name} ${t.semis} in ${keyName(key)}`).toBe(true);
      // (the pad's pivot chord belongs to both keys)
      for (const t of parts.pad) expect(classes.has(pc(t.semis)) && (t.at + t.ms <= end + 1 || new Set(keyClasses(next)).has(pc(t.semis)))).toBe(true);
    }
  });

  it('the bed never repeats a note, never rests twice running, and opens a first section on the home note', () => {
    for (const seed of SEEDS.slice(0, 16)) for (const { plan } of streamPlans(seed, 6)) {
      const s = plan.sections[0]!;
      const steps = bedSteps(s);
      expect(steps.length).toBe(24);
      let last = -9;
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i]!;
        expect(step >= -1 && step <= 5).toBe(true);
        if (step === -1) expect(steps[i - 1]).not.toBe(-1);
        else {
          expect(step, `seed ${seed} section ${s.index} note ${i}`).not.toBe(last);
          last = step;
        }
      }
      expect(steps.filter((x) => x >= 0).length).toBeGreaterThanOrEqual(16);
      if (s.index === 0) expect(steps[0]).toBe(keyPlaces(s.key).tonic);
    }
  });

  it('NEVER BUSY: the melody and the pluck do not speak at once, and together stay under one note a second', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      let notes = 0;
      const sections = streamPlans(seed, 8);
      for (const { plan, parts } of sections) {
        const windowMs = 8 * plan.noteMs / 2;
        for (let w = 0; w * windowMs < plan.notes * plan.noteMs; w++) {
          const lead = inWindow(parts.lead, w * windowMs, (w + 1) * windowMs).length;
          const pluck = inWindow(parts.pluck, w * windowMs, (w + 1) * windowMs).length;
          expect(lead > 0 && pluck > 0, `seed ${seed} section ${plan.sections[0]!.index} window ${w}: ${lead} lead, ${pluck} pluck`).toBe(false);
          // never more than eight notes in two bars (5.3 seconds)
          expect(lead + pluck).toBeLessThanOrEqual(8);
        }
        notes += parts.lead.length + parts.pluck.length;
        // the pad only ever holds: at most three notes at any moment, and never a fast one
        for (const t of parts.pad) {
          expect(t.ms).toBeGreaterThanOrEqual(2 * plan.noteMs - 1);
          expect(parts.pad.filter((o) => o.at < t.at + 1 && o.at + o.ms > t.at + 1).length).toBeLessThanOrEqual(3);
        }
      }
      expect(notes / (sections.length * 32), `seed ${seed}: melody notes a second`).toBeLessThan(0.75);
    }
  });

  it('each voice keeps to its own register', () => {
    for (const seed of SEEDS.slice(0, 12)) for (const { parts } of streamPlans(seed, 6)) {
      for (const t of parts.bed) expect(t.semis >= 0 && t.semis <= 14).toBe(true);
      for (const t of parts.lead) expect(t.semis >= 10 && t.semis <= 34).toBe(true);
      for (const t of parts.pluck) expect(t.semis >= 19 && t.semis <= 36).toBe(true);
      for (const t of parts.pad) expect(t.semis >= SCORE.padLow && t.semis <= SCORE.padHigh).toBe(true);
    }
  });

  it('A KEY CHANGE IS PREPARED: the last bar holds only notes the next key has, and the pad carries two of them across', () => {
    let changes = 0;
    for (const seed of SEEDS.slice(0, 20)) for (const { plan, parts } of streamPlans(seed, 6)) {
      const s = plan.sections[0]!;
      const next = new Set(keyClasses(s.next!));
      const lastBar = (s.notes - 2) * plan.noteMs;
      const end = s.notes * plan.noteMs;
      changes++;
      for (const name of ['bed', 'lead', 'pluck'] as const) for (const t of parts[name]) {
        const sounding = name === 'lead' ? t.at + t.ms > lastBar : t.at >= lastBar - plan.noteMs;
        if (sounding) expect(next.has(pc(t.semis)), `seed ${seed} section ${s.index}: ${name} plays ${t.semis} before ${keyName(s.next!)}`).toBe(true);
      }
      const held = parts.pad.filter((t) => t.at < end && t.at + t.ms > end + 1);
      expect(held.length).toBe(2);
      for (const t of held) {
        expect(t.at).toBeCloseTo(lastBar, 3);
        expect(t.ms).toBeCloseTo(4 * plan.noteMs, 3);
        expect(next.has(pc(t.semis)) && new Set(keyClasses(s.key)).has(pc(t.semis))).toBe(true);
      }
      expect(pivot(s.key, s.next!).length).toBe(2);
      // and the section after begins on notes the old key had
      const after = planStream(seed, s.index + 1, 1);
      const old = new Set(keyClasses(s.key));
      for (const t of partsOf(after).bed.filter((b) => b.at < 2 * after.noteMs)) expect(old.has(pc(t.semis))).toBe(true);
    }
    expect(changes).toBe(120);
  });

  it('THE SIGNATURE opens the music: four notes on the pluck, home, up a fourth, the third, the fifth', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const { plan, parts } = streamPlans(seed, 1)[0]!;
      expect(plan.sections[0]!.signature).toBe(true);
      const first = parts.pluck.slice(0, 4);
      expect(first.map((t) => t.semis)).toEqual([24, 29, 27, 31]);
      // on its own rhythm, in the second pair of bars (the pad opens alone)
      const slot = plan.noteMs / 4;
      expect(first.map((t) => Math.round((t.at - 16 * slot) / slot))).toEqual([1, 3, 6, 9]);
    }
    // in a clip, one in about four that has the pluck
    const signed = SEEDS.filter((seed) => planClip(12_000, seed, true).sections[0]!.signature).length;
    expect(signed).toBeGreaterThan(3);
    expect(signed).toBeLessThan(20);
  });

  it('is different for every seed and the same for the same seed', () => {
    const lines = new Set<string>();
    for (const seed of SEEDS) {
      const a = partsOf(planStream(seed, 1, 2));
      expect(partsOf(planStream(seed, 1, 2))).toEqual(a);
      lines.add(JSON.stringify([a.bed.map((t) => t.semis), a.lead.map((t) => [Math.round(t.at), t.semis]), a.pluck.map((t) => [Math.round(t.at), t.semis])]));
    }
    expect(lines.size).toBe(SEEDS.length);
  });

  it('a clip gets a whole small piece: a bed, and at least one voice over it', () => {
    for (const seed of SEEDS.slice(0, 20)) for (const ms of [8_000, 10_500, 16_000, 27_000]) {
      const plan = planClip(ms, seed, true);
      const parts = partsOf(plan);
      expect(parts.bed.length).toBeGreaterThanOrEqual(3);
      expect(parts.lead.length + parts.pluck.length + parts.pad.length, `seed ${seed} ${ms} ms ${plan.sections.map((s) => s.scene).join()}`).toBeGreaterThan(0);
      for (const list of Object.values(parts)) for (const t of list) expect(t.at >= 0 && t.at < ms).toBe(true);
    }
  });
});

describe('src/music is pure', () => {
  it('touches no clock, no randomness and no I/O', () => {
    const SRC = new URL('../../src/music/', import.meta.url);
    const files = readdirSync(SRC).filter((n) => n.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const name of files) {
      const source = readFileSync(new URL(name, SRC), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const banned of ['Math.random', 'Date.now', 'new Date', 'performance.', 'setTimeout', 'setInterval', 'fetch(', "from 'node:", 'localStorage', 'document.', 'window.']) expect(source.includes(banned), `${name} uses ${banned}`).toBe(false);
      expect(/from '\.\.\/\.\.\/web\//.test(source), `${name} imports the web app`).toBe(false);
    }
  });
});
