/**
 * EACH SET'S SOUND ACCENT (owner, 2026-12-03, skins suggestion #6: "a very quiet per-set sound accent
 * layered on the grow sound").
 *
 * One tiny voice per set, laid UNDER the game's own landing sound when a tile grows: a leaf rustle
 * for Garden, an ember crackle for Volcano, a drip for Ocean, a bubble blip for Toxic, a spore puff
 * for Cap, a wind hiss for Dune, a soft pluck for Sakura and a chime for Void. They are synthesized
 * here, not recorded: nothing to download, and each is baked ONCE into a short mono buffer the first
 * time it plays (ui/sound.ts `accent`), so playing one costs a buffer source and a gain node — the
 * same rule as the sound bank (ui/sound-bank.ts).
 *
 * Pure: a seeded generator, never the browser's random source, no clock. The same kind always bakes the same samples.
 * Quiet by construction: every buffer peaks at ACCENT_PEAK and plays through the effects bus at a
 * low gain (ACCENT_GAIN), so it colours the landing and never competes with it.
 */
import type { TerritoryId } from './forestAsh.js';

export const ACCENT_KINDS = ['rustle', 'crackle', 'drip', 'blip', 'puff', 'hiss', 'pluck', 'chime'] as const;
export type AccentKind = (typeof ACCENT_KINDS)[number];

const BY_SET: Readonly<Record<TerritoryId, AccentKind>> = {
  forest: 'rustle', ash: 'crackle', water: 'drip', toxic: 'blip', cap: 'puff', dune: 'hiss', sakura: 'pluck', void: 'chime',
};
/** The accent a set's growing tile adds to the landing sound. */
export const accentFor = (set: TerritoryId): AccentKind => BY_SET[set];

/** The longest accent. The landing sound is ~100-200 ms; an accent never outlasts it by much. */
export const ACCENT_MAX_MS = 320;
/** Every buffer's loudest sample. */
export const ACCENT_PEAK = 0.35;
/** The gain an accent plays at on the effects bus (quiet: the landing sound stays in front). */
export const ACCENT_GAIN = 0.2; // owner, 2026-12-03: "not trying to be too loud" (was 0.32)

/**
 * THE ACCENTS THAT HAVE A PITCH play notes of the game's key (F sharp minor pentatonic: F# A B C# E,
 * the notes of every tile, tap and of the music). They were written a minor third higher, for the
 * key the game had before its sounds were tuned down (ui/recorded.ts SOUND_TUNE), and were left
 * there: a C and a G-D-G that no other sound in the game plays (sound audit, 2026-12-12).
 */
export const ACCENT_NOTES = Object.freeze({
  /** Sakura's pluck: A5. */
  pluck: [880] as readonly number[],
  /** Void's chime: E6, B6, E7. */
  chime: [1318.51, 1975.53, 2637.02] as readonly number[],
});

/**
 * The low voice (the Cut's and the winning card's second note): a fourth down. The pitched accents
 * stay on the game's five notes there too (A5 to E5; E6 B6 E7 to B5 F#6 B6), so nothing is retuned.
 */
export const ACCENT_LOW = 0.75;

/** A seeded LCG giving -1..1. */
const noise = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
};
/** One-pole low-pass coefficient for a cutoff in Hz. */
const pole = (hz: number, rate: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);

type Recipe = { ms: number; level: number; fill: (out: Float32Array, rate: number) => void };

/** Attack then exponential decay, `t` in seconds. */
const env = (t: number, attack: number, tau: number) => (t < attack ? t / attack : Math.exp(-(t - attack) / tau));

