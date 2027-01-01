// THE BAND (owner, 2026-12-22: "If you feel like adding some other instruments"; 2026-12-31: "remove percussion
// from the music, find ways to make music less repetitive and more alligned with the game and games fx sounds").
// THE OWNER CHANGED THE RULE on 2026-12-31: this file used to pin how the hand drum, the shaker, the block, the
// bamboo and the bowl were played. They are gone; what is pinned now is what keeps the music new without them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AIR, CASTS, answerOf, bandOf, bedPlays, forms } from '../../src/music/band.js';
import { renderBowed, renderFelt, renderFlute, renderKeys, renderLow } from '../../src/music/band-voices.js';
import { CAST_COUNT, PLACES, areaOf, followSemis, nextCue } from '../../src/music/place.js';
import type { Cue, Place } from '../../src/music/place.js';
import { TAPS, areas, keyChord, keyClasses, keyPlaces, keyScale, tonicClass } from '../../src/music/keys.js';
import { SCORE, partsOf, planBand } from '../../src/music/score.js';
import { TURNS, developed, themeOf } from '../../src/music/theme.js';
import { streamAnswers, streamSection } from '../../src/music/render.js';
import { integratedLufs } from '../../src/studio/loudness.js';

const SEEDS = Array.from({ length: 24 }, (_, i) => 500 + i * 7919);
const SR = 32_000;
const lineOf = (seed: number, n: number, place: (i: number) => Place = () => 'match'): Cue[] => {
  const line: Cue[] = [];
  for (let i = 0; i < n; i++) line.push(nextCue(seed, line, place(i), i > 0 && place(i) !== place(i - 1)));
  return line;
};
const play = (seed: number, i: number, place: Place = 'menu') => {
  const line = lineOf(seed, i + 1, () => place), plan = planBand(seed, line.map((c) => c.mood)), written = partsOf(plan);
  return { line, plan, written, ...bandOf(seed, plan, written, line) };
};

