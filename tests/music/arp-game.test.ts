// THE ARP, THE IN-GAME MODE AND FRESHNESS (owner, 2026-12-12: "Include very occasional arp very
// tasteful all rhythmical in jazzy way almost ... Make sure it never/rarely repeats, keeps it fresh,
// / have slightly different mode for music in game, leaving space for fx sounds and going very well
// with it. The music shouldn't be too loud too, background.")
import { describe, expect, it } from 'vitest';
import { CHAPTER_SECTIONS, GAME_AREAS, HOME_KEY, MODES, journey, keyChord, keyClasses, keyName, keyPlaces, sameKey, tonicClass } from '../../src/music/keys.js';
import { ARP_CELLS, SCORE, arpFigure, arps, partsOf, planClip, planStream, scenes } from '../../src/music/score.js';
import type { Parts, Plan, Style, Tone } from '../../src/music/score.js';
import { GAME, LEVELS, MIX, renderParts, streamSection } from '../../src/music/render.js';
import { integratedLufs } from '../../src/studio/loudness.js';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);
const pc = (n: number): number => ((n % 12) + 12) % 12;
const sections = (seed: number, count: number, style: Style): { plan: Plan; parts: Parts }[] =>
  Array.from({ length: count }, (_, i) => {
    const plan = planStream(seed, i, 1, style);
    return { plan, parts: partsOf(plan) };
  });
const line = (tones: readonly Tone[]): string => tones.map((t) => `${Math.round(t.at)}:${t.semis}`).join(',');
/** The taps' five notes (F# A B C# E), as semitones above F#. */
const TAPS = new Set([0, 3, 5, 7, 10]);

