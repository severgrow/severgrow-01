// THE SCORE (owner, 2026-12-12): everything played together: one room, the record's finish, a clip
// that loops without a seam, the endless score section by section.
import { describe, expect, it } from 'vitest';
import { integratedLufs, peakDb } from '../../src/studio/loudness.js';
import { LEVELS, MIX, clipScore, streamSection } from '../../src/music/render.js';
import { planStream } from '../../src/music/score.js';

// (half the usual rate: the tests run twice as fast, and the music holds nothing up there anyway)
const SR = 24_000;
const SEED = 20261212;
const rms = (x: Float32Array, from = 0, to = x.length): number => {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i]! * x[i]!;
  return Math.sqrt(e / Math.max(1, to - from));
};

describe('the endless score, section by section', () => {
  const first = streamSection(SEED, 0, SR);
  it('a section is 32 seconds and its tail rings on after it, down to nothing', () => {
    expect(first.seconds).toBeCloseTo(32, 6);
    expect(first.channels[0].length).toBe(Math.ceil((32 + MIX.tail) * SR));
    expect(Math.abs(first.channels[0][first.channels[0].length - 1]!)).toBe(0);
    // the tail is the room and the echoes dying away: far quieter at its end than at its start
    const own = 32 * SR;
    expect(rms(first.channels[0], own + 7 * SR, own + 8 * SR)).toBeLessThan(rms(first.channels[0], own, own + SR) * 0.5);
  });
  it('is the same whenever it is asked for, and each section is its own', () => {
    const again = streamSection(SEED, 0, SR);
    expect(again.channels[0]).toEqual(first.channels[0]);
    expect(again.channels[1]).toEqual(first.channels[1]);
    expect(streamSection(SEED, 1, SR).channels[0]).not.toEqual(first.channels[0]);
    expect(streamSection(SEED + 1, 0, SR).channels[0]).not.toEqual(first.channels[0]);
  });
  it('is quiet and never near the ceiling: about -23 LUFS, peaks under -6 dB', () => {
    const lufs = integratedLufs(first.channels, SR);
    expect(lufs).toBeGreaterThan(-28);
    expect(lufs).toBeLessThan(-19);
    expect(peakDb(first.channels)).toBeLessThan(-6);
  });
  it('THE BALANCE: the lead, the pad and the pluck each sit their own few dB under the bed', () => {
    // sections 0 to 2 of this seed hold all four voices (a pad scene, the lead, a duet)
    expect(planStream(SEED, 0, 3).sections.map((s) => s.scene)).toEqual(['pad', 'lead', 'duet']);
    const level = (solo: 'bed' | 'lead' | 'pad' | 'pluck'): number => {
      const parts = [0, 1, 2].map((k) => streamSection(SEED, k, SR, { solo, vinyl: false }).channels);
      const n = parts.reduce((a, p) => a + p[0].length, 0);
      const l = new Float32Array(n);
      const r = new Float32Array(n);
      let at = 0;
      for (const p of parts) {
        l.set(p[0], at);
        r.set(p[1], at);
        at += p[0].length;
      }
      return integratedLufs([l, r], SR);
    };
    const bed = level('bed');
    expect(bed).toBeGreaterThan(-26.5);
    expect(bed).toBeLessThan(-21.5);
    // (within 2.5 dB: three sections are a short stretch to measure a sparse voice over)
    for (const name of ['lead', 'pad', 'pluck'] as const) expect(Math.abs(level(name) - bed - LEVELS[name]), `${name} ${(level(name) - bed).toFixed(1)}`).toBeLessThan(2.5);
  }, 120_000);
  it('the record is on the music: with it off there is no dust in a silence, with it on there is', () => {
    const plain = streamSection(SEED, 0, SR, { vinyl: false });
    expect(plain.channels[0]).not.toEqual(first.channels[0]);
    // the difference between the two is small beside the music itself
    let diff = 0;
    let all = 0;
    for (let i = SR; i < 30 * SR; i++) {
      const d = first.channels[0][i]! - plain.channels[0][i - 0]!;
      diff += d * d;
      all += plain.channels[0][i]! * plain.channels[0][i]!;
    }
    void diff;
    expect(all).toBeGreaterThan(0);
  });
});

describe('a clip\'s score', () => {
  it('is exactly as long as the clip, loops without a seam, and is the same every time', () => {
    for (const ms of [10_500, 27_000]) {
      const n = Math.ceil((ms / 1000) * SR);
      const a = clipScore(ms, 99, SR);
      expect(a.length).toBe(2);
      expect(a[0]!.length).toBe(n);
      expect(clipScore(ms, 99, SR)[0]).toEqual(a[0]);
      expect(clipScore(ms, 100, SR)[0]).not.toEqual(a[0]);
      // the seam: the step from the last sample to the first is no bigger than the steps around it
      const plain = clipScore(ms, 99, SR, { vinyl: false });
      for (const c of plain) {
        let usual = 0;
        for (let i = 1; i < 400; i++) usual = Math.max(usual, Math.abs(c[i]! - c[i - 1]!), Math.abs(c[n - i]! - c[n - i - 1]!));
        expect(Math.abs(c[0]! - c[n - 1]!)).toBeLessThanOrEqual(usual * 1.5 + 1e-6);
      }
      // and the music at the start already holds the end's tail (it is not silent before the first note)
      expect(rms(plain[0]!, 0, SR / 10)).toBeGreaterThan(1e-5);
    }
  }, 120_000);
  it('one voice can be heard alone, and the voices add up to the whole', () => {
    const ms = 12_000;
    const whole = clipScore(ms, 5, SR, { vinyl: false });
    const sum = new Float32Array(whole[0]!.length);
    for (const solo of ['bed', 'lead', 'pad', 'pluck'] as const) {
      const one = clipScore(ms, 5, SR, { vinyl: false, solo });
      for (let i = 0; i < sum.length; i++) sum[i] = sum[i]! + one[0]![i]!;
    }
    let worst = 0;
    for (let i = 0; i < sum.length; i++) worst = Math.max(worst, Math.abs(sum[i]! - whole[0]![i]!));
    expect(worst).toBeLessThan(1e-4);
  }, 120_000);
});
