// THE SCORE (owner, 2026-12-12): the two new instruments, the bed's glass, and the record's finish.
import { describe, expect, it } from 'vitest';
import { fft } from '../../src/music/room.js';
import { GLASS, renderGlass, renderPad, renderPluck } from '../../src/music/voices.js';
import { VINYL, colour, crackle, wobble } from '../../src/music/vinyl.js';

const SR = 48_000;

/** The spectrum (magnitudes) of a stretch, Hann-windowed; `size` a power of two. */
const spectrum = (x: Float32Array, from: number, size: number): Float64Array => {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < size; i++) re[i] = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  return Float64Array.from({ length: size / 2 }, (_, i) => Math.hypot(re[i]!, im[i]!));
};
/** The loudest partial near `hz`, as a frequency (parabolic peak). */
const peakNear = (mag: Float64Array, size: number, hz: number, width = 0.06): number => {
  const lo = Math.floor((hz * (1 - width) * size) / SR);
  const hi = Math.ceil((hz * (1 + width) * size) / SR);
  let k = lo;
  for (let i = lo; i <= hi; i++) if (mag[i]! > mag[k]!) k = i;
  const a = Math.log(mag[k - 1]! + 1e-30);
  const b = Math.log(mag[k]! + 1e-30);
  const c = Math.log(mag[k + 1]! + 1e-30);
  return ((k + (0.5 * (a - c)) / (a - 2 * b + c)) * SR) / size;
};
const cents = (a: number, b: number): number => 1200 * Math.log2(a / b);
const rms = (x: Float32Array, from = 0, to = x.length): number => {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i]! * x[i]!;
  return Math.sqrt(e / Math.max(1, to - from));
};
const band = (mag: Float64Array, size: number, from: number, to: number): number => {
  let e = 0;
  for (let i = Math.floor((from * size) / SR); i < Math.min(mag.length, Math.ceil((to * size) / SR)); i++) e += mag[i]! * mag[i]!;
  return e;
};
const db = (x: number): number => 10 * Math.log10(x + 1e-30);

describe('the glass (the bed\'s note, rebuilt from the game\'s recording)', () => {
  const hz = 185;
  const x = renderGlass([{ at: 0.05, dur: 1, hz, vel: 1 }], 3, SR, 3);
  it('is in tune, with the one overtone 2.76 times above it, about 21 dB down', () => {
    const size = 1 << 15;
    const mag = spectrum(x, Math.round(0.05 * SR), size);
    expect(Math.abs(cents(peakNear(mag, size, hz), hz))).toBeLessThan(4);
    const over = peakNear(mag, size, hz * GLASS.partial, 0.03);
    expect(over / hz).toBeCloseTo(2.76, 1);
    const level = 20 * Math.log10(mag[Math.round((over * size) / SR)]! / mag[Math.round((hz * size) / SR)]!);
    // (over the whole ring the overtone, which dies sooner, reads a few dB lower than at the strike)
    expect(level).toBeGreaterThan(-32);
    expect(level).toBeLessThan(-18);
  });
  it('arrives without a click and rings as the recording does: 20 dB down after about 0.6 seconds', () => {
    const at = (t: number): number => rms(x, Math.round((0.05 + t) * SR), Math.round((0.05 + t + 0.03) * SR));
    expect(Math.abs(x[Math.round(0.05 * SR)]!)).toBeLessThan(0.01);
    const drop = 20 * Math.log10(at(0.62) / at(0.02));
    expect(drop).toBeGreaterThan(-24);
    expect(drop).toBeLessThan(-16);
    expect(at(2.6)).toBeLessThan(1e-4);
  });
  it('is the same every time', () => {
    expect(renderGlass([{ at: 0.05, dur: 1, hz, vel: 1 }], 3, SR, 3)).toEqual(x);
  });
});

