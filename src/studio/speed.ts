// CONTENT STUDIO — THE SPEED OF A CLIP (pure; no I/O, no clocks).
//
// Owner, 2026-12-03: "add an option in studio ... to be able to control the speed if that isn't too
// complicated", and: "it's okay if some clips are 30-40s too".
//
// A clip's script is a timeline in milliseconds, and the picture is a pure function of a time on it.
// So speed is not written into the script at all: the SAME script is simply played faster or slower.
// The page and the exporter ask "which moment of the script is this moment of the played clip?", and
// the sounds are moved to their places in the played clip (each at its own pitch and length: a
// sound is moved, never stretched). Nothing of the game changes, and a clip at the usual speed is
// frame for frame the clip it always was.
import { lengthLimits } from './script.js';
import type { ClipScript } from './script.js';

/** The choices the page offers. `value` multiplies the pace: 1.25 plays the clip in four fifths of its time. */
export const SPEEDS = Object.freeze([
  Object.freeze({ value: 0.75, name: 'Slower (0.75×)' }),
  Object.freeze({ value: 1, name: 'Normal speed' }),
  Object.freeze({ value: 1.25, name: 'Faster (1.25×)' }),
  Object.freeze({ value: 1.5, name: 'Fastest (1.5×)' }),
]);

/** No clip plays longer than this, however slow (owner: "it's okay if some clips are 30-40s too"). */
export const LONGEST_MS = 42_000;

/** A speed the page offers, or the usual speed for anything else. */
export const cleanSpeed = (value: unknown): number => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && SPEEDS.some((s) => s.value === n) ? n : 1;
};

/** How long the clip plays at a speed, in ms. */
export const playedMs = (script: Pick<ClipScript, 'durationMs'>, speed: number): number => Math.round(script.durationMs / speed);

/** The moment of the script that is shown `played` ms into the played clip. */
export const scriptTime = (script: Pick<ClipScript, 'durationMs'>, speed: number, played: number): number => Math.max(0, Math.min(script.durationMs, played * speed));

/** How many frames the played clip has. */
export const frameCount = (script: Pick<ClipScript, 'durationMs'>, speed: number, fps: number): number => Math.round((playedMs(script, speed) / 1000) * fps);

/**
 * The end card has lifted 40 ms before a script ends (so the last frame is the first frame, and the
 * clip loops). A clip played faster steps more than 40 ms of script a frame, so its last frame is
 * held this close to the end: inside those 40 ms.
 */
const LAST_FRAME_WITHIN = 38;

/** The moment of the script that frame `i` of the played clip shows. */
export const frameTime = (script: Pick<ClipScript, 'durationMs'>, speed: number, fps: number, i: number): number => {
  const t = ((i * 1000) / fps) * speed;
  return i > 0 && i >= frameCount(script, speed, fps) - 1 ? Math.max(t, script.durationMs - LAST_FRAME_WITHIN) : t;
};

/** What the sound mixer reads of a script. */
export type SoundScript = Pick<ClipScript, 'durationMs' | 'sounds' | 'number' | 'loop'>;

/** The script's sounds, each at its place in the played clip. */
export const soundAtSpeed = (script: SoundScript, speed: number): SoundScript =>
  speed === 1
    ? script
    : { durationMs: playedMs(script, speed), sounds: script.sounds.map((cue) => ({ ...cue, at: cue.at / speed })), number: script.number, loop: script.loop };

/** How long a clip of this format may play at a speed: its usual limits at that pace, and never past the longest. */
export const lengthAtSpeed = (script: Pick<ClipScript, 'format'>, speed: number): { min: number; max: number } => {
  const limits = lengthLimits(script.format);
  if (speed === 1) return limits;
  return { min: Math.max(6_000, Math.round(limits.min / speed)), max: Math.min(LONGEST_MS, Math.round(limits.max / speed)) };
};
