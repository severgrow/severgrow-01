// JUICE PASS 2: EVERY BUZZ OBEYS THE HOUSE RULE (owner, 2026-12-15; docs/JUICE-PLUS.md). The rule is
// the owner's LIGHT AND RARE (2026-11-05): every pulse at most 24 ms, every pattern under a quarter
// second, and only while sound is on (2026-12-01). Two places broke it: a Big cut buzzed [30, 40, 60]
// and the live-duel layer called the phone directly, past the sound gate. On /test every buzz now
// goes through ONE door (`vibrate` in ui/sound.ts) that keeps it light; the live game is unchanged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { LIGHT, lightPattern } from '../src/juice-plus/haptic-rules.js';
import { HAPTICS } from '../src/logic/feedback.js';
import { effectBudget } from '../src/logic/juice.js';
import { setHapticsGate, vibrate } from '../src/ui/sound.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const pulses = (p: number | readonly number[]) => (typeof p === 'number' ? [p] : p.filter((_, i) => i % 2 === 0));
const total = (p: number | readonly number[]) => (typeof p === 'number' ? p : p.reduce((a, b) => a + b, 0));

describe('the light rule', () => {
  it('leaves a pattern that already obeys it exactly as it was', () => {
    for (const p of Object.values(HAPTICS)) expect(lightPattern(p)).toEqual(typeof p === 'number' ? p : [...p]);
    expect(lightPattern(12)).toBe(12);
  });

  it('caps every pulse at 24 ms and the whole pattern under a quarter second', () => {
    for (const p of [[30, 40, 60], 80, [60, 60, 120], [20, 100, 20, 100, 20, 100, 20]] as const) {
      const out = lightPattern(p);
      expect(Math.max(...pulses(out))).toBeLessThanOrEqual(LIGHT.pulseMaxMs);
      expect(total(out)).toBeLessThan(LIGHT.patternMaxMs);
      expect(pulses(out).length).toBeGreaterThan(0);
    }
  });

  it('a Big cut still buzzes three beats, only lighter', () => {
    const big = effectBudget('big', 'normal', false).vibrate!;
    expect(lightPattern(big)).toEqual([24, 40, 24]);
  });

  it('never ends on a pause', () => {
    const out = lightPattern([20, 100, 20, 100, 20, 100, 20]);
    expect(Array.isArray(out) && out.length % 2 === 1).toBe(true);
  });
});

describe('the one door', () => {
  const sent: unknown[] = [];
  const setPath = (pathname: string) => Object.defineProperty(globalThis, 'location', { value: { pathname }, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p: unknown) => { sent.push(p); return true; } }, configurable: true });
  afterEach(() => { sent.length = 0; setHapticsGate(null); setPath('/'); });

  it('on /test a heavy pattern goes out light', () => {
    setPath('/test/');
    vibrate(true, [30, 40, 60]);
    expect(sent).toEqual([[24, 40, 24]]);
  });

  it('on the live game it goes out as it always did', () => {
    setPath('/');
    vibrate(true, [30, 40, 60]);
    expect(sent).toEqual([[30, 40, 60]]);
  });

  it('the live-duel layer buzzes through the door on /test, so the sound gate holds there too', () => {
    const src = read('../src/online/live/mount.ts');
    expect(src).toMatch(/juicePlusOn\(\)\s*\?\s*vibrate\(/);
  });
});