describe('the arp', () => {
  it('is occasional: about one section in six, never the first, never a breath, never two running', () => {
    let have = 0;
    let all = 0;
    for (const style of ['full', 'game'] as const) for (const seed of SEEDS) {
      const kinds = scenes(seed, 40, false, style);
      const list = arps(seed, kinds);
      expect(list[0]).toBeNull();
      for (let i = 0; i < list.length; i++) {
        all++;
        const a = list[i];
        if (!a) continue;
        have++;
        expect(kinds[i]).not.toBe('still');
        expect(list[i - 1]).toBeNull();
        // in the middle of its section: after the first two pairs of bars, and never in the last pair
        expect(a.window).toBeGreaterThanOrEqual(2);
        expect(a.windows === 1 || a.windows === 2).toBe(true);
        expect(a.window + a.windows).toBeLessThanOrEqual(5);
      }
    }
    expect(have / all).toBeGreaterThan(0.1);
    expect(have / all).toBeLessThan(0.24);
  });

  it('takes the place of the melody and the pluck, never plays on top of them, and stays inside its bars', () => {
    let seen = 0;
    for (const style of ['full', 'game'] as const) for (const seed of SEEDS.slice(0, 24)) for (const { plan, parts } of sections(seed, 14, style)) {
      const s = plan.sections[0]!;
      if (!s.arp) {
        expect(parts.arp).toEqual([]);
        continue;
      }
      seen++;
      const windowMs = 4 * plan.noteMs;
      const from = s.arp.window * windowMs;
      const to = (s.arp.window + s.arp.windows) * windowMs;
      for (const name of ['lead', 'pluck'] as const) for (const t of parts[name]) expect(t.at + 1 < from || t.at >= to - 1, `seed ${seed} section ${s.index}: ${name} at ${t.at} inside the arp`).toBe(true);
      expect(parts.arp.length).toBeGreaterThanOrEqual(5 * s.arp.windows);
      // NEVER BUSY holds for it too: at most ten notes in two bars (5.3 seconds)
      for (let w = s.arp.window; w < s.arp.window + s.arp.windows; w++) expect(parts.arp.filter((t) => t.at >= w * windowMs - 6 && t.at < (w + 1) * windowMs - 6).length).toBeLessThanOrEqual(10);
      for (const t of parts.arp) {
        expect(t.at >= from - 6 && t.at + 1 < to).toBe(true);
        expect(new Set(keyClasses(s.key)).has(pc(t.semis)), `arp ${t.semis} in ${keyName(s.key)}`).toBe(true);
        // its own register: from the top of the bed to the top of the pluck
        expect(t.semis >= 7 && t.semis <= 37, `arp register ${t.semis}`).toBe(true);
        // on the quiet side
        expect(t.vel).toBeLessThanOrEqual(0.62);
      }
      // the last beat of its last bar is left to the echo
      const last = parts.arp[parts.arp.length - 1]!;
      expect(last.at).toBeLessThan(to - plan.noteMs / 2 + 1);
      expect(last.ms).toBe(900);
    }
    expect(seen).toBeGreaterThan(60);
  });

  it('is rhythm first: off the beat as often as on it, the off-beats late (swing) and louder, no bar repeating the bar before', () => {
    let on = 0;
    let off = 0;
    let loudOff = 0;
    let loudOn = 0;
    const rhythms = new Set<string>();
    for (const seed of SEEDS) for (const key of MODES.map((mode) => ({ fifths: 0, mode }))) {
      const figure = arpFigure(seed, key, 4);
      const bars = [0, 1, 2, 3].map((b) => figure.filter((n) => Math.floor(n.slot / 8) === b).map((n) => n.slot % 8).join(''));
      rhythms.add(bars.join('|'));
      // (the last bar is cut before its last beat, so compare whole bars only)
      for (let b = 1; b < 3; b++) expect(bars[b]).not.toBe(bars[b - 1]);
      for (const n of figure) {
        expect(n.slot >= 0 && n.slot < 30).toBe(true);
        if (n.slot % 2 === 1) {
          off++;
          loudOff += n.vel;
        } else {
          on++;
          loudOn += n.vel;
        }
      }
      // it moves by step through a stack of every other note of the key: fourths and thirds
      for (let i = 1; i < figure.length - 1; i++) expect(Math.abs(figure[i]!.step - figure[i - 1]!.step) % 2).toBe(0);
      // and comes to rest on a note of the key's chord
      const places = keyPlaces(key);
      expect([places.tonic, places.third, places.fifth]).toContain(((figure[figure.length - 1]!.step % 5) + 5) % 5);
      expect(figure[figure.length - 1]!.last).toBe(true);
    }
    expect(off / (on + off)).toBeGreaterThan(0.42);
    expect(loudOff / off).toBeGreaterThan(loudOn / on);
    // (the rhythm is the seed's, whatever the key)
    expect(rhythms.size).toBeGreaterThanOrEqual(38);
    // every written bar has air in it and leans off the beat
    for (const cell of ARP_CELLS) {
      expect(cell.length >= 3 && cell.length <= 5).toBe(true);
      expect(cell.some((x) => x % 2 === 1)).toBe(true);
    }
    // the swing is in the written notes: an off-beat note falls late by its share of an eighth
    const { plan, parts } = sections(SEEDS[0]!, 40, 'full').find((x) => x.plan.sections[0]!.arp)!;
    const slotMs = plan.noteMs / 4;
    const s = plan.sections[0]!;
    const figure = arpFigure(s.seed, s.key, s.arp!.windows * 2);
    expect(parts.arp.length).toBe(figure.length);
    figure.forEach((n, i) => {
      const straight = (s.arp!.window * 16 + n.slot) * slotMs;
      const late = parts.arp[i]!.at - straight;
      if (n.slot % 2 === 1) expect(Math.abs(late - SCORE.arpSwing * slotMs)).toBeLessThanOrEqual(6);
      else expect(Math.abs(late)).toBeLessThanOrEqual(6);
    });
    expect(SCORE.arpSwing).toBeGreaterThan(0.15);
    expect(SCORE.arpSwing).toBeLessThan(0.34);
  });

  it('a clip has one only when it has room: one key, three pairs of bars, about one clip in five', () => {
    let have = 0;
    for (const seed of SEEDS) {
      expect(planClip(8_000, seed, true).sections[0]!.arp).toBeNull();
      const long = planClip(27_000, seed, true);
      for (const s of long.sections) expect(s.arp).toBeNull();
      const mid = planClip(17_000, seed, true);
      expect(mid.sections.length).toBe(1);
      if (mid.sections[0]!.arp) {
        have++;
        expect(mid.sections[0]!.arp).toEqual({ window: 1, windows: 1 });
      }
    }
    expect(have).toBeGreaterThan(2);
    expect(have).toBeLessThan(16);
  });
});

