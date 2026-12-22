// THE BAND (owner, 2026-12-22: "If you feel like adding some other instruments, live sounding percussions - go for it").
import { describe, expect, it } from 'vitest';
import { BAND, bandOf, grooves, stepMs, strokes } from '../../src/music/band.js';
import type { Hit } from '../../src/music/band.js';
import { renderFlute, renderHits, renderKeys } from '../../src/music/band-voices.js';
import { partsOf, planStream } from '../../src/music/score.js';
import { streamSection } from '../../src/music/render.js';
import { integratedLufs } from '../../src/studio/loudness.js';

const SEEDS = Array.from({ length: 24 }, (_, i) => 500 + i * 7919);
const SR = 32_000;
const play = (seed: number, i: number) => { const plan = planStream(seed, i, 1, 'game'), parts = partsOf(plan); return { plan, written: parts, ...bandOf(seed, plan, parts) }; };

describe('who plays when', () => {
  it('the hands never open the piece, never play more than three sections running, and are away often', () => {
    let on = 0, all = 0;
    for (const seed of SEEDS) {
      const g = grooves(seed, planStream(seed, 0, 40, 'game').sections);
      expect(g[0]).toBe('none');
      for (let i = 3; i < g.length; i++) expect(g.slice(i - 3, i + 1).every((x) => x !== 'none'), `${seed}/${i}`).toBe(false);
      on += g.filter((x) => x !== 'none').length; all += g.length;
    }
    expect(on / all).toBeGreaterThan(0.25); expect(on / all).toBeLessThan(0.62);
  });
  it('a breath has no drum, and a quiet mood hardly any', () => {
    const quiet = { hit: 0, of: 0 };
    for (const seed of SEEDS) {
      const s = planStream(seed, 0, 40, 'game').sections, g = grooves(seed, s);
      s.forEach((x, i) => {
        if (x.scene === 'still') expect(['none', 'air']).toContain(g[i]);
        if (x.mood === 'night' || x.mood === 'mist') { quiet.of++; if (g[i] === 'hands' || g[i] === 'full') quiet.hit++; }
      });
    }
    expect(quiet.hit / quiet.of).toBeLessThan(0.12);
  });
  it('a section is the same section however it is asked for', () => {
    const sections = planStream(77, 0, 12, 'game').sections;
    expect(grooves(77, sections.slice(0, 6))).toEqual(grooves(77, sections).slice(0, 6));
    expect(play(77, 5).band).toEqual(play(77, 5).band);
  });
});

describe('played, not programmed', () => {
  const s = planStream(9, 1, 1, 'game').sections[0]!;
  const hits = strokes({ ...s, from: 0 }, 'full', true, true, 60_000 / 90 * 2);
  it('no two strokes land alike: time and force differ from bar to bar', () => {
    const lows = hits.filter((h) => h.kind === 'low');
    expect(lows.length).toBeGreaterThan(8);
    expect(new Set(lows.map((h) => h.vel.toFixed(3))).size).toBeGreaterThan(lows.length * 0.7);
  });
  it('but it stays in time: nothing is further than a few hundredths of a second from its place', () => {
    const beat = 60_000 / 90, bar = beat * 4, places = Array.from({ length: 16 }, (_, i) => stepMs(i, beat));
    for (const h of hits.filter((x) => x.kind !== 'bamboo' && x.kind !== 'bowl')) {
      const at = h.at % bar, off = Math.min(...[...places, bar].map((p) => Math.abs(p - at)));
      expect(off, `${h.kind} at ${h.at}`).toBeLessThanOrEqual(BAND.behindMs + BAND.driftMs + BAND.looseMs + 0.01);
    }
  });
  it('the off-beats come late, and the beats do not', () => {
    expect(stepMs(4, 600)).toBe(600);
    expect(stepMs(2, 600)).toBeCloseTo(300 * (1 + BAND.swing));
    for (let i = 1; i < 16; i++) expect(stepMs(i, 600)).toBeGreaterThan(stepMs(i - 1, 600));
  });
  it('two strokes of the same drum do not sound the same', () => {
    const one = (at: number): Hit => ({ at, kind: 'open', vel: 0.6, semis: 0, pan: 0 });
    const [l] = renderHits([one(0), one(500)], 1, SR);
    let differ = 0;
    for (let i = 200; i < 3000; i++) differ += Math.abs(l[i]! - l[i + SR / 2]!);
    expect(differ).toBeGreaterThan(0.5);
  });
});

describe('the band adds no tune of its own', () => {
  it('the flute and the keys are handed notes the score wrote; none is lost and none is new', () => {
    let flutes = 0, keys = 0;
    for (const seed of SEEDS) for (let i = 1; i < 6; i++) {
      const { written, parts, band } = play(seed, i);
      expect([...parts.lead, ...band.flute].sort((a, b) => a.at - b.at)).toEqual(written.lead);
      expect([parts.bed, parts.pluck, parts.arp]).toEqual([written.bed, written.pluck, written.arp]);
      const pitches = new Set(written.pad.map((t) => t.semis));
      for (const k of band.keys) expect(pitches.has(k.semis)).toBe(true);
      // the first chord names the key and the last prepares the next: both stay with the pad
      if (written.pad.length) { expect(parts.pad[0]).toEqual(written.pad[0]); expect(parts.pad.at(-1)!.at).toBe(written.pad.at(-1)!.at); }
      flutes += band.flute.length > 0 ? 1 : 0; keys += band.keys.length > 0 ? 1 : 0;
    }
    expect(flutes).toBeGreaterThan(5); expect(keys).toBeGreaterThan(5);
  });
});

describe('how it sits', () => {
  const finite = (x: Float32Array): boolean => x.every((v) => Number.isFinite(v));
  it('without the band the music is what it was', () => {
    expect(streamSection(7, 1, 8000, { style: 'game', band: false }).channels).toEqual(streamSection(7, 1, 8000, { style: 'game' }).channels);
  });
  it('the hands stay far under the bed, and the whole is no louder', () => {
    const lufs = (o: object): number => integratedLufs(streamSection(7, 1, SR, { style: 'game', ...o }).channels, SR);
    const bed = lufs({ band: true, solo: 'bed' }), hands = lufs({ band: true, solo: 'hits' });
    expect(bed - hands).toBeGreaterThan(7); expect(bed - hands).toBeLessThan(20);
    expect(Math.abs(lufs({ band: true }) - lufs({}))).toBeLessThan(1);
  }, 60_000);
  it('every instrument speaks, ends, and never breaks', () => {
    const note = [{ at: 0.05, dur: 0.6, hz: 330, vel: 0.7 }];
    const kinds: Hit['kind'][] = ['low', 'open', 'slap', 'shake', 'block', 'bamboo', 'bowl'];
    const sounds: [string, Float32Array, number][] = [
      ...kinds.map((kind): [string, Float32Array, number] => [kind, renderHits([{ at: 50, kind, vel: 0.8, semis: kind === 'bowl' ? 24 : 0, pan: 0 }], 14, SR)[0], kind === 'bowl' ? 13.5 : 2]),
      ['keys', renderKeys(note, 4, SR)[0], 3], ['flute', renderFlute(note, 4, SR), 1.5],
    ];
    for (const [name, x, quietBy] of sounds) {
      expect(finite(x), name).toBe(true);
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), end = x.slice(Math.round(quietBy * SR)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, name).toBeGreaterThan(0.05); expect(peak, name).toBeLessThan(1.8); expect(end, name).toBeLessThan(0.01);
    }
  });
});