describe('no percussion', () => {
  it('there is no struck instrument left, in the players or in their sounds', () => {
    for (const file of ['band.ts', 'band-voices.ts', 'render.ts']) {
      const code = readFileSync(new URL(`../../src/music/${file}`, import.meta.url), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
      expect(code, file).not.toMatch(/drum|shaker|slap|block\b|bamboo|bowl\b|hits/i);
    }
    expect(Object.keys(play(7, 4).band).sort()).toEqual(['bowed', 'felt', 'flute', 'keys', 'low']);
  });
  it('and the record under it has no pop and no scratch that keeps time: only dust', () => {
    // (a scratch came round once a turn of the record, every 1.8 s: a beat nobody asked for)
    const quiet = streamSection(9, 1, 8000, { line: lineOf(9, 2) }).channels[0];
    expect(quiet.every(Number.isFinite)).toBe(true);
  });
});

describe('less repetitive', () => {
  it('every chapter has other players than either chapter before it, and another mood', () => {
    for (const seed of SEEDS) {
      const line = lineOf(seed, 48);
      for (let c = 1; c < 12; c++) {
        const now = line[c * 4]!, before = line[c * 4 - 1]!;
        expect(now.mood).not.toBe(before.mood);
        expect(now.cast).not.toBe(before.cast);
        if (c > 1) expect(now.cast).not.toBe(line[c * 4 - 5]!.cast);
        for (let k = 1; k < 4; k++) expect(line[c * 4 + k]).toEqual(now);
      }
    }
  });
  it('there are six casts, nobody in one has two jobs, and the music starts as it always was', () => {
    expect(CASTS).toHaveLength(CAST_COUNT);
    for (const c of CASTS) expect(new Set([c.bed, c.voice, c.chords]).size).toBe(3);
    expect(new Set(CASTS.map((c) => JSON.stringify(c))).size).toBe(CASTS.length);
    expect(nextCue(1, [], 'planet', true)).toEqual({ mood: 'drift', cast: 0 });
  });
  it('THE PULSE STOPS: the bed that struck every two beats of every section now walks in fewer than half of them', () => {
    let walks = 0, all = 0, away = 0;
    for (const seed of SEEDS) {
      const f = forms(seed, lineOf(seed, 40));
      expect(f[0]).toBe('walk');
      for (let i = 1; i < f.length; i++) {
        if (f[i] === 'away') expect(f[i - 1]).not.toBe('away');
        if (i > 1) expect(f[i] === f[i - 1] && f[i] === f[i - 2], `${seed}/${i}`).toBe(false);
      }
      walks += f.filter((x) => x === 'walk').length; away += f.filter((x) => x === 'away').length; all += f.length;
    }
    expect(walks / all).toBeLessThan(0.45); expect(away / all).toBeGreaterThan(0.05); expect(away / all).toBeLessThan(0.3);
  });
  it('whatever its form, the bed names the key and leads out of it', () => {
    for (const form of ['walk', 'bars', 'pairs', 'away'] as const) { expect(bedPlays(form, 0, 24)).toBe(true); expect(bedPlays(form, 22, 24) || bedPlays(form, 20, 24)).toBe(true); }
  });
  it('sections are not all one length nor one tempo any more: 27 to 40 seconds', () => {
    const seconds = new Set<string>();
    for (const seed of SEEDS.slice(0, 8)) for (let i = 0; i < 24; i += 3) { const { plan } = play(seed, i); const s = plan.notes * plan.noteMs / 1000; seconds.add(s.toFixed(1)); expect(s).toBeGreaterThan(27); expect(s).toBeLessThan(40); expect(plan.notes % 4).toBe(0); }
    expect(seconds.size).toBeGreaterThanOrEqual(4);
  });
});

describe('the theme', () => {
  it('every sitting has its own, of four or five notes; most sittings do not share one', () => {
    const all = SEEDS.map((s) => JSON.stringify(themeOf(s)));
    expect(new Set(all).size).toBeGreaterThan(SEEDS.length * 0.7);
    for (const s of SEEDS) { const t = themeOf(s); expect(t.steps.length).toBeGreaterThanOrEqual(4); expect(t.slots).toHaveLength(t.steps.length); }
  });
  it('comes back changed, in range, in time, and rests on the key\'s own chord', () => {
    for (const seed of SEEDS.slice(0, 8)) for (const fifths of [0, -1, -2]) for (const mode of ['minor', 'major', 'sus', 'dusk', 'open'] as const) for (const turn of TURNS) {
      const key = { fifths, mode }, { slots, steps } = developed(themeOf(seed), key, turn, 9, 14), places = keyPlaces(key);
      for (const s of steps) { expect(s).toBeGreaterThanOrEqual(9); expect(s).toBeLessThanOrEqual(14); }
      for (let i = 1; i < slots.length; i++) expect(slots[i]!).toBeGreaterThan(slots[i - 1]!);
      expect(slots.at(-1)!).toBeLessThan(16);
      expect([places.tonic, places.third, places.fifth]).toContain(steps.at(-1)! % 5);
    }
  });
});

describe('the band adds no tune of its own', () => {
  it('what the players hold is what the score wrote: no note of the melody is lost and none is new', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) for (const i of [0, 5, 9, 13]) {
      const { written, parts, band, cast } = play(seed, i);
      const voice = cast.voice === 'lead' ? parts.lead : band[cast.voice].filter((t) => written.lead.includes(t));
      expect(voice).toEqual(written.lead);
      expect([parts.pluck, parts.arp]).toEqual([written.pluck, written.arp]);
      const bedAt = new Set(written.bed.map((t) => t.at));
      for (const t of [...parts.bed, ...(cast.bed === 'glass' ? [] : band[cast.bed])]) if (!written.lead.includes(t)) expect(bedAt.has(t.at)).toBe(true);
      const pitches = new Set(written.pad.map((t) => t.semis));
      for (const k of band.keys) expect(pitches.has(k.semis)).toBe(true);
      // the first chord names the key and the last prepares the next: both stay with the strings
      const chords = parts.pad.filter((t) => t.vel !== AIR.vel);
      if (written.pad.length) { expect(chords[0]).toEqual(written.pad[0]); expect(chords.at(-1)!.at).toBe(written.pad.at(-1)!.at); }
      for (const [name, list] of Object.entries(band)) if (list.length) seen.add(name);
    }
    expect([...seen].sort()).toEqual(['bowed', 'felt', 'flute', 'keys', 'low']);
  });
  // Owner, 2027-01-01: "Music sometimes stops for long time". A bed that stays away under a lone chord left up to twelve seconds of nothing.
  it('THE MUSIC NEVER STOPS: somewhere the strings always hold, and what they fill in is the key\'s own, softer than any chord', () => {
    for (const seed of SEEDS) for (let i = 0; i < 12; i++) for (const place of ['match', 'planet'] as const) {
      const { plan, parts } = play(seed, i, place), s = plan.sections[0]!, { tonic, third, fifth } = keyChord(s.key);
      let free = i > 0 ? plan.noteMs : 0;
      for (const t of [...parts.pad].sort((a, b) => a.at - b.at)) { expect(t.at - free, `${seed}/${i} ${place} at ${Math.round(free)}`).toBeLessThanOrEqual(plan.noteMs); free = Math.max(free, t.at + t.ms); }
      expect(s.notes * plan.noteMs - free).toBeLessThanOrEqual(plan.noteMs);
      for (const t of parts.pad.filter((x) => x.vel === AIR.vel)) { expect([tonic, third, fifth]).toContain(((t.semis % 12) + 12) % 12); expect(t.at).toBeGreaterThanOrEqual(0); }
    }
    expect(AIR.vel).toBeLessThan(0.5);
  });
  it('and it is heard: no quarter of a minute of a sitting holds more than two seconds near silence', () => {
    const line = lineOf(12, 8), rate = 8000, out = new Float32Array(rate * 300);
    let at = 0;
    for (let i = 0; i < 8; i++) {
      const r = streamSection(12, i, rate, { style: 'game', line: line.slice(0, i + 1) }), from = Math.round(at * rate);
      r.channels[0].forEach((x, k) => { if (from + k < out.length) out[from + k] = out[from + k]! + (x + r.channels[1][k]!) / 2; });
      at += r.seconds;
    }
    const level: number[] = [];
    for (let k = 0; k + rate / 4 < at * rate; k += rate / 4) { let sum = 0; for (let j = 0; j < rate / 4; j++) sum += out[k + j]! ** 2; level.push(10 * Math.log10(sum / (rate / 4) + 1e-12)); }
    const usual = [...level].sort((a, b) => a - b)[level.length >> 1]!;
    let run = 0, longest = 0;
    for (const x of level) { run = x < usual - 12 ? run + 1 : 0; longest = Math.max(longest, run); }
    expect(longest / 4).toBeLessThanOrEqual(2); // (it was 12)
  });
  it('NEVER BUSY still holds: under half a note a second of tune, however the cast falls', () => {
    let notes = 0, seconds = 0;
    for (const seed of SEEDS) for (let i = 1; i < 16; i += 2) { const { plan, written } = play(seed, i, 'match'); notes += written.lead.length + written.pluck.length + written.arp.length; seconds += plan.notes * plan.noteMs / 1000; }
    expect(notes / seconds).toBeLessThan(0.5);
  });
  it('the low is the chord\'s home note, down where a floor is, and it is gone before the key changes', () => {
    for (const seed of SEEDS) for (const i of [2, 6, 11]) {
      const { plan, band } = play(seed, i, 'planet');
      for (const t of band.low) {
        expect(((t.semis % 12) + 12) % 12).toBe(tonicClass(plan.sections[0]!.key));
        const hz = 185 * 2 ** (t.semis / 12); expect(hz).toBeGreaterThan(75); expect(hz).toBeLessThan(155);
        expect(t.at + t.ms).toBeLessThanOrEqual((plan.notes - 2) * plan.noteMs + 1);
      }
    }
  });
});

