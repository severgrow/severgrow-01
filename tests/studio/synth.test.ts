// CONTENT STUDIO — the lead's instrument, measured: in tune, clean, soft, and its echo in time.
import { describe, expect, it } from 'vitest';
import { ECHO, VOICE, renderLead, renderVoice, tapeEcho } from '../../src/studio/synth.js';
import { leadHz, leadNotes } from '../../src/studio/melody.js';
import { bedTempo } from '../../src/studio/ambience.js';

const SR = 48_000;

/** The magnitudes of a Blackman-Harris windowed spectrum (length a power of two), and each bin's Hz. */
const spectrum = (x: Float32Array | Float64Array, from: number, size: number): { mag: Float64Array; hz: (bin: number) => number } => {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const w = 0.35875 - 0.48829 * Math.cos((2 * Math.PI * i) / (size - 1)) + 0.14128 * Math.cos((4 * Math.PI * i) / (size - 1)) - 0.01168 * Math.cos((6 * Math.PI * i) / (size - 1));
    re[i] = (x[from + i] ?? 0) * w;
  }
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
    }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < size; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
  const mag = new Float64Array(size / 2);
  for (let i = 0; i < size / 2; i++) mag[i] = Math.hypot(re[i]!, im[i]!);
  return { mag, hz: (bin) => (bin * SR) / size };
};
/** The strongest partial, to a fraction of a bin. */
const peakHz = (x: Float32Array, from: number, size = 65_536): number => {
  const { mag, hz } = spectrum(x, from, size);
  let k = 1;
  for (let i = 2; i < mag.length - 1; i++) if (mag[i]! > mag[k]!) k = i;
  const [a, b, c] = [Math.log(mag[k - 1]!), Math.log(mag[k]!), Math.log(mag[k + 1]!)];
  return hz(k + (0.5 * (a - c)) / (a - 2 * b + c));
};
const cents = (hz: number, ref: number): number => 1200 * Math.log2(hz / ref);
const peak = (x: Float32Array, from = 0, to = x.length): number => {
  let m = 0;
  for (let i = from; i < to; i++) m = Math.max(m, Math.abs(x[i]!));
  return m;
};
const rms = (x: Float32Array, from: number, to: number): number => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
};
const db = (v: number): number => 20 * Math.log10(v + 1e-12);
const at = (seconds: number): number => Math.round(seconds * SR);
const one = (step: number, o: { vel?: number; dur?: number; steady?: boolean; seed?: number } = {}): Float32Array =>
  renderVoice([{ at: 0.05, dur: o.dur ?? 2, hz: leadHz(step), vel: o.vel ?? 0.8, slide: false }], 4, SR, o.seed ?? 1, VOICE, { steady: o.steady ?? true });

describe('the voice: in tune and clean', () => {
  it('plays every note of the lead\'s range within two cents', () => {
    for (const step of [5, 6, 7, 8, 9, 10, 11, 12]) {
      const got = peakHz(one(step), at(0.5));
      expect(Math.abs(cents(got, leadHz(step)))).toBeLessThan(2);
    }
  });

  it('stays in tune with its drift, slop and vibrato on: never more than ten cents out', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const got = peakHz(one(8, { steady: false, seed }), at(0.4));
      expect(Math.abs(cents(got, leadHz(8)))).toBeLessThan(10);
    }
  });

  it('has no digital fizz: nothing between its harmonics above -70 dB, even on its highest note', () => {
    for (const step of [5, 12]) {
      const f0 = leadHz(step);
      const { mag, hz } = spectrum(one(step), at(0.5), 65_536);
      let top = 0;
      for (const m of mag) top = Math.max(top, m);
      let worst = 0;
      for (let i = 8; i < mag.length; i++) {
        const ratio = hz(i) / f0;
        // within 30 Hz of a harmonic is the harmonic itself (and its detuned twin)
        if (Math.abs(ratio - Math.round(ratio)) * f0 < 30) continue;
        worst = Math.max(worst, mag[i]!);
      }
      expect(db(worst / top)).toBeLessThan(-70);
    }
  });

  it('is a soft sound: the fundamental leads, and almost nothing is left above 6 kHz', () => {
    for (const step of [5, 8, 10]) {
      const { mag, hz } = spectrum(one(step), at(0.6), 65_536);
      let all = 0;
      let high = 0;
      let k = 1;
      for (let i = 1; i < mag.length; i++) {
        all += mag[i]! ** 2;
        if (hz(i) > 6000) high += mag[i]! ** 2;
        if (mag[i]! > mag[k]!) k = i;
      }
      expect(Math.abs(cents(hz(k), leadHz(step)))).toBeLessThan(20);
      expect(10 * Math.log10(high / all)).toBeLessThan(-50);
    }
  });

  it('opens on the attack and closes again: brighter in its first fifth of a second than a second later', () => {
    const x = one(6);
    const bright = (from: number): number => {
      const { mag, hz } = spectrum(x, from, 8192);
      let all = 0;
      let upper = 0;
      for (let i = 1; i < mag.length; i++) {
        all += mag[i]! ** 2;
        if (hz(i) > 1200) upper += mag[i]! ** 2;
      }
      return 10 * Math.log10(upper / all);
    };
    expect(bright(at(0.06))).toBeGreaterThan(bright(at(1.4)) + 4);
  });
});

