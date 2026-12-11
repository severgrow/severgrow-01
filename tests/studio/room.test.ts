// CONTENT STUDIO — the long room in plain maths: the bed's own room, applied to the melody.
import { describe, expect, it } from 'vitest';
import { LEAD_ROOM, fft, roomImpulse, roomWet, setInRoom } from '../../src/studio/room.js';
import { leadLayer } from '../../src/studio/synth.js';
import { LEAD, leadSeed } from '../../src/studio/melody.js';

const SR = 48_000;
const rms = (x: Float32Array | Float64Array, from = 0, to = x.length): number => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
};
const db = (v: number): number => 20 * Math.log10(v + 1e-15);
/** Read from the bed's room as released, before this file existed: [l[1], l[1000], l[48000], r[1], r[1000], r[48000]]. */
const PINNED = [-0.00000259253, 0.00152808, 0.000649685, 0.00000243772, 0.00181473, 0.00165257];

describe('the room', () => {
  it('is six seconds of decaying noise, different in each ear, the same every time', () => {
    const [l, r] = roomImpulse(SR, 6);
    expect(l.length).toBe(SR * 6);
    expect(roomImpulse(SR, 6)[0]).toEqual(l);
    // each ear carries one unit of energy
    for (const ear of [l, r]) expect(rms(ear) ** 2 * ear.length).toBeCloseTo(1, 3);
    // it swells in (nothing at the very start), and has fallen about 60 dB by the end
    expect(Math.abs(l[0]!)).toBe(0);
    expect(db(rms(l, SR * 5.8, SR * 6) / rms(l, SR * 0.1, SR * 0.3))).toBeLessThan(-45);
    expect(db(rms(l, SR * 5.8, SR * 6) / rms(l, SR * 0.1, SR * 0.3))).toBeGreaterThan(-70);
    let same = 0;
    for (let i = 0; i < 2000; i++) if (l[SR + i] === r[SR + i]) same++;
    expect(same).toBeLessThan(20);
  });

  it('pins the first numbers the bed\'s convolver has always been given', () => {
    // (the bed's sound must not move: these were read from the room before this file existed)
    const [l, r] = roomImpulse(SR, 6);
    expect([l[1], l[1000], l[48_000], r[1], r[1000], r[48_000]].map((v) => Number(v!.toPrecision(6)))).toEqual(PINNED);
  });
});

describe('the fast transform', () => {
  it('goes there and back', () => {
    const re = Float64Array.from({ length: 1024 }, (_, i) => Math.sin(i * 0.37) + (i % 7) * 0.1);
    const im = new Float64Array(1024);
    const was = Float64Array.from(re);
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 1024; i++) expect(re[i]).toBeCloseTo(was[i]!, 9);
  });

  it('finds a tone where it is', () => {
    const n = 4096;
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 100 * i) / n));
    const im = new Float64Array(n);
    fft(re, im);
    expect(Math.hypot(re[100]!, im[100]!)).toBeCloseTo(n / 2, 6);
    expect(Math.hypot(re[101]!, im[101]!)).toBeLessThan(1e-6);
  });
});

describe('the melody\'s send into the room', () => {
  /** A soft burst of a tone at `at` seconds in eight seconds of silence. */
  const burst = (hz: number, at = 0.5, seconds = 8): Float32Array => {
    const x = new Float32Array(SR * seconds);
    const n = Math.round(SR * 0.25);
    for (let i = 0; i < n; i++) x[Math.round(at * SR) + i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR) * Math.sin((Math.PI * i) / n) ** 2;
    return x;
  };

  it('is the true room: the same as multiplying it out sample by sample, within a hair', () => {
    // the slow, obvious way, on a short stretch: every sample of the send times every sample of the room
    const send = burst(600, 0.05, 1.2);
    const [wl] = roomWet(send, SR, 6);
    const [il] = roomImpulse(SR, 6);
    const at = [0.3, 0.5, 0.8, 1.1].map((t) => Math.round(t * SR));
    let worst = 0;
    let size = 0;
    for (const n of at) {
      for (let k = 0; k < 400; k += 7) {
        let direct = 0;
        for (let i = 0; i <= n + k; i++) direct += send[i]! * il[n + k - i]!;
        worst = Math.max(worst, Math.abs(direct - wl[n + k]!));
        size = Math.max(size, Math.abs(direct));
      }
    }
    expect(db(worst / size)).toBeLessThan(-40);
  });

  it('rings on for seconds after the sound, dying away; and is nothing before it', () => {
    const send = burst(500);
    const [l, r] = roomWet(send, SR, 6);
    expect(l.length).toBe(send.length);
    expect(db(rms(l, 0, Math.round(0.45 * SR)) / rms(l, SR, SR * 2))).toBeLessThan(-50);
    const early = rms(l, SR, SR * 2);
    const late = rms(l, SR * 5, SR * 6);
    expect(db(late / early)).toBeLessThan(-25);
    expect(db(late / early)).toBeGreaterThan(-55);
    // a different run in each ear: wide, not the same thing twice
    let dot = 0;
    for (let i = SR; i < SR * 3; i++) dot += l[i]! * r[i]!;
    expect(Math.abs(dot / (rms(l, SR, SR * 3) * rms(r, SR, SR * 3) * SR * 2))).toBeLessThan(0.3);
  });

  it('carries the level a convolver would: a unit-energy room gives back about what goes in', () => {
    // steady noise-like input (many tones): the room's output power is close to the input's
    const x = new Float32Array(SR * 12);
    for (let i = 0; i < x.length; i++) x[i] = 0.1 * (Math.sin(i * 0.031) + Math.sin(i * 0.0473 + 1) + Math.sin(i * 0.0712 + 2) + Math.sin(i * 0.0933 + 3));
    const [l] = roomWet(x, SR, 6);
    expect(Math.abs(db(rms(l, SR * 7, SR * 11) / rms(x, SR * 7, SR * 11)))).toBeLessThan(6);
  });

  it('is the same every time, and silent for silence', () => {
    const send = burst(700);
    expect(roomWet(send, SR, 6)[0]).toEqual(roomWet(send, SR, 6)[0]);
    const [l, r] = roomWet(new Float32Array(SR * 2), SR, 6);
    expect(rms(l)).toBe(0);
    expect(rms(r)).toBe(0);
  });
});

