// Phase 0: motion is a closed vocabulary.
// Exactly two tempo tokens, four derived/legacy durations, two easings, and the pinned table.
// A new raw duration or curve has nowhere legal to go: this test fails if one appears.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EASE, EASE_SPECIAL, MOTION, PINNED, TEMPO, motionAllowed, oppDealMs } from '../src/logic/motion.js';
import { OPP_THROW } from '../src/ui/effects.js';
import { REPLAY_SPEED, replayDurationScale } from '../src/logic/opponent.js';
import { styleSource } from './helpers/style-source.js';

const source = readFileSync(new URL('../src/logic/motion.ts', import.meta.url), 'utf8');
const css = styleSource();
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();
const declarations = (prefix: string): string[] =>
  [...css.matchAll(new RegExp(`--${prefix}-([\\w-]+):`, 'g'))].map((m) => m[1]!);

// OWNER CHANGED THE VALUES (0.75 polish pass, 2026-11-04: "Tighten all in-game animations ... shorter,
// crisper, precise, tactile; never bouncy or floaty"). This test pins the NEW numbers: tempo 96/336 ->
// 80/264, the pinned beats about a fifth shorter, and the settle curve's overshoot 1.1 -> 1.03.
describe('motion tokens', () => {
  it('has exactly two tempo tokens: ack and consequence', () => {
    expect(TEMPO).toEqual({ ack: 80, consequence: 264 });
    expect(Object.keys(TEMPO)).toEqual(['ack', 'consequence']);
  });

  it('derives quick and moment, and keeps the legacy names at today’s numbers', () => {
    expect(MOTION).toEqual({
      ack: 80,
      consequence: 264,
      tap: 80,
      quick: 160,
      move: 264,
      moment: 568,
    });
    expect(MOTION.quick).toBe(TEMPO.ack * 2);
    expect(MOTION.moment).toBe(TEMPO.consequence * 2 + TEMPO.ack / 2);
    expect(MOTION.tap).toBe(TEMPO.ack);
    expect(MOTION.move).toBe(TEMPO.consequence);
  });

  it('the thrown card lands inside the throw step: a 200 ms flight within the 312 ms wait (fix 32359b5)', () => {
    expect(PINNED.throwFlight).toBeLessThan(PINNED.throw);
  });

  // OWNER, 2026-11-20: "also speed up all the throw fly animations - including the new one. keep
  // them as they are, but theyll feel snappier when theyll be a bit quicker." Every throw flight is
  // 80% of what it was, with its shape untouched: the flight 248 -> 200 ms (-19.4%) and the human
  // flick 420 -> 336 ms (-20%). The opponent's reveal+arc (80+260) is 64+208 in ui/effects.ts.
  it('every throw flight is about a fifth quicker (owner, 2026-11-20)', () => {
    expect(PINNED.throwFlight).toBe(200);
    expect(PINNED.boomerang).toBe(336);
    expect(PINNED.throwFlight / 248).toBeGreaterThan(0.75);
    expect(PINNED.throwFlight / 248).toBeLessThan(0.85);
    expect(PINNED.boomerang / 420).toBeCloseTo(0.8, 5);
    // still visible: a card can never be asked to cross the screen in less than 150 ms
    expect(PINNED.throwFlight).toBeGreaterThan(150);
    expect(PINNED.boomerang).toBeGreaterThan(250);
  });

  it('the opponent\'s throw is the same beat, a fifth quicker (the reveal:arc shape is kept)', () => {
    expect(OPP_THROW).toEqual({ reveal: 64, arc: 208, quickReveal: 36, quickArc: 140 });
    expect((OPP_THROW.reveal + OPP_THROW.arc) / (80 + 260)).toBeCloseTo(0.8, 5);
    expect(OPP_THROW.reveal / OPP_THROW.arc).toBeCloseTo(80 / 260, 3);
    expect(OPP_THROW.quickReveal / OPP_THROW.quickArc).toBeCloseTo(45 / 175, 3);
  });

  // OWNER DIRECTION (2026-11-12): the card dealt to the opponent at the end of a replayed turn was
  // too slow (a replay plays at 60% of live speed, which stretched 280 ms to ~467 ms). The deal now
  // has a wall-clock CEILING, and it may never be slower than the player's own draw.
  it('a card dealt to the opponent is never slower than my own draw (owner, 2026-11-12)', () => {
    expect(PINNED.oppDeal).toBeLessThanOrEqual(PINNED.humanDraw);
    expect(PINNED.oppDeal).toBeGreaterThan(0);
    // Live, async and replay all use the same faster beat (owner: "the same faster beat").
    expect(oppDealMs(1, false)).toBe(PINNED.oppDeal);
    expect(oppDealMs(1, true)).toBe(130);
    // The in-game replay scales the clock by 1/0.6 = 1.667: 280 -> 467 before, the ceiling after.
    expect(Math.round(280 * replayDurationScale(REPLAY_SPEED))).toBe(467);
    expect(oppDealMs(replayDurationScale(REPLAY_SPEED), false)).toBe(PINNED.oppDeal);
    // Slow speed x replay is the worst case: still the same short beat, never the 747 ms it was.
    expect(oppDealMs(1.6 * replayDurationScale(REPLAY_SPEED), false)).toBe(PINNED.oppDeal);
    // Fast speed keeps its own quicker beat, and Speed Off stays instant.
    expect(oppDealMs(0.5, false)).toBe(140);
    expect(oppDealMs(0, false)).toBe(28);
    // The ceiling can never be exceeded by any scale.
    for (const f of [0.1, 0.5, 1, 1.6, 2, 4]) expect(oppDealMs(f, false)).toBeLessThanOrEqual(PINNED.oppDeal);
  });

  it('pins the choreography that must never drift', () => {
    expect(PINNED).toEqual({
      humanDraw: 312,
      throw: 312,
      throwFlight: 200,
      // ADDED (2026-11-20): a Bomb's landing beat is the recorded replay's own strike beat
      // (logic/strike.ts) — 2 x the throw beat — flown, held and faded instead of the old
      // flight + dead-air hold, so the step is no longer than it was. See ui/effects.ts flyCard.
      bombBeat: 624,
      // OWNER CHANGED THE VALUE (2026-11-08): the throw's own beat. 620 for the six-leg boomerang, then
      // 500 for the one-flick throw ("quick - but satisfying, not annoying"); OWNER CHANGED IT AGAIN
      // (2026-11-12): "lighter - snappy" and it "can be quicker" -> 420. OWNER, 2026-11-20: every
      // throw flight a fifth quicker -> 336.
      boomerang: 336,
      // OWNER ADDED THE VALUE (2026-11-12): the wall-clock ceiling for the opponent's dealt card.
      oppDeal: 240,
      liveReveal: 600,
      displayDwell: 1000,
      lessonDwell: 2000,
      // OWNER CHANGED THE VALUES (Beta 0.8, 2026-11-06: "slow down big blasts or big cuts", "Recommended
      // 2s is good"; Bloom "Slower, ~0.3 s apart"; opponent "Same weight, a touch slower"). See
      // HANDOFF-0.8.md.
      cutCap: 2000,
      flash: 60,
      hitStopShort: 48,
      hitStop: 80,
      ripple: 56,
      growHold: 120,
      growOverlap: 0.5,
      // A Bloom's tiles land 1.14 of a move apart: 0.3 s at the 264 ms move (was 0.8, 2026-11-05; 0.5
      // before that). Other multi-tile reveals keep growOverlap's 0.5.
      bloomGap: 1.14,
      /** Big and Huge cuts ripple slower, one ring every 80 / 96 ms (Small and Severe keep `ripple`). */
      rippleBig: 80,
      rippleHuge: 96,
      // OWNER CHANGED THE VALUES (2026-12-31: "blast feels too fast -- should have more waiting time and drop typa
      // thing --- nothing too crazy but heavier impact feel"): the Bombs rise, hang and drop before anything
      // falls; a ring every 84 ms (was 64), up to 1.9 s for the biggest (was 1.5).
      blastLift: 170,
      blastHang: 330,
      blastDrop: 130,
      blastStop: 110,
      blastRing: 84,
      blastMax: 1900,
      /** The opponent's moves play 10% slower than mine: same weight, easier to follow. */
      opponentPace: 1.1,
    });
  });

  it('has one easing family: standard and settle over the same control points', () => {
    expect(EASE).toEqual({
      standard: 'cubic-bezier(0.2, 0.9, 0.2, 1)',
      settle: 'cubic-bezier(0.2, 0.9, 0.2, 1.03)',
      out: 'cubic-bezier(0.2, 0.9, 0.2, 1)',
      spring: 'cubic-bezier(0.2, 0.9, 0.2, 1.03)',
    });
    expect(EASE.out).toBe(EASE.standard);
    expect(EASE.spring).toBe(EASE.settle);
    // The only other allowed curves are the two continuous-special cases, never a new curve.
    expect(EASE_SPECIAL).toEqual({ marquee: 'linear', led: 'steps(1)' });
    expect(source.match(/cubic-bezier/g)?.length).toBe(2);
  });

  it('the CSS durations are the same two tokens and the same derivations', () => {
    expect(token('dur-ack')).toBe('80ms');
    expect(token('dur-consequence')).toBe('264ms');
    expect(token('dur-tap')).toBe('var(--dur-ack)');
    expect(token('dur-quick')).toBe('calc(var(--dur-ack) * 2)');
    expect(token('dur-move')).toBe('var(--dur-consequence)');
    expect(token('dur-moment')).toBe('calc(var(--dur-consequence) * 2 + var(--dur-ack) / 2)');
  });

  it('a new top-rank halo arrives on the move beat, not a half-second fade', () => {
    expect(css).toMatch(/\.top-glow\.glow-in \{\s*animation: glow-in var\(--dur-move\) var\(--ease-out\) both;/);
  });

  it('a newly painted hex clicks once on the move beat and then stays still', () => {
    expect(css).toMatch(/\.draw-ghost\.arrive \{\s*transform-box: fill-box;\s*transform-origin: center;\s*animation: ghost-click var\(--dur-move\) var\(--ease-spring\) both;\s*\}/);
    expect(css).toMatch(/\.draw-ghost\.arrive \.ghost-tile \{\s*animation: none;\s*\}/);
    expect(css).not.toMatch(/draw-ghost\.arrive \.ghost-tile \{[^}]*ghost-breathe/);
  });

  it('the score bar eases on the move beat and does not spring past the score', () => {
    expect(css).toMatch(/\.race-fill \{[^}]*transition:\s*--share var\(--dur-move\) var\(--ease-standard\);/);
    expect(css).not.toMatch(/cubic-bezier\(0\.34,\s*1\.4/);
  });

  it('the CSS easings are the same family', () => {
    expect(token('ease-standard')).toBe(EASE.standard);
    expect(token('ease-settle')).toBe(EASE.settle);
    expect(token('ease-out')).toBe('var(--ease-standard)');
    expect(token('ease-spring')).toBe('var(--ease-settle)');
  });

  it('does not allow a new raw duration or easing token', () => {
    expect(new Set(declarations('dur'))).toEqual(new Set(['ack', 'consequence', 'quick', 'moment', 'tap', 'move']));
    expect(new Set(declarations('ease'))).toEqual(new Set(['standard', 'settle', 'out', 'spring']));
  });

  it('has one motion gate for Reduce motion and a zero time scale', () => {
    expect(motionAllowed(false, 1)).toBe(true);
    expect(motionAllowed(true, 1)).toBe(false);
    expect(motionAllowed(false, 0)).toBe(false);
  });
});