describe('the pad (a string machine and its chorus)', () => {
  const hz = 277.18;
  const [l, r] = renderPad([{ at: 0.1, dur: 4, hz, vel: 0.7 }], 9, SR, 5);
  it('is in tune and dark: almost nothing above 3 kHz, and no low end under the bed', () => {
    const size = 1 << 16;
    const mag = spectrum(l, Math.round(2 * SR), size);
    expect(Math.abs(cents(peakNear(mag, size, hz), hz))).toBeLessThan(8);
    const all = band(mag, size, 20, 20_000);
    expect(db(band(mag, size, 3000, 20_000) / all)).toBeLessThan(-35);
    expect(db(band(mag, size, 20, 120) / all)).toBeLessThan(-25);
  });
  it('swells in slowly and lets go slowly: never struck, never cut', () => {
    const at = (t: number): number => rms(l, Math.round(t * SR), Math.round((t + 0.1) * SR));
    // (a tenth of a second in it is not yet a third of what it will be)
    expect(at(0.2) / at(2.5)).toBeLessThan(0.35);
    expect(at(1.5) / at(2.5)).toBeGreaterThan(0.6);
    // one second after the key is let go it is still there; five seconds after, gone
    expect(at(5.1) / at(3.9)).toBeGreaterThan(0.08);
    expect(at(8.8) / at(3.9)).toBeLessThan(0.02);
  });
  it('THE CHORUS: the two ears are not the same, and the sound moves', () => {
    let same = 0;
    let el = 0;
    let er = 0;
    for (let i = SR; i < 4 * SR; i++) {
      same += l[i]! * r[i]!;
      el += l[i]! * l[i]!;
      er += r[i]! * r[i]!;
    }
    const corr = same / Math.sqrt(el * er);
    expect(corr).toBeLessThan(0.95);
    expect(corr).toBeGreaterThan(0.2);
    expect(Math.abs(db(el / er))).toBeLessThan(1.5);
  });
  it('is the same every time, and another seed drifts another way', () => {
    const again = renderPad([{ at: 0.1, dur: 4, hz, vel: 0.7 }], 9, SR, 5);
    expect(again[0]).toEqual(l);
    expect(renderPad([{ at: 0.1, dur: 4, hz, vel: 0.7 }], 9, SR, 6)[0]).not.toEqual(l);
  });
});

describe('the pluck (a folded sine through a low-pass gate)', () => {
  const hz = 740;
  const hard = renderPluck([{ at: 0.05, dur: 0.2, hz, vel: 0.95 }], 3, SR, 7);
  const softly = renderPluck([{ at: 0.05, dur: 0.2, hz, vel: 0.35 }], 3, SR, 7);
  it('is in tune once the knock has settled', () => {
    const size = 1 << 13;
    const mag = spectrum(hard, Math.round(0.09 * SR), size);
    expect(Math.abs(cents(peakNear(mag, size, hz), hz))).toBeLessThan(8);
  });
  it('is struck, and lets go the way a struck thing does: fast, then slowly', () => {
    const at = (t: number): number => rms(hard, Math.round((0.05 + t) * SR), Math.round((0.05 + t + 0.01) * SR));
    const peak = Math.max(at(0.002), at(0.006), at(0.012));
    expect(20 * Math.log10(at(0.15) / peak)).toBeLessThan(-9);
    // but it is not a click: a tenth of it still rings a third of a second on
    expect(20 * Math.log10(at(0.35) / peak)).toBeGreaterThan(-32);
    expect(at(2.8)).toBeLessThan(1e-4);
  });
  it('struck harder it is brighter, not only louder (the gate opens loudness and brightness together)', () => {
    const size = 1 << 12;
    const bright = (x: Float32Array): number => {
      const mag = spectrum(x, Math.round(0.05 * SR), size);
      return band(mag, size, 1500, 12_000) / band(mag, size, 100, 12_000);
    };
    expect(bright(hard)).toBeGreaterThan(bright(softly) * 2);
    // (the fold turns loudness into overtones, as it does on the real thing: harder is hardly louder on a meter)
    expect(rms(hard, 0, SR)).toBeGreaterThan(rms(softly, 0, SR));
  });
  it('has no digital fizz: on its highest note nothing above 14 kHz within 50 dB', () => {
    const high = renderPluck([{ at: 0.01, dur: 0.2, hz: 1480, vel: 1 }], 1, SR, 2);
    const size = 1 << 13;
    const mag = spectrum(high, Math.round(0.01 * SR), size);
    expect(db(band(mag, size, 14_000, 24_000) / band(mag, size, 100, 24_000))).toBeLessThan(-50);
  });
  it('is the same every time', () => {
    expect(renderPluck([{ at: 0.05, dur: 0.2, hz, vel: 0.95 }], 3, SR, 7)).toEqual(hard);
  });
});