describe('the voice: played, not switched', () => {
  it('starts from silence without a click and carries no offset', () => {
    const x = one(8);
    expect(peak(x, 0, at(0.049))).toBe(0);
    // 3 ms in it is still far below full level: the attack is a swell
    expect(peak(x, at(0.05), at(0.053))).toBeLessThan(peak(x) * 0.25);
    let step = 0;
    let sum = 0;
    for (let i = 1; i < x.length; i++) {
      step = Math.max(step, Math.abs(x[i]! - x[i - 1]!));
      sum += x[i]!;
    }
    expect(step).toBeLessThan(peak(x) * 0.25);
    expect(Math.abs(sum / x.length)).toBeLessThan(1e-4);
    expect(peak(x)).toBeLessThan(0.9);
    expect(peak(x)).toBeGreaterThan(0.2);
  });

  it('lets go slowly: 40 dB down a second and a half after the key, then truly silent', () => {
    const x = renderVoice([{ at: 0.05, dur: 1, hz: leadHz(7), vel: 0.8, slide: false }], 6, SR, 1);
    const held = rms(x, at(0.6), at(1.0));
    expect(db(rms(x, at(1.15), at(1.25)) / held)).toBeGreaterThan(-12); // no cut-off
    expect(db(rms(x, at(2.5), at(2.6)) / held)).toBeLessThan(-40);
    expect(peak(x, at(5.5), x.length)).toBe(0);
  });

  it('plays a harder note louder and brighter', () => {
    const soft = one(7, { vel: 0.45 });
    const hard = one(7, { vel: 1 });
    expect(db(rms(hard, at(0.1), at(1)) / rms(soft, at(0.1), at(1)))).toBeGreaterThan(2);
    expect(db(rms(hard, at(0.1), at(1)) / rms(soft, at(0.1), at(1)))).toBeLessThan(9);
    const upper = (x: Float32Array): number => {
      const { mag, hz } = spectrum(x, at(0.06), 8192);
      let all = 0;
      let up = 0;
      for (let i = 1; i < mag.length; i++) {
        all += mag[i]! ** 2;
        if (hz(i) > 1500) up += mag[i]! ** 2;
      }
      return 10 * Math.log10(up / all);
    };
    expect(upper(hard)).toBeGreaterThan(upper(soft) + 2);
  });

  it('slurs: the pitch glides to the next note and the note is not struck again', () => {
    const notes = (slide: boolean) => [
      { at: 0.05, dur: 1.03, hz: leadHz(6), vel: 0.8, slide: false },
      { at: 1.05, dur: 1.2, hz: leadHz(7), vel: 0.8, slide },
    ];
    const slurred = renderVoice(notes(true), 4, SR, 1, VOICE, { steady: true });
    // no dip at the join
    const before = rms(slurred, at(0.9), at(1.0));
    for (let t = 1.0; t < 1.3; t += 0.02) expect(rms(slurred, at(t), at(t + 0.02))).toBeGreaterThan(before * 0.6);
    // it arrives on the second note
    expect(Math.abs(cents(peakHz(slurred, at(1.4), 16_384), leadHz(7)))).toBeLessThan(4);
    // and a struck note does open the filter again where a slurred one does not
    const struck = renderVoice(notes(false), 4, SR, 1, VOICE, { steady: true });
    expect(rms(struck, at(1.08), at(1.2))).not.toBeCloseTo(rms(slurred, at(1.08), at(1.2)), 3);
  });

  it('is alive: a held note gains vibrato, and two takes of the same notes are never the same samples', () => {
    const a = one(8, { steady: false, seed: 1, dur: 2.5 });
    const b = one(8, { steady: false, seed: 2, dur: 2.5 });
    const still = one(8, { steady: true, dur: 2.5 });
    let differ = 0;
    for (let i = at(0.5); i < at(2); i++) if (Math.abs(a[i]! - b[i]!) > 1e-3) differ++;
    expect(differ).toBeGreaterThan(at(1));
    // equally loud all the same
    expect(Math.abs(db(rms(a, at(0.2), at(2)) / rms(b, at(0.2), at(2))))).toBeLessThan(1);
    expect(Math.abs(db(rms(a, at(0.2), at(2)) / rms(still, at(0.2), at(2))))).toBeLessThan(1.5);
  });

  it('gives the same samples for the same notes and seed', () => {
    const notes = leadNotes(9_000, { seed: 4, pick: 1 }).map((n) => ({ at: n.at / 1000, dur: n.ms / 1000, hz: leadHz(n.step), vel: n.vel, slide: n.slide }));
    const a = renderVoice(notes, 9, SR, 7);
    const b = renderVoice(notes, 9, SR, 7);
    expect(a).toEqual(b);
  });

  it('keeps silence silent', () => {
    expect(peak(renderVoice([], 2, SR))).toBe(0);
    const late = renderVoice([{ at: 1.5, dur: 0.3, hz: 440, vel: 0.7, slide: false }], 2.5, SR);
    expect(peak(late, 0, at(1.49))).toBe(0);
  });
});

