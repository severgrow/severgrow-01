import { describe, expect, it } from 'vitest';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/index.js';
import { hunter, runDuel, wildMover, type Mover } from '../../src/sim/referee.js';

// THE RULEBOOK, WRITTEN TWICE (2026-12-30). src/sim/referee.ts implements docs/SPEC.md a second time without any of
// the engine's rule code; every move of these matches, and a dozen others a turn that may be against the rules, is
// judged by both. More: REFEREE_GAMES=2000 npx vitest run tests/properties/referee.test.ts
const GAMES = Number(process.env.REFEREE_GAMES ?? 24);

const play = (config: (i: number) => object, movers: (i: number) => [Mover, Mover], games = GAMES) => {
  const ends = new Set<string>();
  let refused = 0, judged = 0;
  for (let i = 0; i < games; i++) {
    const r = runDuel(9_000 + i, config(i), movers(i));
    ends.add(r.reason); refused += r.refused; judged += r.judged;
  }
  return { ends, refused, judged };
};

describe('the engine and the referee agree about everything', () => {
  it('on the normal board: moves, forbidden moves, cuts, both kinds of ending, saves and replays', () => {
    const r = play(() => ({}), (i) => (i % 2 ? [wildMover(i), hunter(i)] : [hunter(i), hunter(i + 500)]));
    expect([...r.ends].sort()).toEqual(['deck_exhaustion', 'strangle']);
    expect(r.refused).toBeGreaterThan(1000);
    expect(r.judged - r.refused).toBeGreaterThan(500);
  }, 120_000);

  it('on the boards of the levels', () => {
    play((i) => CAMPAIGN_LEVELS[(i * 4) % CAMPAIGN_LEVELS.length]!.config, (i) => [hunter(i), wildMover(i)]);
  }, 120_000);

  // Level 89 is the only board with rocks beside a home: rock counts as blocked in a Surround. That home must really fall.
  it('with rocks beside a home', () => {
    const config = CAMPAIGN_LEVELS.find((l) => l.number === 89)!.config;
    const fell = Array.from({ length: Math.max(12, GAMES / 2) }, (_, i) => runDuel(i, config, [wildMover(i), hunter(i + 500)])).filter((r) => r.reason === 'strangle' && r.winner === 1);
    expect(fell.length).toBeGreaterThan(0);
  }, 120_000);

  it('when the bots play', () => {
    const bot = (seed: number, level: number): Mover => (view, _legal, n) => chooseLevelAction(view, level as never, botSeed(seed, level, view.turnNumber, n));
    play(() => ({}), (i) => [bot(i, 1 + i * 2), bot(i, 2 + i * 2)], 4);
  }, 120_000);
});
