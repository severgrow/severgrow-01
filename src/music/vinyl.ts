// THE SCORE — the finish on the whole of the music: a record, slightly worn, on a good turntable.
//
// Owner, 2026-12-12: "Slight retro color style vinyl crack and very slight wobble on the master of
// the whole music."
//
// Three things, all on the MUSIC only (the game's own taps and clicks stay clean and exactly on time):
//
//   * THE WOBBLE. A record that is not punched dead centre is a hair fast and a hair slow once
//     every turn: 33 1/3 turns a minute, so once every 1.8 seconds ("wow"). Under it a slower
//     wander, and over it a much smaller, faster shiver ("flutter"). Done the way it happens: the
//     music is read back at a speed that moves by a few cents, both ears together.
//   * THE COLOUR. The top rolled off, the rumble out, and the loudest moments leaning very gently
//     into saturation.
//   * THE CRACKLE. Dust: small ticks at random, most of them barely there, now and then one that
//     can be heard, each a little to one side; a scratch comes round again on the next turns, as it
//     does on a record; and under it the faint hiss of the groove.
//
// Pure and deterministic: the same seed gives the same record.
import { lcg, soft } from './synth.js';

export const VINYL = Object.freeze({
  /** Turns a minute. */
  rpm: 100 / 3,
  /** How far the pitch moves, in cents either way: once a turn, the slow wander under it, the fast shiver over it. */
  wowCents: 2.2,
  driftCents: 1.1,
  driftHz: 0.13,
  flutterCents: 0.45,
  flutterHz: 6.3,
  /** The colour: the top comes off above this, the rumble below that, and the lean into saturation. */
  lowpassHz: 7200,
  highpassHz: 45,
  drive: 2.5,
  /** Ticks a second, and how loud a plain tick is (as a fraction of full scale; the music peaks near 0.1). */
  ticksPerSecond: 4.5,
  tick: 0.0042,
  /** One tick in this many is a pop (lower, longer, louder); one in this many is a scratch that comes round again. */
  popEvery: 45,
  scratchEvery: 9,
  /** The groove's hiss (fraction of full scale, RMS). */
  hiss: 0.00016,
});

const TWO_PI = Math.PI * 2;
const CENT = Math.LN2 / 1200;

export type WobbleOptions = {
  seed?: number;
  /** Where on the record this stretch starts, in seconds (a stream's sections carry on from each other). */
  startSeconds?: number;
  /** A looping clip: its length, so the wobble comes round whole and the loop has no seam. */
  loopSeconds?: number;
};

/**
 * THE WOBBLE: both channels read back at a speed that moves by a few cents. The same length back.
 * (The music arrives about half a millisecond late: the delay the wobble moves around.)
 */
export const wobble = (channels: readonly Float32Array[], sampleRate: number, o: WobbleOptions = {}): Float32Array[] => {
  const rand = lcg((o.seed ?? 1) ^ 0x33a1);
  const t0 = o.startSeconds ?? 0;
  const turn = VINYL.rpm / 60;
  // in a loop every movement fits a whole number of times
  const fit = (hz: number): number => (o.loopSeconds ? Math.max(1, Math.round(hz * o.loopSeconds)) / o.loopSeconds : hz);
  const parts = [
    { hz: fit(turn), cents: VINYL.wowCents, phase: rand() * TWO_PI },
    { hz: fit(VINYL.driftHz), cents: VINYL.driftCents, phase: rand() * TWO_PI },
    { hz: fit(VINYL.flutterHz), cents: VINYL.flutterCents, phase: rand() * TWO_PI },
  ];
  // a speed that moves by c cents at f Hz is a delay that swings by c / (2 pi f)
  const swing = parts.map((p) => ((p.cents * CENT) / (TWO_PI * p.hz)) * sampleRate);
  const centre = swing.reduce((a, b) => a + b, 0) + 3;
  // The delay curve is the same for every channel (the record turns once for both), so it is
  // worked out ONCE per sample and read for each channel: the cosines were most of this step's cost,
  // paid twice (battery pass, 2026-12-15; the same sums, so the same samples bit for bit).
  const outs = channels.map((c) => new Float32Array(c.length));
  const longest = channels.reduce((m, c) => Math.max(m, c.length), 0);
  for (let i = 0; i < longest; i++) {
    const t = t0 + i / sampleRate;
    let d = centre;
    for (let k = 0; k < parts.length; k++) d += swing[k]! * Math.cos(TWO_PI * parts[k]!.hz * t + parts[k]!.phase);
    const pos = i - d;
    const i0 = Math.floor(pos);
    const f = pos - i0;
    for (let ch = 0; ch < channels.length; ch++) {
      const c = channels[ch]!;
      const n = c.length;
      if (i >= n || i0 < 1 || i0 + 2 >= n) continue;
      const a = c[i0 - 1]!;
      const b = c[i0]!;
      const cc = c[i0 + 1]!;
      const dd = c[i0 + 2]!;
      outs[ch]![i] = b + 0.5 * f * (cc - a + f * (2 * a - 5 * b + 4 * cc - dd + f * (3 * (b - cc) + dd - a)));
    }
  }
  return outs;
};