const RECIPES: Readonly<Record<AccentKind, Recipe>> = {
  // Garden: a dry leaf rustle — band-limited noise in three quick swells.
  rustle: { ms: 130, level: 0.85, fill: (out, rate) => {
    const n = noise(11), lo = pole(600, rate), hi = pole(3200, rate);
    let a = 0, b = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, x = n();
      a += lo * (x - a); b += hi * (x - b);
      const swell = 0.55 + 0.45 * Math.sin(t * 2 * Math.PI * 28) ** 2;
      out[i] = (b - a) * env(t, 0.006, 0.04) * swell;
    }
  } },
  // Volcano: an ember crackle — five tiny sparks of bright noise.
  crackle: { ms: 190, level: 0.8, fill: (out, rate) => {
    const n = noise(23), lp = pole(1800, rate);
    const pops = [0, 0.031, 0.067, 0.104, 0.15], amps = [1, 0.6, 0.8, 0.45, 0.35];
    let a = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, x = n();
      a += lp * (x - a);
      let v = 0;
      for (let k = 0; k < pops.length; k++) if (t >= pops[k]!) v += amps[k]! * Math.exp(-(t - pops[k]!) / 0.0025);
      out[i] = (x - a) * v;
    }
  } },
  // Ocean: one droplet — a sine sliding up.
  drip: { ms: 100, level: 0.7, fill: (out, rate) => {
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, f = 700 * Math.pow(1600 / 700, Math.min(1, t / 0.06));
      ph += (2 * Math.PI * f) / rate;
      out[i] = Math.sin(ph) * env(t, 0.003, 0.025);
    }
  } },
  // Toxic: two bubbles popping up.
  blip: { ms: 150, level: 0.7, fill: (out, rate) => {
    const bubbles = [{ at: 0, from: 320, to: 620 }, { at: 0.075, from: 400, to: 760 }];
    for (const bb of bubbles) {
      let ph = 0;
      for (let i = Math.floor(bb.at * rate); i < out.length; i++) {
        const t = i / rate - bb.at;
        if (t > 0.07) break;
        ph += (2 * Math.PI * (bb.from + (bb.to - bb.from) * (t / 0.05))) / rate;
        out[i]! += Math.sin(ph) * env(t, 0.004, 0.018) * (bb.at ? 0.7 : 1);
      }
    }
  } },
  // Cap: a soft spore puff — low, rounded noise.
  puff: { ms: 160, level: 0.8, fill: (out, rate) => {
    const n = noise(37), lp = pole(900, rate);
    let a = 0, b = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      a += lp * (n() - a); b += lp * (a - b);
      out[i] = b * env(t, 0.018, 0.045);
    }
  } },
  // Dune: a wind hiss — airy high noise that swells in and fades.
  hiss: { ms: 300, level: 0.75, fill: (out, rate) => {
    const n = noise(53), lo = pole(1500, rate), hi = pole(7000, rate);
    let a = 0, b = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, x = n();
      a += lo * (x - a); b += hi * (x - b);
      out[i] = (b - a) * Math.sin(Math.PI * Math.min(1, t / 0.3)) ** 2;
    }
  } },
  // Sakura: a soft pluck — a high triangle-like tone with a faint octave.
  pluck: { ms: 230, level: 0.6, fill: (out, rate) => {
    for (let i = 0; i < out.length; i++) {
      const t = i / rate, w = 2 * Math.PI * ACCENT_NOTES.pluck[0]! * t;
      out[i] = (Math.sin(w) + Math.sin(3 * w) / 9 + 0.25 * Math.sin(2 * w)) * env(t, 0.004, 0.055);
    }
  } },
  // Void: a small glassy chime — three high partials ringing out.
  chime: { ms: 310, level: 0.55, fill: (out, rate) => {
    const [low, mid, high] = ACCENT_NOTES.chime as [number, number, number];
    const partials = [[low, 1], [mid, 0.5], [high, 0.3]] as const;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      let v = 0;
      for (const [f, g] of partials) v += g * Math.sin(2 * Math.PI * f * t) * env(t, 0.003, 0.09 / (f / low));
      out[i] = v;
    }
  } },
};

/** Bakes one accent at `rate` Hz: mono samples, peak-normalised, ending in silence (no click). */
export const renderAccent = (kind: AccentKind, rate: number): Float32Array => {
  const recipe = RECIPES[kind];
  const out = new Float32Array(Math.round((recipe.ms / 1000) * rate));
  recipe.fill(out, rate);
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0 ? (ACCENT_PEAK * recipe.level) / peak : 0;
  const fade = Math.min(out.length, Math.round(0.008 * rate));
  for (let i = 0; i < out.length; i++) {
    const tail = out.length - 1 - i;
    out[i] = out[i]! * scale * (tail < fade ? tail / fade : 1);
  }
  return out;
};