describe('the tape echo', () => {
  /** A short soft-edged burst of a tone at the start of four and a half silent seconds. */
  const burst = (hz: number): Float32Array => {
    const x = new Float32Array(at(4.5));
    const n = at(0.06);
    for (let i = 0; i < n; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR) * Math.sin((Math.PI * i) / n) ** 2;
    return x;
  };
  const level = (x: Float32Array, seconds: number): number => rms(x, Math.max(0, at(seconds - 0.01)), at(seconds + 0.09));

  it('repeats in time, each repeat quieter, left then right', () => {
    const [l, r] = tapeEcho(burst(800), SR, 500, 1);
    const first = { l: level(l, 0.5), r: level(r, 0.5) };
    const second = { l: level(l, 1.0), r: level(r, 1.0) };
    const third = { l: level(l, 1.5), r: level(r, 1.5) };
    expect(first.l).toBeGreaterThan(first.r * 2);
    expect(second.r).toBeGreaterThan(second.l * 2);
    expect(third.l).toBeGreaterThan(third.r * 2);
    expect(db(second.r / first.l)).toBeLessThan(-6);
    expect(db(third.l / second.r)).toBeLessThan(-6);
    // nothing between the repeats
    expect(level(l, 0.25)).toBeLessThan(first.l * 0.02);
    // and the note itself is untouched and in the middle
    const dry = burst(800);
    for (let i = 0; i < at(0.4); i += 97) {
      expect(l[i]).toBeCloseTo(dry[i]!, 6);
      expect(r[i]).toBeCloseTo(dry[i]!, 6);
    }
  });

  it('sits well under the note: the first repeat is 9 dB down or more', () => {
    const [l] = tapeEcho(burst(800), SR, 500, 1);
    expect(db(level(l, 0.5) / level(l, 0.0))).toBeLessThan(-9);
    expect(db(level(l, 0.5) / level(l, 0.0))).toBeGreaterThan(-18);
  });

  it('darkens and thins like tape: high and low notes repeat less than middle ones', () => {
    const rel = (hz: number): number => {
      const [l] = tapeEcho(burst(hz), SR, 500, 1);
      return db(level(l, 0.5) / level(l, 0.0));
    };
    expect(rel(6000)).toBeLessThan(rel(800) - 6);
    expect(rel(120)).toBeLessThan(rel(800) - 5);
  });

  it('dies away: four seconds on, 60 dB below the note', () => {
    const [l, r] = tapeEcho(burst(800), SR, 500, 1);
    expect(db(Math.max(peak(l, at(4)), peak(r, at(4))) / 0.5)).toBeLessThan(-60);
    expect(ECHO.feedback).toBeLessThan(0.5);
  });

  it('wanders a little, like tape: a repeat is never an exact copy at an exact distance', () => {
    const dry = burst(800);
    const [l] = tapeEcho(dry, SR, 500, 3);
    // find the offset near half a second where the first repeat lines up best
    let best = 0;
    let bestAt = 0;
    for (let shift = at(0.5) - 80; shift <= at(0.5) + 80; shift++) {
      let dot = 0;
      for (let i = 0; i < at(0.06); i++) dot += dry[i]! * l[i + shift]!;
      if (dot > best) {
        best = dot;
        bestAt = shift;
      }
    }
    expect(Math.abs(bestAt - at(0.5))).toBeLessThan(80);
    expect(best).toBeGreaterThan(0);
  });

  it('leaves a sound with no room for an echo alone', () => {
    const dry = burst(800);
    const [l, r] = tapeEcho(dry, SR, 0, 1);
    expect(l).toEqual(dry);
    expect(r).toEqual(dry);
  });
});