/** THE COLOUR: rumble out, top off, the peaks leaning into saturation. In place. */
export const colour = (channels: readonly Float32Array[], sampleRate: number): void => {
  const lp = 1 - Math.exp((-TWO_PI * VINYL.lowpassHz) / sampleRate);
  const hp = 1 - Math.exp((-TWO_PI * VINYL.highpassHz) / sampleRate);
  for (const c of channels) {
    let a = 0;
    let b = 0;
    let low = 0;
    for (let i = 0; i < c.length; i++) {
      const x = soft(c[i]! * VINYL.drive) / VINYL.drive;
      a += (x - a) * lp;
      b += (a - b) * lp;
      low += (b - low) * hp;
      c[i] = b - low;
    }
  }
};

export type CrackleOptions = { seed?: number; /** Wrap what runs past the end back onto the start (a looping clip). */ loop?: boolean; amount?: number; /** Dust only: no pops, and no scratch that comes round again (with the band: nothing in the music keeps time but the players). */ dust?: boolean };

/** THE CRACKLE: `n` samples of dust and hiss, left and right, to be added to the music. */
export const crackle = (n: number, sampleRate: number, o: CrackleOptions = {}): [Float32Array, Float32Array] => {
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  if (n === 0) return [left, right];
  const rand = lcg((o.seed ?? 1) ^ 0xc4ac);
  const amount = o.amount ?? 1;
  const turn = Math.round((60 / VINYL.rpm) * sampleRate);
  const put = (at: number, amp: number, hz: number, tau: number, pan: number, phase: number): void => {
    const len = Math.ceil(tau * 7 * sampleRate);
    const d = Math.exp(-1 / (tau * sampleRate));
    const w = (TWO_PI * hz) / sampleRate;
    let e = amp;
    for (let i = 0; i < len; i++) {
      let k = at + i;
      if (k >= n) {
        if (!o.loop) break;
        k %= n;
      }
      const v = e * Math.sin(w * i + phase);
      left[k] = left[k]! + v * (1 - pan);
      right[k] = right[k]! + v * pan;
      e *= d;
    }
  };
  let at = 0;
  let count = 0;
  for (;;) {
    at += Math.round((-Math.log(1 - rand() * 0.999999) / VINYL.ticksPerSecond) * sampleRate);
    if (at >= n) break;
    count++;
    const pop = Math.floor(rand() * VINYL.popEvery) === 0 && !o.dust;
    const scratch = !pop && !o.dust && Math.floor(rand() * VINYL.scratchEvery) === 0;
    // most ticks are barely there: the size falls off steeply
    const size = rand() ** 3;
    const amp = VINYL.tick * amount * (pop ? 2.6 + rand() * 1.6 : 0.25 + 2.2 * size);
    const hz = pop ? 240 + rand() * 500 : 1700 + rand() * 3800;
    const tau = pop ? 0.0016 + rand() * 0.0016 : 0.00012 + rand() * 0.00035;
    const pan = 0.5 + (rand() - 0.5) * 0.7;
    const phase = rand() * TWO_PI;
    put(at, amp, hz, tau, pan, phase);
    if (scratch) {
      // the same mark comes under the needle again, a few turns running, a little different each time
      const turns = 2 + Math.floor(rand() * 4);
      for (let k = 1; k <= turns; k++) {
        const again = at + k * turn + Math.round((rand() - 0.5) * 0.004 * sampleRate);
        if (again >= n && !o.loop) break;
        put(again % n, amp * (0.55 + rand() * 0.5), hz * (0.9 + rand() * 0.2), tau, pan, phase);
      }
    }
  }
  void count;
  // the groove: a faint band of hiss, not the same in the two ears
  let seedL = (0x1f123bb5 ^ (o.seed ?? 1)) >>> 0;
  let seedR = (0x5a17c0de ^ (o.seed ?? 1)) >>> 0;
  const lp = 1 - Math.exp((-TWO_PI * 5200) / sampleRate);
  const hp = 1 - Math.exp((-TWO_PI * 700) / sampleRate);
  const level = VINYL.hiss * amount * 3.2;
  let al = 0;
  let ar = 0;
  let bl = 0;
  let br = 0;
  // (run in before the start, so a loop's hiss does not begin from nothing)
  for (let i = -2048; i < n; i++) {
    seedL = (Math.imul(seedL, 1664525) + 1013904223) >>> 0;
    seedR = (Math.imul(seedR, 1664525) + 1013904223) >>> 0;
    al += ((seedL / 2147483648 - 1) - al) * lp;
    ar += ((seedR / 2147483648 - 1) - ar) * lp;
    bl += (al - bl) * hp;
    br += (ar - br) * hp;
    if (i >= 0) {
      left[i] = left[i]! + (al - bl) * level;
      right[i] = right[i]! + (ar - br) * level;
    }
  }
  return [left, right];
};