describe('the melody set in the room', () => {
  const tone = (hz: number, seconds = 8, from = 0.5, len = 1): Float32Array => {
    const x = new Float32Array(SR * seconds);
    const n = Math.round(SR * len);
    for (let i = 0; i < n; i++) x[Math.round(from * SR) + i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / SR) * Math.min(1, i / 2000, (n - i) / 2000);
    return x;
  };

  it('keeps the note itself and adds the room behind it, quieter, ringing on', () => {
    const dry = tone(440);
    const [l, r] = setInRoom(dry, dry, SR);
    expect(l.length).toBe(dry.length);
    expect(r.length).toBe(dry.length);
    // while the note sounds it is mostly the note (a held pure tone is the room's loudest case: it adds up to 3 dB or so)
    const during = rms(l, SR * 0.8, SR * 1.4);
    expect(Math.abs(db(during / rms(dry, SR * 0.8, SR * 1.4)))).toBeLessThan(4);
    // after it stops only the room is left: clearly there, clearly behind
    const after = rms(l, SR * 1.7, SR * 2.7);
    expect(db(after / during)).toBeLessThan(-8);
    expect(db(after / during)).toBeGreaterThan(-30);
    // and still dying away seconds later
    expect(db(rms(l, SR * 6, SR * 7) / after)).toBeLessThan(-20);
  });

  it('carries no rumble: what is under the lowest note is taken out', () => {
    const low = tone(40);
    const [l] = setInRoom(low, low, SR);
    expect(db(rms(l, SR * 0.8, SR * 1.4) / rms(low, SR * 0.8, SR * 1.4))).toBeLessThan(-18);
    expect(LEAD_ROOM.highpass).toBeLessThan(LEAD.rootHz);
  });

  it('sends only the dark part of the sound into the room', () => {
    const bright = tone(5200);
    const dark = tone(600);
    const tail = (x: Float32Array): number => {
      const [l] = setInRoom(x, x, SR);
      return db(rms(l, SR * 1.8, SR * 2.8) / rms(x, SR * 0.8, SR * 1.4));
    };
    expect(tail(bright)).toBeLessThan(tail(dark) - 15);
  });

  it('is the same every time', () => {
    const dry = tone(500, 3);
    expect(setInRoom(dry, dry, SR)[1]).toEqual(setInRoom(dry, dry, SR)[1]);
  });
});

describe('a clip\'s whole lead layer', () => {
  const clip = { number: 7, durationMs: 12_000, sounds: [{ name: 'flip', step: 2 }, { name: 'place', step: 0 }] };
  const make = (c = clip): Float32Array[] | null => leadLayer(c.durationMs, { seed: leadSeed(c), pick: c.number }, SR);

  it('is as long as the clip, left and right, with its tail folded back onto the start', () => {
    const layer = make()!;
    expect(layer).toHaveLength(2);
    expect(layer[0]!.length).toBe(Math.ceil((clip.durationMs / 1000) * SR));
    // the room and the echoes of the end ring under the beginning: the first moment is not silence
    expect(rms(layer[0]!, 0, SR * 0.05)).toBeGreaterThan(0);
    // and the loop has no step where the end meets the start
    const l = layer[0]!;
    let biggest = 0;
    for (let i = 1; i < l.length; i++) biggest = Math.max(biggest, Math.abs(l[i]! - l[i - 1]!));
    expect(Math.abs(l[0]! - l[l.length - 1]!)).toBeLessThanOrEqual(biggest);
  });

  it('is the same samples for the same clip, and other samples for another', () => {
    const a = make()!;
    expect(make()![0]).toEqual(a[0]);
    const b = make({ ...clip, number: 8 })!;
    let differ = 0;
    for (let i = 0; i < a[0]!.length; i += 97) if (a[0]![i] !== b[0]![i]) differ++;
    expect(differ).toBeGreaterThan(1000);
  });

  it('is nothing at all for a clip too short to hold a phrase', () => {
    expect(make({ ...clip, durationMs: LEAD.minMs - 200 })).toBeNull();
  });

  it('is quick: a twenty-second clip in well under what the browser took for a second room', () => {
    const t = performance.now();
    make({ ...clip, durationMs: 20_000 });
    expect(performance.now() - t).toBeLessThan(4000);
  });
});