describe('a clip\'s lead, played', () => {
  it('is as long as the clip and its tail, silent until its first note, and quiet by the end of the tail', () => {
    const durationMs = 12_000;
    const notes = leadNotes(durationMs, { seed: 21, pick: 2 });
    const [l, r] = renderLead(notes, durationMs, 7.5, SR, 21);
    expect(l.length).toBe(at(12 + 7.5));
    expect(r.length).toBe(l.length);
    expect(peak(l, 0, at(notes[0]!.at / 1000 - 0.001))).toBe(0);
    const loud = Math.max(peak(l), peak(r));
    expect(loud).toBeGreaterThan(0.15);
    expect(loud).toBeLessThan(0.95);
    expect(db(Math.max(peak(l, at(18.5)), peak(r, at(18.5))) / loud)).toBeLessThan(-60);
  });

  it('echoes on the bed\'s own beat: a dotted eighth-note', () => {
    const durationMs = 12_000;
    const beat = bedTempo(durationMs).noteMs / 2;
    expect(beat * ECHO.beats).toBeCloseTo(500, -1.5);
    // one note, alone: what the echo adds to it arrives three quarters of a beat later, not before
    const note = { at: 1000, ms: 150, step: 8, vel: 0.9, slide: false, slot: 3, len: 1, phrase: 0 };
    const [l] = renderLead([note], durationMs, 2, SR, 1);
    const dry = renderVoice([{ at: 1, dur: 0.15, hz: leadHz(8), vel: 0.9, slide: false }], 14, SR, 1);
    const added = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) added[i] = l[i]! - dry[i]!;
    const delay = (beat * ECHO.beats) / 1000;
    expect(peak(added, 0, at(1 + delay - 0.02))).toBeLessThan(1e-6);
    expect(rms(added, at(1 + delay + 0.03), at(1 + delay + 0.2))).toBeGreaterThan(0.01);
    expect(rms(added, at(1 + delay + 0.03), at(1 + delay + 0.2))).toBeLessThan(rms(dry, at(1.03), at(1.2)) * 0.5);
  });

  it('plays nothing for a clip with no notes', () => {
    const [l, r] = renderLead([], 2_000, 1, SR, 1);
    expect(peak(l)).toBe(0);
    expect(peak(r)).toBe(0);
  });
});
