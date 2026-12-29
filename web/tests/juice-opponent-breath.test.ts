// JUICE PASS 10: THE OPPONENT'S TURN BREATHES (owner, 2026-12-15; docs/look/JUICE-PLUS.md). While the bot
// or a remote player takes longer than a beat, the board said nothing but WAIT. On /test the
// opponent's home settles ONCE (a hair down and back) when their turn has run past a beat, never a
// loop, and not at all with motion off, while the page is hidden, or if the turn already moved on.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPP_BREATH, mountOpponentBreath } from '../src/juice-plus/opponent-breath.js';
import { mountTurnRim } from '../src/player/turn-rim.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');

const rig = (opts: { motion?: boolean; hidden?: boolean } = {}) => {
  const animate = vi.fn();
  const home = { animate } as unknown as Element;
  const breathe = mountOpponentBreath({ home: () => home, motionOn: () => opts.motion ?? true, hidden: () => opts.hidden ?? false });
  return { animate, breathe };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the breath', () => {
  it('small and finite: a hair, once, and longer than a beat before it starts', () => {
    expect(OPP_BREATH.px).toBeGreaterThan(0);
    expect(OPP_BREATH.px).toBeLessThanOrEqual(3);
    expect(OPP_BREATH.afterMs).toBeGreaterThanOrEqual(1000);
    expect(OPP_BREATH.ms).toBeLessThanOrEqual(1200);
  });

  it('a long opponent turn settles the home exactly once', () => {
    const { animate, breathe } = rig();
    breathe('opponent');
    vi.advanceTimersByTime(OPP_BREATH.afterMs - 1);
    expect(animate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(animate).toHaveBeenCalledTimes(1);
    const [, timing] = animate.mock.calls[0]!;
    expect(timing).toMatchObject({ duration: OPP_BREATH.ms, iterations: 1, composite: 'add' });
  });

  it('a quick opponent turn: nothing', () => {
    const { animate, breathe } = rig();
    breathe('opponent');
    vi.advanceTimersByTime(OPP_BREATH.afterMs / 2);
    breathe('you');
    vi.advanceTimersByTime(30_000);
    expect(animate).not.toHaveBeenCalled();
  });

  it('each new opponent turn may breathe once again', () => {
    const { animate, breathe } = rig();
    breathe('opponent'); vi.advanceTimersByTime(OPP_BREATH.afterMs);
    breathe('you'); breathe('opponent'); vi.advanceTimersByTime(OPP_BREATH.afterMs);
    expect(animate).toHaveBeenCalledTimes(2);
  });

  it('motion off or the page hidden: nothing', () => {
    for (const o of [{ motion: false }, { hidden: true }]) {
      const { animate, breathe } = rig(o);
      breathe('opponent'); vi.advanceTimersByTime(30_000);
      expect(animate).not.toHaveBeenCalled();
    }
  });
});

describe('wiring', () => {
  it('the rim tells a listener only when its state changes', () => {
    const seen: string[] = [];
    const publish = mountTurnRim({ dataset: {}, style: { setProperty: () => {} } }, (s) => seen.push(s));
    const turn = { phase: 'ACT', turnPlayer: 1 as const };
    publish(turn, 0, false); publish(turn, 0, false); publish({ ...turn, turnPlayer: 0 }, 0, true);
    expect(seen).toEqual(['opponent', 'you']);
  });
  it('main.ts hands the breath to the rim on /test only', () => {
    expect(read("../src/main.ts")).toMatch(/mountTurnRim\(document\.body, juicePlusOn\(\) \? mountOpponentBreath\(/);
  });
});
