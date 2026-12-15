// JUICE PASS 2: every buzz obeys the owner's LIGHT AND RARE rule (2026-11-05; logic/feedback.ts):
// each pulse at most 24 ms, each pattern under a quarter second. `vibrate` in ui/sound.ts is the one
// door; on /test it passes every pattern through here. A pattern that already obeys is untouched.

export const LIGHT = Object.freeze({ pulseMaxMs: 24, patternMaxMs: 250 });

export function lightPattern(p: number | readonly number[]): number | number[] {
  if (typeof p === 'number') return Math.min(LIGHT.pulseMaxMs, Math.max(0, p));
  const out: number[] = [];
  let sum = 0;
  for (let i = 0; i < p.length; i++) {
    const v = i % 2 === 0 ? Math.min(LIGHT.pulseMaxMs, Math.max(0, p[i]!)) : Math.max(0, p[i]!);
    if (sum + v >= LIGHT.patternMaxMs) break;
    out.push(v);
    sum += v;
  }
  // a pattern never ends on a pause (it would only delay nothing)
  if (out.length % 2 === 0) out.pop();
  return out.length ? out : Math.min(LIGHT.pulseMaxMs, Math.max(0, p[0] ?? 0));
}
