// CONTENT STUDIO — the long dark room, in plain maths.
// (In src/music/ since 2026-12-12: the game's music uses it too, and the game never imports the
// Content Studio's files. src/studio/room.ts hands it on unchanged.)
//
// The bed is played into a six-second room: decaying noise, a different run for each ear, from
// fixed seeds (web/src/studio/audio.ts hands it to the browser's own convolver). The melody is set
// in that SAME room, but worked out here instead of in a second browser render, because:
//
//   * two such renders side by side do not give the same samples twice on the iPhone's engine
//     (measured in WebKit: the bed came out 6 dB different), and one after the other they double
//     the wait for a clip's sound;
//   * worked out here it is the same on every engine and every run, is tested in Node, and costs a
//     fraction: the melody's send into the room holds nothing above 3 kHz, so the room is applied
//     at a quarter of the sample rate (one long FFT), and brought back up.
//
// Pure and deterministic.

/**
 * THE ROOM: `seconds` of decaying noise for each ear (-60 dB at the end), swelling in over a tenth
 * of a second so a note is felt arriving, never heard struck. The same numbers, bit for bit, the
 * bed's convolver has always been given.
 */
export const roomImpulse = (sampleRate: number, seconds: number): [Float32Array, Float32Array] => {
  const len = Math.floor(sampleRate * seconds);
  const tau = len / 6.9;
  const ear = (first: number): Float32Array => {
    const data = new Float32Array(len);
    let seed = first;
    let energy = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const v = ((seed / 0xffffffff) * 2 - 1) * Math.exp(-i / tau) * Math.min(1, i / (sampleRate * 0.1));
      data[i] = v;
      energy += v * v;
    }
    const norm = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < len; i++) data[i] = data[i]! * norm;
    return data;
  };
  return [ear(0x3d91c7), ear(0x7a12e5)];
};

/** In-place radix-2 FFT of `re`/`im` (length a power of two); `inverse` also divides by the length. */
export const fft = (re: Float64Array, im: Float64Array, inverse = false): void => {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2 * Math.PI) / len;
    const stepR = Math.cos(ang);
    const stepI = Math.sin(ang);
    for (let start = 0; start < n; start += len) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k++) {
        const a = start + k;
        const b = a + half;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const next = wr * stepR - wi * stepI;
        wi = wr * stepI + wi * stepR;
        wr = next;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
  }
};

/** How far the rate is brought down for the room: 48 kHz becomes 12 kHz, which holds everything under 6 kHz. */
export const ROOM_STEP = 4;

/**
 * The low-pass used on the way down and on the way up: 95 taps, Blackman window. Half-way down at
 * 0.75 of the low rate's limit (4.5 kHz at 48 kHz): untouched to about 3 kHz, gone by 6 kHz, so
 * nothing folds back.
 */
const STEP_TAPS: Float64Array = (() => {
  const n = 95;
  const fc = 0.75 / ROOM_STEP; // the cut, as a fraction of the full rate's limit (half the sample rate)
  const taps = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const sinc = k === 0 ? fc : Math.sin(Math.PI * fc * k) / (Math.PI * k);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1));
    taps[i] = sinc * w;
    sum += taps[i]!;
  }
  for (let i = 0; i < n; i++) taps[i] = taps[i]! / sum;
  return taps;
})();

/** Low-pass and keep every `ROOM_STEP`th sample (the filter's delay is taken out). */
const stepDown = (x: Float32Array): Float64Array => {
  const n = Math.ceil(x.length / ROOM_STEP);
  const out = new Float64Array(n);
  const half = (STEP_TAPS.length - 1) / 2;
  for (let j = 0; j < n; j++) {
    const centre = j * ROOM_STEP;
    let acc = 0;
    const from = Math.max(0, centre - half);
    const to = Math.min(x.length - 1, centre + half);
    for (let i = from; i <= to; i++) acc += x[i]! * STEP_TAPS[i - centre + half]!;
    out[j] = acc;
  }
  return out;
};

/** Back up to the full rate: `length` samples (each low-rate sample feeds the taps that fall on it). */
const stepUp = (low: Float64Array, length: number): Float32Array => {
  const out = new Float32Array(length);
  const half = (STEP_TAPS.length - 1) / 2;
  for (let i = 0; i < length; i++) {
    // the low-rate samples whose (spread) positions reach sample i
    const first = Math.ceil((i - half) / ROOM_STEP);
    const last = Math.floor((i + half) / ROOM_STEP);
    let acc = 0;
    for (let j = Math.max(0, first); j <= last && j < low.length; j++) acc += low[j]! * STEP_TAPS[i - j * ROOM_STEP + half]!;
    out[i] = acc * ROOM_STEP;
  }
  return out;
};