describe('the in-game mode', () => {
  // REWRITTEN 2026-12-13 (owner: "it's still repetitive ... maybe every 2 mins it changes key? And we
  // have few keys that work for Futasaku?"). These two used to pin "the taps' five notes, always" and
  // "fifths 0, home at least every fourth section". The music now moves by chapters between three key
  // areas (tests/music/chapters.test.ts); what is kept is what the old rule was FOR: nothing the
  // music plays can rub against a tap.
  it('plays only the five notes of its chapter\'s key, in every voice, and none of them rubs against a tap', () => {
    for (const seed of SEEDS.slice(0, 24)) for (const { plan, parts } of sections(seed, 12, 'game')) {
      expect(plan.style).toBe('game');
      const s = plan.sections[0]!;
      expect(GAME_AREAS).toContain(s.key.fifths);
      // the first chapter is the music as it was: the taps' own five notes
      if (s.index < CHAPTER_SECTIONS) expect(s.key.fifths).toBe(0);
      const own = new Set(keyClasses(s.key));
      const withNext = new Set([...own, ...keyClasses(s.next ?? s.key)]);
      for (const name of ['bed', 'lead', 'pad', 'pluck', 'arp'] as const) for (const t of parts[name]) {
        const where = `seed ${seed} section ${s.index}: ${name} plays ${t.semis}`;
        // (the pad also holds the note that leads into the next key, which both keys have)
        expect((name === 'pad' ? withNext : own).has(pc(t.semis)), where).toBe(true);
        if (s.key.fifths === 0 && (s.next ?? s.key).fifths === 0) expect(TAPS.has(pc(t.semis)), where).toBe(true);
        // never the note a semitone under a tap: the one clash a tap cannot sit on
        expect(TAPS.has(pc(t.semis + 1)), `${where}, a semitone under a tap`).toBe(false);
      }
    }
  });

  it('moves between the five homes of its chapter\'s notes: a new one every section, all five visited', () => {
    const names = new Set<string>();
    for (const seed of SEEDS) {
      const keys = journey(seed, 40, { stay: true });
      expect(sameKey(keys[0]!, HOME_KEY)).toBe(true);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]!;
        expect(GAME_AREAS).toContain(k.fifths);
        if (i < CHAPTER_SECTIONS) expect(k.fifths).toBe(0);
        if (k.fifths === 0) names.add(keyName(k));
        if (i > 0) expect(sameKey(k, keys[i - 1]!), `seed ${seed} section ${i} stays in ${keyName(k)}`).toBe(false);
        // the key area only changes where a chapter begins
        if (i % CHAPTER_SECTIONS !== 0) expect(k.fifths).toBe(keys[i - 1]!.fifths);
      }
      expect(journey(seed, 40, { stay: true })).toEqual(keys);
    }
    expect([...names].sort()).toEqual(['A major', 'B suspended', 'C# dusk', 'E open', 'F# minor']);
    // each home is the same five notes heard from a different one of them
    for (const mode of MODES) {
      const k = { fifths: 0, mode };
      expect(new Set(keyClasses(k))).toEqual(TAPS);
      const chord = keyChord(k);
      expect(TAPS.has(chord.tonic) && TAPS.has(chord.fifth) && (chord.third === null || TAPS.has(chord.third))).toBe(true);
      expect(chord.tonic).toBe(tonicClass(k));
    }
  });

  it('the pad names the home: a section of held chords opens on its home note and the note that holds it up', () => {
    let seen = 0;
    for (const seed of SEEDS.slice(0, 16)) for (const { plan, parts } of sections(seed, 10, 'game')) {
      const s = plan.sections[0]!;
      if (s.scene !== 'pad' && s.scene !== 'still') continue;
      seen++;
      const firstAt = Math.min(...parts.pad.map((t) => t.at));
      const first = parts.pad.filter((t) => t.at === firstAt).map((t) => pc(t.semis)).sort((a, b) => a - b);
      const chord = keyChord(s.key);
      expect(first, `seed ${seed} section ${s.index} ${keyName(s.key)}`).toEqual([chord.tonic, chord.fifth].sort((a, b) => a - b));
      // the home note is never more than a fifth or a fourth below its partner: no thirds named as homes
      expect([5, 7]).toContain(pc(chord.fifth - chord.tonic));
    }
    expect(seen).toBeGreaterThan(40);
  });

  it('LEAVES SPACE: fewer notes than the full score, the melody resting a third of its section, more held chords and breath', () => {
    let full = 0;
    let game = 0;
    const count = (style: Style, scene: string): number => SEEDS.reduce((a, seed) => a + scenes(seed, 40, false, style).filter((x) => x === scene).length, 0);
    for (const seed of SEEDS.slice(0, 20)) {
      for (const { parts } of sections(seed, 12, 'full')) full += parts.lead.length + parts.pluck.length + parts.arp.length;
      for (const { plan, parts } of sections(seed, 12, 'game')) {
        game += parts.lead.length + parts.pluck.length + parts.arp.length;
        const s = plan.sections[0]!;
        if (s.scene !== 'lead') continue;
        // of its six pairs of bars, at least two hold no melody at all
        const windowMs = 4 * plan.noteMs;
        // (a hand plays it: a note may fall a few ms early)
        const silent = [0, 1, 2, 3, 4, 5].filter((w) => parts.lead.every((t) => t.at < w * windowMs - 15 || t.at >= (w + 1) * windowMs - 15)).length;
        expect(silent, `seed ${seed} section ${s.index}`).toBeGreaterThanOrEqual(2);
      }
    }
    expect(game).toBeLessThan(full * 0.88);
    // under half a note a second, all three speaking voices together
    expect(game / (20 * 12 * 32)).toBeLessThan(0.5);
    expect(count('game', 'pad') + count('game', 'still')).toBeGreaterThan((count('full', 'pad') + count('full', 'still')) * 1.2);
  });

  it('sits behind the game\'s sounds: the tune steps back, the taps\' band is dipped, the top is darker, and it is quieter', () => {
    expect(GAME.lead).toBeLessThan(0.9);
    expect(GAME.pluck).toBeLessThan(0.9);
    expect(GAME.dipDb).toBeLessThanOrEqual(-2);
    expect(GAME.dipDb).toBeGreaterThanOrEqual(-5);
    // the taps' notes lie between about 400 and 1200 Hz
    expect(GAME.dipHz > 500 && GAME.dipHz < 1200).toBe(true);
    expect(GAME.lowpassHz).toBeLessThan(6000);
    expect(MIX.arp).toBeLessThan(MIX.pluck);
    expect(LEVELS.arp).toBeLessThan(LEVELS.pluck);

    // THE SAME NOTES through both mixes
    const SR = 24_000;
    const seed = 20261212;
    const band = (x: Float32Array, lowHz: number, highHz: number): number => {
      const y = Float32Array.from(x);
      for (let pass = 0; pass < 2; pass++) {
        const kl = Math.exp((-2 * Math.PI * lowHz) / SR);
        const kh = Math.exp((-2 * Math.PI * highHz) / SR);
        let low = 0;
        let top = 0;
        for (let i = 0; i < y.length; i++) {
          low = y[i]! + (low - y[i]!) * kl;
          top = y[i]! - low + (top - (y[i]! - low)) * kh;
          y[i] = top;
        }
      }
      let sum = 0;
      for (let i = 0; i < y.length; i++) sum += y[i]! * y[i]!;
      return 10 * Math.log10(sum / y.length + 1e-20);
    };
    const plan = planStream(seed, 1, 1, 'game');
    expect(plan.sections[0]!.scene).toBe('duet');
    const parts = partsOf(plan);
    const full = renderParts(parts, { ...plan, style: 'full' }, SR, { seed, vinyl: false });
    const game = renderParts(parts, plan, SR, { seed, vinyl: false });
    // the band the taps sound in is lower, the top is lower still, the body of the bed stays
    expect(band(full[0], 500, 1400) - band(game[0], 500, 1400)).toBeGreaterThan(1.5);
    expect(band(full[0], 2500, 5000) - band(game[0], 2500, 5000)).toBeGreaterThan(2.5);
    expect(Math.abs(band(full[0], 80, 400) - band(game[0], 80, 400))).toBeLessThan(1.5);
    expect(integratedLufs(full, SR) - integratedLufs(game, SR)).toBeGreaterThan(0.5);
    // and what the game is handed is that mix, the same every time
    const section = streamSection(seed, 1, SR, { vinyl: false, style: 'game' });
    // (but for the very end of its tail, which a section fades to nothing)
    expect(section.channels[0].subarray(0, 32 * SR)).toEqual(game[0].subarray(0, 32 * SR));
    expect(streamSection(seed, 1, SR, { vinyl: false }).channels[0]).not.toEqual(section.channels[0]);
  }, 120_000);
});

