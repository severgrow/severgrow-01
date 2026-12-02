// CONTENT STUDIO — loudness for social video (pure maths on samples; no audio API here).
//
// Platforms play clips at about -14 LUFS. This module measures a mix the way ITU-R BS.1770 does
// (K-weighting, 400 ms blocks, two gates), brings it to the target, and holds every peak under a
// ceiling with a look-ahead limiter, so a clip is as loud as its neighbours and never clips.

export const TARGET_LUFS = -14;
/** The highest sample a finished mix may hold, in dBFS: headroom for the AAC encoder and the platforms' own re-encode. */
export const CEILING_DB = -1.5;
export const MIX_SAMPLE_RATE = 48_000;

const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-12));
const lin = (d: number): number => 10 ** (d / 20);

type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** The two K-weighting filters of BS.1770 for a sample rate (the published 48 kHz design, re-derived). */
const kWeighting = (sampleRate: number): [Biquad, Biquad] => {
  // stage 1: the high shelf that models the head
  const f0 = 1681.974450955533;
  const G = 3.999843853973347;
  const Q = 0.7071752369554196;
  const K = Math.tan((Math.PI * f0) / sampleRate);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  const a0 = 1 + K / Q + K * K;
  const shelf: Biquad = { b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  // stage 2: the high-pass
  const f1 = 38.13547087602444;
  const Q1 = 0.5003270373238773;
  const K1 = Math.tan((Math.PI * f1) / sampleRate);
  const a01 = 1 + K1 / Q1 + K1 * K1;
  const high: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K1 * K1 - 1)) / a01, a2: (1 - K1 / Q1 + K1 * K1) / a01 };
  return [shelf, high];
};

const filter = (x: Float32Array, f: Biquad): Float32Array => {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    const out = f.b0 * v + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = out;
    y[i] = out;
  }
  return y;
};

/** Integrated loudness in LUFS (BS.1770-4 gating). Silence, or a mix too short to measure, is -Infinity. */
export const integratedLufs = (channels: readonly Float32Array[], sampleRate: number): number => {
  const [shelf, high] = kWeighting(sampleRate);
  const weighted = channels.map((c) => filter(filter(c, shelf), high));
  const block = Math.round(0.4 * sampleRate);
  const hop = Math.round(0.1 * sampleRate);
  const length = weighted[0]?.length ?? 0;
  const powers: number[] = [];
  for (let start = 0; start + block <= length; start += hop) {
    let sum = 0;
    for (const c of weighted) {
      let s = 0;
      for (let i = start; i < start + block; i++) s += c[i]! * c[i]!;
      sum += s / block;
    }
    powers.push(sum);
  }
  const loud = (p: number): number => -0.691 + 10 * Math.log10(Math.max(p, 1e-12));
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const absolute = powers.filter((p) => loud(p) > -70);
  if (!absolute.length) return -Infinity;
  const relative = loud(mean(absolute)) - 10;
  const gated = absolute.filter((p) => loud(p) > relative);
  return gated.length ? loud(mean(gated)) : -Infinity;
};

export const peakDb = (channels: readonly Float32Array[]): number => {
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]!));
  return db(peak);
};

/**
 * A look-ahead limiter: the gain falls before a peak arrives and recovers after it, so nothing
 * passes `ceilingDb` and nothing clicks. Returns new arrays; the input is not changed.
 */
export const limit = (channels: readonly Float32Array[], sampleRate: number, ceilingDb = CEILING_DB): Float32Array[] => {
  const n = channels[0]?.length ?? 0;
  const ceiling = lin(ceilingDb);
  const ahead = Math.max(1, Math.round(0.005 * sampleRate));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    for (const c of channels) peak = Math.max(peak, Math.abs(c[i]!));
    need[i] = peak > ceiling ? ceiling / peak : 1;
  }
  // the lowest gain needed anywhere in the next `ahead` samples (walk backwards with a slow release)
  const held = new Float32Array(n);
  const release = 1 / (0.08 * sampleRate);
  let windowMin = 1;
  let age = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (need[i]! <= windowMin || age >= ahead) {
      // re-scan only when the old minimum has left the window
      if (age >= ahead && need[i]! > windowMin) {
        windowMin = 1;
        for (let j = i; j < Math.min(n, i + ahead); j++) windowMin = Math.min(windowMin, need[j]!);
      } else windowMin = need[i]!;
      age = 0;
    }
    age++;
    held[i] = windowMin;
  }
  for (let i = 1; i < n; i++) held[i] = Math.min(held[i]!, held[i - 1]! + release);
  // smooth the steps over the look-ahead window; an average of lower bounds is still a lower bound
  const gain = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += held[i]!;
    if (i >= ahead) sum -= held[i - ahead]!;
    gain[i] = Math.min(need[i]!, sum / Math.min(i + 1, ahead));
  }
  return channels.map((c) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = c[i]! * gain[i]!;
    return out;
  });
};

export type Mastered = { channels: Float32Array[]; lufs: number; peakDb: number; gainDb: number };

/**
 * Bring a mix to the target loudness and hold its peaks under the ceiling. Two passes: the limiter
 * takes a little loudness back, so the second pass makes up for it. A silent mix is returned as is.
 */
export const master = (channels: readonly Float32Array[], sampleRate: number, targetLufs = TARGET_LUFS, ceilingDb = CEILING_DB): Mastered => {
  let out: Float32Array[] = channels.map((c) => new Float32Array(c));
  const first = integratedLufs(out, sampleRate);
  if (!Number.isFinite(first)) return { channels: out, lufs: first, peakDb: peakDb(out), gainDb: 0 };
  let total = 0;
  for (let pass = 0; pass < 3; pass++) {
    const now = integratedLufs(out, sampleRate);
    const step = Math.max(-40, Math.min(40, targetLufs - now));
    if (Math.abs(step) < 0.1) break;
    total += step;
    const g = lin(step);
    out = limit(out.map((c) => c.map((v) => v * g)), sampleRate, ceilingDb);
  }
  return { channels: out, lufs: integratedLufs(out, sampleRate), peakDb: peakDb(out), gainDb: total };
};

/** A short fade at both ends, so a clip (and a loop) never starts or stops on a click. */
export const fadeEdges = (channels: readonly Float32Array[], sampleRate: number, ms = 12): void => {
  const n = Math.round((ms / 1000) * sampleRate);
  for (const c of channels) {
    for (let i = 0; i < Math.min(n, c.length); i++) {
      c[i] = c[i]! * (i / n);
      c[c.length - 1 - i] = c[c.length - 1 - i]! * (i / n);
    }
  }
};

/** 16-bit PCM WAV bytes (for the command-line exporter and as a sidecar). */
export const wavBytes = (channels: readonly Float32Array[], sampleRate: number): Uint8Array => {
  const n = channels[0]?.length ?? 0;
  const ch = channels.length;
  const bytes = new Uint8Array(44 + n * ch * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i);
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + n * ch * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, n * ch * 2, true);
  let at = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, channels[c]![i]!));
      view.setInt16(at, Math.round(v * 32767), true);
      at += 2;
    }
  }
  return bytes;
};
