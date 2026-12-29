// JUICE PASS 1: the apps tap with the phone's own haptics (/test and test app builds; docs/look/JUICE-PLUS.md).
// The one buzz door (`vibrate`, ui/sound.ts) hands a pattern here first. Inside an iPhone or Android
// app with Capacitor's Haptics plugin, each pulse becomes one native tap at its own moment, its
// weight picked by the pulse's length; the pauses are only gaps. Anywhere else nothing happens here
// and the door falls back to the browser's buzz. The pattern is already light (haptic-rules.ts), so
// the timers are few and end within a quarter second.
import { shellHaptics } from '../platform/platform.js';
import { juicePlusOn } from '../switches.js';

export type ImpactStyle = 'LIGHT' | 'MEDIUM' | 'HEAVY';

/** The tap's weight for a pulse of `ms`: the game's pulses run 3-24 ms. */
export const impactStyle = (ms: number): ImpactStyle => (ms <= 8 ? 'LIGHT' : ms <= 16 ? 'MEDIUM' : 'HEAVY');

/** One tap per pulse (the even entries), at the moment the pulse would start. */
export const impactPlan = (pattern: number | readonly number[]): { at: number; style: ImpactStyle }[] => {
  const parts = typeof pattern === 'number' ? [pattern] : pattern;
  const out: { at: number; style: ImpactStyle }[] = [];
  let at = 0;
  parts.forEach((v, i) => {
    if (i % 2 === 0 && v > 0) out.push({ at, style: impactStyle(v) });
    at += Math.max(0, v);
  });
  return out;
};

/** Plays the pattern as native taps. False when there is no app plugin to play it on. */
export const playNative = (pattern: number | readonly number[], scope: object = globalThis): boolean => {
  const haptics = shellHaptics(scope);
  if (!haptics) return false;
  for (const tap of impactPlan(pattern)) {
    const fire = () => {
      try {
        void haptics.impact({ style: tap.style }).catch(() => undefined);
      } catch {
        /* a phone without a motor: fine */
      }
    };
    if (tap.at === 0) fire();
    else setTimeout(fire, tap.at);
  }
  return true;
};

/** Whether this copy can buzz at all: the browser's motor, or (with the pass on) the app's haptics. */
export const canBuzz = (scope: object = globalThis): boolean => {
  const nav = (scope as { navigator?: object }).navigator;
  return (!!nav && 'vibrate' in nav) || (juicePlusOn() && !!shellHaptics(scope));
};