describe('it stays fresh', () => {
  it('NEVER THE SAME TWICE: over 1,600 sections no bed line, melody, arp or whole section comes back', () => {
    for (const style of ['full', 'game'] as const) {
      const seen: Record<string, Set<string>> = { bed: new Set(), lead: new Set(), arp: new Set(), pluck: new Set(), whole: new Set() };
      const counted: Record<string, number> = { bed: 0, lead: 0, arp: 0, pluck: 0, whole: 0 };
      for (const seed of SEEDS) for (const { plan, parts } of sections(seed, 20, style)) {
        const s = plan.sections[0]!;
        const add = (name: string, text: string): void => {
          counted[name] = counted[name]! + 1;
          seen[name]!.add(text);
        };
        add('bed', line(parts.bed));
        if (parts.lead.length >= 3) add('lead', line(parts.lead));
        if (parts.arp.length > 0) add('arp', line(parts.arp));
        // (the signature is the one thing meant to come back, so leave its sections out)
        if (parts.pluck.length >= 3 && !s.signature) add('pluck', line(parts.pluck));
        add('whole', `${keyName(s.key)}|${s.scene}|${line(parts.bed)}|${line(parts.lead)}|${line(parts.pluck)}|${line(parts.arp)}|${line(parts.pad)}`);
      }
      for (const name of ['bed', 'lead', 'arp', 'whole']) expect(seen[name]!.size, `${style} ${name}`).toBe(counted[name]);
      expect(counted.pluck! - seen.pluck!.size, `${style} pluck`).toBeLessThanOrEqual(1);
      expect(counted.lead).toBeGreaterThan(300);
      expect(counted.arp).toBeGreaterThan(60);
    }
  });

  it('the pad does not always lay its chords out the same way, and the signature comes back only now and then', () => {
    const layouts = new Set<string>();
    let returns = 0;
    let home = 0;
    for (const seed of SEEDS) for (const { plan, parts } of sections(seed, 20, 'full')) {
      const s = plan.sections[0]!;
      layouts.add([...new Set(parts.pad.map((t) => Math.round(t.at / plan.noteMs)))].sort((a, b) => a - b).join(','));
      if (s.index > 0 && sameKey(s.key, HOME_KEY) && s.scene !== 'lead' && s.scene !== 'still') {
        home++;
        if (s.signature) returns++;
      }
      if (s.index > 0 && !sameKey(s.key, HOME_KEY)) expect(s.signature).toBe(false);
    }
    expect(layouts.size).toBeGreaterThanOrEqual(4);
    expect(returns / home).toBeGreaterThan(0.3);
    expect(returns / home).toBeLessThan(0.7);
    expect(SCORE.signatureChance).toBe(0.5);
  });
});