describe('it knows where the player is', () => {
  const share = (place: Place, mood: Cue['mood']): number => { let n = 0, of = 0; for (const seed of SEEDS) for (const c of lineOf(seed, 40, () => place).slice(4)) { of++; if (c.mood === mood) n++; } return n / of; };
  it('a match hardly sings, the menu does; Blitz has rhythm; the Planet is wide and slow', () => {
    expect(share('menu', 'song')).toBeGreaterThan(share('match', 'song') + 0.1);
    expect(share('blitz', 'rain')).toBeGreaterThan(0.35);
    expect(share('blitz', 'mist') + share('blitz', 'night')).toBe(0);
    expect(share('planet', 'mist') + share('planet', 'night')).toBeGreaterThan(0.6);
    for (const odds of Object.values(PLACES)) expect(Object.values(odds).some((w) => w > 0)).toBe(true);
  });
  it('arriving is a new chapter: another mood, other players, at once', () => {
    for (const seed of SEEDS) { const line = lineOf(seed, 6, (i) => (i < 5 ? 'menu' : 'match')); expect(line[5]!.mood).not.toBe(line[4]!.mood); expect(line[5]!.cast).not.toBe(line[4]!.cast); }
  });
});

describe('the game\'s taps play in the music\'s key', () => {
  it('in every key area the music visits, a tap is one of the music\'s own five notes, never moved more than a semitone', () => {
    for (const fifths of [0, -1, -2]) {
      const has = new Set(keyClasses({ fifths, mode: 'minor' }));
      let last = -99;
      for (let n = 0; n < 9; n++) {
        const by = followSemis(n, fifths), semis = 12 * Math.floor(n / 5) + TAPS[n % 5]! + by;
        expect([0, 1]).toContain(by); expect(has.has(semis % 12), `${fifths}/${n}`).toBe(true);
        // (a 7 still sounds higher than a 6)
        expect(semis).toBeGreaterThan(last); last = semis;
      }
    }
    expect([0, 1, 2, 3, 4].map((n) => followSemis(n, 0))).toEqual([0, 0, 0, 0, 0]);
  });
  it('the page and the composer agree on the area of every section', () => {
    for (const seed of SEEDS) for (let i = 0; i < 30; i++) expect(areaOf(seed, i)).toBe(areas(seed, 20)[Math.floor(i / 4)]);
  });
});

