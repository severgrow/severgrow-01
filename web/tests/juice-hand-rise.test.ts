// JUICE PASS 11: YOUR TURN ARRIVES IN THE HAND (owner, 2026-12-15; docs/look/JUICE-PLUS.md). The turn-start
// light travels across the fan; on /test the cards you can play also rise a hair in the same wave
// (each on its own light's beat), the first time the turn shows them playable (after the draw), and
// the ones you can't stay down. It spends the glow's own time,
// runs once, moves only `translate` (added on top of a press), and is nothing with motion off.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HAND_RISE, riseFrames, risePlan } from '../src/juice-plus/hand-rise.js';
import { turnGlowPlan } from '../src/logic/turn-glow.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

describe('the rise', () => {
  it('a hair: a few pixels, never a lift', () => {
    expect(HAND_RISE.px).toBeGreaterThan(0);
    expect(HAND_RISE.px).toBeLessThanOrEqual(4);
    const f = riseFrames();
    expect(f[0]).toEqual({ translate: '0 0' });
    expect(f.at(-1)).toEqual({ translate: '0 0' });
    expect(f.some((k) => k.translate === `0 -${HAND_RISE.px}px`)).toBe(true);
  });

  it('only playable cards, each on its own light\'s beat, inside the glow\'s time', () => {
    const glow = turnGlowPlan(900, 6, true)!;
    const plan = risePlan([false, true, true, false, true, false], glow);
    expect(plan.map((p) => p.index)).toEqual([1, 2, 4]);
    for (const p of plan) {
      expect(p.delayMs).toBe(glow.stepMs * p.index);
      expect(p.delayMs + p.durationMs).toBeLessThanOrEqual(900);
    }
  });

  it('cards past the eighth share the eighth\'s beat, as the light does', () => {
    const glow = turnGlowPlan(900, 10, true)!;
    const plan = risePlan(Array(10).fill(true), glow);
    expect(plan[9]!.delayMs).toBe(glow.stepMs * 7);
  });

  it('no playable card: nothing moves', () => {
    expect(risePlan([false, false], turnGlowPlan(900, 2, true)!)).toEqual([]);
  });
});

describe('wiring', () => {
  it('the hand starts the rise once per turn, when it first shows playable cards (after the draw)', () => {
    // At the turn glow itself the turn is still in its Draw step and the board is busy, so no card
    // is playable yet: measured in the browser, the rise never fired there.
    const src = read('../src/app/hand.ts');
    expect(src).toMatch(/if \(juicePlusOn\(\) && usable\.size && !blocking\(\)\) \{/);
    expect(src).toMatch(/if \(turn !== riseTurn\) \{\s*riseTurn = turn;/);
    expect(src).toMatch(/turnGlowPlan\(turnGlowMs\(app\.timeScale\(\)\), n, motionOn\(\)\)/);
    expect(read('../src/app/step-player.ts')).not.toMatch(/riseHand/);
  });
  it('the rise adds to the press instead of replacing it', () => {
    expect(read('../src/juice-plus/hand-rise.ts')).toMatch(/composite: 'add'/);
  });
});