type LowRoom = { size: number; re: [Float64Array, Float64Array]; im: [Float64Array, Float64Array] };
const lowRooms = new Map<string, LowRoom>();

/** The room at the low rate, already transformed for a given FFT size (kept: every clip of that size reuses it). */
const lowRoom = (sampleRate: number, seconds: number, size: number): LowRoom => {
  const key = `${sampleRate}|${seconds}|${size}`;
  const have = lowRooms.get(key);
  if (have) return have;
  const ears = roomImpulse(sampleRate, seconds);
  const re: Float64Array[] = [];
  const im: Float64Array[] = [];
  for (const ear of ears) {
    const low = stepDown(ear);
    const r = new Float64Array(size);
    // (a convolution at a rate M times lower sums M times fewer products: the room is scaled to match)
    for (let i = 0; i < low.length; i++) r[i] = low[i]! * ROOM_STEP;
    const m = new Float64Array(size);
    fft(r, m);
    re.push(r);
    im.push(m);
  }
  const made: LowRoom = { size, re: [re[0]!, re[1]!], im: [im[0]!, im[1]!] };
  // one size is enough to keep: clips of one batch are of a few lengths, and the rooms are large
  lowRooms.clear();
  lowRooms.set(key, made);
  return made;
};

/**
 * What the room gives back for `send` (one channel in, left and right out, the same length): the
 * reverberation only, without the sound itself. `send` should hold nothing above about 4 kHz.
 */
export const roomWet = (send: Float32Array, sampleRate: number, seconds: number): [Float32Array, Float32Array] => {
  const low = stepDown(send);
  const irLength = Math.ceil(Math.floor(sampleRate * seconds) / ROOM_STEP);
  let size = 1;
  while (size < low.length + irLength) size <<= 1;
  const room = lowRoom(sampleRate, seconds, size);
  const sr = new Float64Array(size);
  const si = new Float64Array(size);
  sr.set(low);
  fft(sr, si);
  const ear = (ch: 0 | 1): Float32Array => {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    const rr = room.re[ch];
    const ri = room.im[ch];
    for (let i = 0; i < size; i++) {
      re[i] = sr[i]! * rr[i]! - si[i]! * ri[i]!;
      im[i] = sr[i]! * ri[i]! + si[i]! * rr[i]!;
    }
    fft(re, im, true);
    return stepUp(re.subarray(0, low.length), send.length);
  };
  return [ear(0), ear(1)];
};

/**
 * How the lead sits in the bed's room: the note itself (cleared of anything under `highpass`), and
 * `send` of its dark part (under `sendLowpass`) played into the long room behind it.
 */
export const LEAD_ROOM = Object.freeze({ send: 0.5, sendLowpass: 3200, highpass: 150, seconds: 6 });

/** A second-order filter (the usual "cookbook" low-pass or high-pass, no peak at the corner), run over `x`. */
export const secondOrder = (x: Float32Array, kind: 'lowpass' | 'highpass', hz: number, sampleRate: number): Float32Array => {
  const w = (2 * Math.PI * Math.min(hz, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b1 = (kind === 'lowpass' ? 1 - cos : -(1 + cos)) / a0;
  const b0 = (kind === 'lowpass' ? (1 - cos) / 2 : (1 + cos) / 2) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const out = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    let y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    if (Math.abs(y) < 1e-20) y = 0;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    out[i] = y;
  }
  return out;
};

/**
 * SET IN THE ROOM: left and right as played, and the same length back, each cleared of rumble,
 * with the room's answer to their dark middle laid behind. The room is the bed's own, so the two
 * layers are heard in one space.
 */
export const setInRoom = (left: Float32Array, right: Float32Array, sampleRate: number, r: typeof LEAD_ROOM = LEAD_ROOM): [Float32Array, Float32Array] => {
  const l = secondOrder(left, 'highpass', r.highpass, sampleRate);
  const rr = secondOrder(right, 'highpass', r.highpass, sampleRate);
  const mid = new Float32Array(l.length);
  for (let i = 0; i < mid.length; i++) mid[i] = (l[i]! + (rr[i] ?? 0)) / 2;
  const [wl, wr] = roomWet(secondOrder(mid, 'lowpass', r.sendLowpass, sampleRate), sampleRate, r.seconds);
  // (two ears of one sound add up in the room as they would arriving from one place: by half each)
  for (let i = 0; i < l.length; i++) {
    l[i] = l[i]! + r.send * wl[i]!;
    rr[i] = rr[i]! + r.send * wr[i]!;
  }
  return [l, rr];
};