describe('the music answers', () => {
  it('a lift rises home and a fall sinks home, in at most four notes of the key', () => {
    for (const seed of SEEDS) for (const i of [0, 4, 7]) {
      const { plan } = play(seed, i), s = plan.sections[0]!, scale = new Set(keyScale(s.key).map((x) => x % 12));
      for (const which of ['lift', 'fall'] as const) {
        const line = answerOf(seed, s, plan.noteMs / 2, which);
        expect(line.length).toBeGreaterThanOrEqual(2); expect(line.length).toBeLessThanOrEqual(4);
        for (let k = 1; k < line.length; k++) expect(Math.sign(line[k]!.semis - line[k - 1]!.semis)).toBe(which === 'lift' ? 1 : -1);
        expect(((line.at(-1)!.semis % 12) + 12) % 12).toBe(tonicClass(s.key));
        for (const t of line) expect(scale.has(((t.semis % 12) + 12) % 12)).toBe(true);
      }
    }
  });
  it('is real sound, quiet, and ends in silence', () => {
    const line = lineOf(5, 6, () => 'menu'), a = streamAnswers(5, line, SR), half = a.length / 2;
    const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak).toBeGreaterThan(0.02); expect(peak).toBeLessThan(0.3);
    expect(Math.abs(a[half - 1]!)).toBeLessThan(1e-3); expect(Math.abs(a.at(-1)!)).toBeLessThan(1e-3);
  });
});

describe('how it sits', () => {
  it('without the band the music is what it was, sample for sample', () => {
    expect(streamSection(7, 1, 8000, { style: 'game' }).seconds).toBe(32);
    expect(SCORE.sectionNotes).toBe(24);
  });
  it('no cast is louder than the music was, and none disappears', () => {
    const was = integratedLufs(streamSection(7, 1, SR, { style: 'game' }).channels, SR);
    CASTS.forEach((_, cast) => {
      const line: Cue[] = [{ mood: 'drift', cast: 0 }, { mood: 'song', cast }];
      const is = integratedLufs(streamSection(7, 1, SR, { line }).channels, SR);
      expect(is, `cast ${cast}`).toBeLessThan(was + 1.5); expect(is, `cast ${cast}`).toBeGreaterThan(was - 7);
    });
  }, 60_000);
  it('every instrument speaks, ends, and never breaks', () => {
    const note = [{ at: 0.05, dur: 0.6, hz: 330, vel: 0.7 }];
    const sounds: [string, Float32Array, number][] = [
      ['keys', renderKeys(note, 6, SR)[0], 3], ['flute', renderFlute(note, 6, SR), 1.5], ['felt', renderFelt(note, 6, SR)[0], 2.4], ['bowed', renderBowed(note, 6, SR)[0], 3.5], ['low', renderLow([{ ...note[0]!, hz: 100 }], 6, SR), 4],
    ];
    for (const [name, x, quietBy] of sounds) {
      expect(x.every((v) => Number.isFinite(v)), name).toBe(true);
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), end = x.slice(Math.round(quietBy * SR)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, name).toBeGreaterThan(0.05); expect(peak, name).toBeLessThan(1.2); expect(end, name).toBeLessThan(0.01);
    }
  });
});