describe('the record: wobble, colour, crackle', () => {
  const tone = (seconds: number, hz: number): Float32Array => Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => 0.1 * Math.sin((2 * Math.PI * hz * i) / SR));
  /** The pitch of a wobbled sine, in cents from where it should be, block by block (zero crossings). */
  const pitchTrack = (x: Float32Array, hz: number, blockSeconds: number): number[] => {
    const out: number[] = [];
    const block = Math.round(blockSeconds * SR);
    for (let from = SR / 10; from + block < x.length - SR / 10; from += block) {
      let first = -1;
      let last = -1;
      let count = 0;
      for (let i = from; i < from + block; i++) {
        if (x[i - 1]! < 0 && x[i]! >= 0) {
          const at = i - 1 + -x[i - 1]! / (x[i]! - x[i - 1]!);
          if (first < 0) first = at;
          else count++;
          last = at;
        }
      }
      out.push(cents((count * SR) / (last - first), hz));
    }
    return out;
  };

  it('THE WOBBLE is very slight: the pitch moves a few cents, once a turn of the record, and is right on average', () => {
    const moved = wobble([tone(20, 1000)], SR, { seed: 4 })[0]!;
    const track = pitchTrack(moved, 1000, 0.1);
    const top = Math.max(...track.map(Math.abs));
    expect(top).toBeGreaterThan(1.5);
    expect(top).toBeLessThan(4.5);
    expect(Math.abs(track.reduce((a, b) => a + b, 0) / track.length)).toBeLessThan(0.15);
    // once a turn: what it does now it does again 1.8 seconds later (the slower wander aside)
    const turn = Math.round(60 / VINYL.rpm / 0.1);
    let alike = 0;
    for (let i = 0; i + turn < track.length; i++) alike += track[i]! * track[i + turn]!;
    expect(alike / track.reduce((a, b) => a + b * b, 0)).toBeGreaterThan(0.5);
    // and nothing is lost or made louder
    expect(Math.abs(20 * Math.log10(rms(moved, SR, 19 * SR) / rms(tone(20, 1000), SR, 19 * SR)))).toBeLessThan(0.05);
  });

  it('each ear reads exactly what it would alone (the delay curve is worked out once for both: battery pass, 2026-12-15)', () => {
    const n = SR;
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      l[i] = Math.sin(i * 0.031) * 0.4;
      r[i] = Math.sin(i * 0.017 + 1) * 0.3;
    }
    const both = wobble([l, r], SR, { seed: 6, startSeconds: 37 });
    const leftAlone = wobble([l], SR, { seed: 6, startSeconds: 37 })[0]!;
    const rightAlone = wobble([r], SR, { seed: 6, startSeconds: 37 })[0]!;
    expect(both).toHaveLength(2);
    expect(Buffer.from(both[0]!.buffer).equals(Buffer.from(leftAlone.buffer))).toBe(true);
    expect(Buffer.from(both[1]!.buffer).equals(Buffer.from(rightAlone.buffer))).toBe(true);
    // channels of different lengths each keep their own length
    const [long, short] = wobble([l, r.subarray(0, n / 2)], SR, { seed: 6 });
    expect(long!.length).toBe(n);
    expect(short!.length).toBe(n / 2);
    expect(Buffer.from(short!.buffer).equals(Buffer.from(wobble([r.subarray(0, n / 2)], SR, { seed: 6 })[0]!.buffer))).toBe(true);
  });

  it('both ears move together (it is the record that wobbles, not the room)', () => {
    const x = tone(4, 600);
    const [l, r] = wobble([x, x], SR, { seed: 9 });
    expect(l).toEqual(r);
  });

  it('in a looping clip the wobble comes round whole: no seam', () => {
    const loop = 7.3;
    const n = Math.round(loop * SR);
    // a tone that itself fits the loop exactly, played for two turns of it
    const hz = Math.round(440 * loop) / loop;
    const twice = Float32Array.from({ length: 2 * n }, (_, i) => 0.1 * Math.sin((2 * Math.PI * hz * i) / SR));
    const moved = wobble([twice], SR, { seed: 4, loopSeconds: loop })[0]!;
    let worst = 0;
    for (let i = 2000; i < n - 10; i += 7) worst = Math.max(worst, Math.abs(moved[i]! - moved[i + n]!));
    expect(worst).toBeLessThan(2e-4);
  });

  it('a stream\'s sections carry on from each other: the wobble is the same wherever a stretch starts', () => {
    const x = tone(6, 500);
    const whole = wobble([x], SR, { seed: 2, startSeconds: 100 })[0]!;
    // the same tone, the second half only, told where it starts (500 Hz fits the half exactly)
    const half = wobble([x.subarray(3 * SR)], SR, { seed: 2, startSeconds: 103 })[0]!;
    let worst = 0;
    for (let i = 2000; i < 2 * SR; i += 5) worst = Math.max(worst, Math.abs(whole[3 * SR + i]! - half[i]!));
    expect(worst).toBeLessThan(2e-4);
  });

  it('THE COLOUR takes the top off and the rumble out, and leaves the middle alone', () => {
    const level = (hz: number): number => {
      const x = tone(1, hz);
      const before = rms(x, SR / 2, SR);
      colour([x], SR);
      return 20 * Math.log10(rms(x, SR / 2, SR) / before);
    };
    expect(Math.abs(level(500))).toBeLessThan(0.5);
    expect(level(12_000)).toBeLessThan(-6);
    expect(level(12_000)).toBeGreaterThan(-16);
    expect(level(20)).toBeLessThan(-6);
  });

  it('THE CRACKLE is dust, not rain: a few ticks a second, nearly all of them tiny, far under the music', () => {
    const seconds = 30;
    const [l, r] = crackle(seconds * SR, SR, { seed: 11 });
    expect(l).not.toEqual(r);
    expect(crackle(seconds * SR, SR, { seed: 11 })[0]).toEqual(l);
    expect(crackle(seconds * SR, SR, { seed: 12 })[0]).not.toEqual(l);
    // ticks: moments that stand clear of the hiss
    const floor = rms(l) * 0.5 + VINYL.hiss * 6;
    let ticks = 0;
    let loud = 0;
    let top = 0;
    for (let i = 0; i < l.length; i++) {
      const v = Math.max(Math.abs(l[i]!), Math.abs(r[i]!));
      top = Math.max(top, v);
      if (v > floor) {
        ticks++;
        if (v > VINYL.tick * 2) loud++;
        i += Math.round(0.02 * SR);
      }
    }
    expect(ticks / seconds).toBeGreaterThan(1);
    expect(ticks / seconds).toBeLessThan(9);
    expect(loud / ticks).toBeLessThan(0.25);
    // the music's own notes peak near 0.3; the loudest pop is far under that, the dust further still
    expect(top).toBeLessThan(0.03);
    expect(20 * Math.log10(rms(l) / 0.06)).toBeLessThan(-34);
  });

  it('a looping clip\'s crackle wraps: a tick at the very end rings on at the start', () => {
    const n = SR * 4;
    const open = crackle(n, SR, { seed: 5 });
    const looped = crackle(n, SR, { seed: 5, loop: true });
    // the same dust; only what ran past the end differs (it is at the start now)
    let differs = 0;
    // (a scratch's later turns, which a clip that does not loop simply drops, come round too)
    for (let i = SR; i < n; i++) if (Math.abs(open[0][i]! - looped[0][i]!) > 1e-9) differs++;
    expect(differs).toBeLessThan(n / 10);
    expect(looped[0]).not.toEqual(open[0]);
  });
});
