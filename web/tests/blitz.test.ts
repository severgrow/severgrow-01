import { describe, expect, it } from 'vitest';
import {
  BLITZ_DEFAULT, BLITZ_DROP_BOT_LEVEL, BLITZ_FIRST_MAP, BLITZ_KEY, BLITZ_LAST_MAP, BLITZ_MAPS,
  BLITZ_BOT_LEVEL, BLITZ_TURN_MS, blitzAfterGame, blitzClockText, blitzNextFlipIn, blitzDeadlineAt, blitzRemainingMs, blitzStage, blitzTempo, blitzTempoLine,
  blitzTick, blitzTimeoutAction, blitzTimeoutResult, blitzTimeoutState,
  parseBlitzState, pickBlitzMap, readBlitzState, recordBlitzOutcome,
} from '../src/logic/blitz.js';
import type { BlitzState, BlitzStore } from '../src/logic/blitz.js';
import { DIFFICULTIES, hardOpponent } from '../src/logic/difficulty.js';
import { apply, newMatch, viewFor } from '../../src/engine/index.js';
import type { Card, State } from '../../src/engine/index.js';
import { mainSource } from './helpers/main-source.js';

/** The page's store is localStorage; the rule only needs get/set, so a Map is the honest fake. */
const fakeStore = (seed: Record<string, string> = {}) => {
  const data = new Map(Object.entries(seed));
  const store: BlitzStore = {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => { data.set(key, value); },
  };
  return { store, data };
};

describe('Blitz ladder (the only bot rule that is not the tier carry-over)', () => {
  it('starts at bot 9 and drops to 8 only on the SECOND loss in a row', () => {
    let state = BLITZ_DEFAULT;
    expect(state).toEqual({ level: 9, losses: 0 });

    state = blitzAfterGame(state, 'loss');
    expect(state).toEqual({ level: 9, losses: 1 }); // one loss: still 9

    state = blitzAfterGame(state, 'loss');
    expect(state).toEqual({ level: 8, losses: 2 }); // two in a row: 8

    state = blitzAfterGame(state, 'loss');
    state = blitzAfterGame(state, 'loss');
    expect(state.level).toBe(8); // further losses never climb back
  });

  it('returns to 9 on a win and starts the run again', () => {
    let state: BlitzState = { level: BLITZ_DROP_BOT_LEVEL, losses: 5 };
    state = blitzAfterGame(state, 'win');
    expect(state).toEqual({ level: 9, losses: 0 });
    // ... and two fresh losses are needed again
    expect(blitzAfterGame(blitzAfterGame(state, 'loss'), 'loss')).toEqual({ level: 8, losses: 2 });
  });

  it('a draw is neither: it ends the losing run but never raises 8 back to 9', () => {
    expect(blitzAfterGame({ level: 9, losses: 1 }, 'draw')).toEqual({ level: 9, losses: 0 });
    expect(blitzAfterGame({ level: 8, losses: 4 }, 'draw')).toEqual({ level: 8, losses: 0 });
    // a single loss after that draw stays at 8 (only a WIN returns to 9)
    expect(blitzAfterGame({ level: 8, losses: 0 }, 'loss')).toEqual({ level: 8, losses: 1 });
    expect(blitzAfterGame({ level: 8, losses: 1 }, 'win')).toEqual({ level: 9, losses: 0 });
  });

  it('persists across a reload and reads junk as the default', () => {
    const { store, data } = fakeStore();
    recordBlitzOutcome(store, true, 'loss');
    recordBlitzOutcome(store, true, 'loss');
    expect(JSON.parse(data.get(BLITZ_KEY)!)).toEqual({ level: 8, losses: 2 });

    // A reload starts from the serialized value, not from a module variable.
    const reloaded = readBlitzState(store);
    expect(reloaded).toEqual({ level: 8, losses: 2 });
    // A win is persisted too, so the next page load starts at 9.
    recordBlitzOutcome(store, true, 'win');
    expect(readBlitzState(store)).toEqual({ level: 9, losses: 0 });

    expect(parseBlitzState(null)).toEqual(BLITZ_DEFAULT);
    expect(parseBlitzState('not json')).toEqual(BLITZ_DEFAULT);
    expect(parseBlitzState(JSON.stringify({ level: 12, losses: -3 }))).toEqual({ level: 9, losses: 0 });
    // Contradictory saved data can never keep the bot at 9 after two losses.
    expect(parseBlitzState(JSON.stringify({ level: 9, losses: 2 }))).toEqual({ level: 8, losses: 2 });
  });

  it('a game that is not a Blitz game never touches the Blitz key', () => {
    const { store, data } = fakeStore();
    expect(recordBlitzOutcome(store, false, 'loss')).toEqual(BLITZ_DEFAULT);
    expect(data.has(BLITZ_KEY)).toBe(false); // Easy / Medium / Hard never create it

    const seeded = fakeStore({ [BLITZ_KEY]: JSON.stringify({ level: 8, losses: 2 }) });
    recordBlitzOutcome(seeded.store, false, 'win');
    expect(JSON.parse(seeded.data.get(BLITZ_KEY)!)).toEqual({ level: 8, losses: 2 }); // untouched
  });

  it('leaves the three training tiers exactly as they were', () => {
    expect(DIFFICULTIES.map((tier) => tier.id)).toEqual(['easy', 'medium', 'hard']);
    expect(DIFFICULTIES.some((tier) => (tier.id as string) === 'pro')).toBe(false);
  });

  it('takes its top from the Hard ceiling, so the clamp changes nothing today', () => {
    // Both ladders top out in ONE place (`hardOpponent`); the ladder's own top is still 9 ...
    expect(hardOpponent(0)).toBe(9);
    expect(BLITZ_BOT_LEVEL).toBe(9);
    expect(readBlitzState(fakeStore().store)).toEqual({ level: 9, losses: 0 });
    // ... a win returns to it, and the two-loss drop to 8 is untouched by the clamp.
    expect(blitzAfterGame({ level: 8, losses: 4 }, 'win')).toEqual({ level: 9, losses: 0 });
    expect(blitzAfterGame(blitzAfterGame(BLITZ_DEFAULT, 'loss'), 'loss')).toEqual({ level: 8, losses: 2 });
  });
});

// OWNER CHANGED THE RULES (0.82 Blitz remodel, 2026-11-06): "we set time to 21:00 (21 seconds but we're
// showing milliseconds too)"; at 00:00 "Turn ends, worst card thrown" (was: the match is lost). See
// docs/HANDOFF-0.82-BLITZ.md. The old timeout-loss state helpers stay for the online live duel's reason.
describe('Blitz clock', () => {
  // OWNER CHANGED THE RULE (2026-11-08): 30 seconds a turn, was 21.
  it('is 30 seconds a turn, fresh each turn', () => {
    expect(BLITZ_TURN_MS).toBe(30_000);
    expect(blitzDeadlineAt(1_000)).toBe(31_000);
    expect(blitzRemainingMs(31_000, 10_000)).toBe(21_000);
    expect(blitzRemainingMs(31_000, 40_000)).toBe(0);
  });

  // OWNER CHANGED THE RULE (2026-11-06: "Change format of clock to 00:21 showing only seconds").
  it('reads minutes:seconds, whole seconds only (00:21 down to 00:00)', () => {
    expect(blitzClockText(30_000)).toBe('00:30');
    expect(blitzClockText(21_000)).toBe('00:21');
    expect(blitzClockText(20_400)).toBe('00:21');
    expect(blitzClockText(20_000)).toBe('00:20');
    expect(blitzClockText(6_280)).toBe('00:07');
    expect(blitzClockText(999)).toBe('00:01');
    expect(blitzClockText(0)).toBe('00:00');
    expect(blitzClockText(-50)).toBe('00:00');
    expect(blitzClockText(60_000)).toBe('01:00');
  });

  // Owner, 2026-11-06: "Make sure the clock never lags never slows down and is super reliable". The clock
  // wakes exactly when the shown second changes (not every frame), and always reads a steady clock.
  it('wakes exactly when the shown second flips, never drifting', () => {
    expect(blitzNextFlipIn(30_000)).toBe(1_000);
    expect(blitzNextFlipIn(20_400)).toBe(400);
    expect(blitzNextFlipIn(1)).toBe(1);
    expect(blitzNextFlipIn(0)).toBeNull();
    expect(blitzNextFlipIn(-5)).toBeNull();
    // waking at that moment always shows the next second, whatever the start
    for (const left of [30_000, 20_999, 15_432, 5_001, 3_000, 999]) {
      const flip = blitzNextFlipIn(left)!;
      expect(blitzClockText(left - flip)).not.toBe(blitzClockText(left));
      expect(blitzClockText(left - flip + 1)).toBe(blitzClockText(left));
    }
  });

  it('pressure: calm, then amber from 5 s, red from 3 s; the last three seconds tick once each', () => {
    expect(blitzStage(BLITZ_TURN_MS)).toBe('calm');
    expect(blitzStage(5_001)).toBe('calm');
    expect(blitzStage(5_000)).toBe('amber');
    expect(blitzStage(3_001)).toBe('amber');
    expect(blitzStage(3_000)).toBe('red');
    expect(blitzStage(0)).toBe('red');
    // the tick marks: one as each of 3, 2, 1 begins
    expect(blitzTick(3_100, 2_990)).toBe(3);
    expect(blitzTick(2_050, 1_990)).toBe(2);
    expect(blitzTick(1_020, 999)).toBe(1);
    expect(blitzTick(2_900, 2_100)).toBeNull();
    expect(blitzTick(5_100, 4_900)).toBeNull();
  });

  it('a timeout ends the turn: draw if needed, stop growing, throw the lowest card (a Bomb only if nothing else)', () => {
    const base = newMatch(4242);
    const c = (id: number, suit: Card['suit'], rank: number): Card => ({ id, suit, rank });
    const hand = [c(1, 0, 7), c(2, 1, 2), c(3, null, 0), c(4, 2, 5)];
    const withHand = (phase: State['phase'], cards: Card[]): State => ({ ...base, phase, actor: 0, turnPlayer: 0, hands: [cards, base.hands[1]] });
    // Draw phase: draw from the deck first
    expect(blitzTimeoutAction(viewFor(withHand('DRAW', hand), 0))).toEqual({ t: 'Draw', from: 'deck' });
    // Act phase: stop
    expect(blitzTimeoutAction(viewFor(withHand('ACT', hand), 0))).toEqual({ t: 'EndAct' });
    // Throw phase: the lowest numbered card, never the Bomb while a number card is there
    expect(blitzTimeoutAction(viewFor(withHand('DISCARD', hand), 0))).toEqual({ t: 'Discard', card: 2 });
    expect(blitzTimeoutAction(viewFor(withHand('DISCARD', [c(3, null, 0), c(5, null, 0)]), 0))).toEqual({ t: 'Discard', card: 3 });
    // Played to the end, the turn passes to the opponent and the match goes on
    let s = withHand('DRAW', hand);
    for (let i = 0; i < 5 && s.turnPlayer === 0 && s.phase !== 'GAME_OVER'; i++) s = apply(s, blitzTimeoutAction(viewFor(s, 0))!);
    expect(s.turnPlayer).toBe(1);
    expect(s.phase).not.toBe('GAME_OVER');
  });

  it('tempo: the time left at the end of each of my turns, averaged, and the fastest turn', () => {
    expect(blitzTempo([])).toBeNull();
    const t = blitzTempo([12_000, 18_500, 3_000])!;
    expect(t.turns).toBe(3);
    expect(t.averageLeftMs).toBe(11_167);
    expect(t.fastestMs).toBe(11_500); // 30 s - 18.5 s left
    expect(blitzTempoLine(t)).toBe('TEMPO 11.1 s left a turn · fastest 11.5 s');
  });

  it('the TEMPO line is never shown on the finish card (owner, 2026-11-13)', async () => {
    const main = mainSource();
    expect(main).not.toMatch(/blitzTempoLine\(|go-tempo/);
  });

  it('the old loss-on-timeout state still exists for the online live duel (reason timeout)', () => {
    const state = newMatch(4242);
    const after = blitzTimeoutState(state);
    expect(after.phase).toBe('GAME_OVER');
    expect(after.result?.reason).toBe('timeout');
    expect(after.result?.scores).toEqual(blitzTimeoutResult(state).scores);
    expect(state.result ?? null).toBeNull();
  });
});

describe('Blitz boards come from campaign levels 30-70', () => {
  it('has the whole inclusive range, and nothing outside it', () => {
    expect(BLITZ_MAPS.length).toBe(41);
    expect(BLITZ_MAPS.map((level) => level.number)).toEqual(
      Array.from({ length: 41 }, (_, i) => 30 + i),
    );
    expect(BLITZ_MAPS[0]!.number).toBe(BLITZ_FIRST_MAP);
    expect(BLITZ_MAPS.at(-1)!.number).toBe(BLITZ_LAST_MAP);
    // Every one has an authored board, which is the map Blitz must play on.
    for (const level of BLITZ_MAPS) expect(level.config.board?.cells?.length ?? 0).toBeGreaterThan(20);
  });

  it('picks reproducibly from a seed, always inside the range, and can reach every board', () => {
    const picked = new Set<number>();
    for (let seed = 0; seed < 20_000; seed++) {
      const level = pickBlitzMap(seed);
      expect(level.number).toBeGreaterThanOrEqual(BLITZ_FIRST_MAP);
      expect(level.number).toBeLessThanOrEqual(BLITZ_LAST_MAP);
      expect(pickBlitzMap(seed).number).toBe(level.number); // same seed, same map
      picked.add(level.number);
    }
    expect(picked.size).toBe(BLITZ_MAPS.length); // no board is unreachable
  });
});

describe('the clock glass glows evenly (owner, 2026-11-08: "too much light glow in the very middle")', () => {
  it('the light behind the digits is a soft, wide wash with no bright centre', async () => {
    const { BLITZ_CLOCK_CSS } = await import('../src/blitz/timer.js');
    const glow = /\.bc-glass::before \{[\s\S]*?background:radial-gradient\(ellipse (\d+)% (\d+)% at (\d+)% 50%, color-mix\(in srgb, var\(--bc-ink\) (\d+)%/.exec(BLITZ_CLOCK_CSS);
    expect(glow).not.toBeNull();
    const [, w, h, x, centre] = glow!.map(Number);
    expect(centre).toBeLessThanOrEqual(9); // was 18: the hot spot
    expect(w).toBeGreaterThanOrEqual(60); // spread across all four digits, not pooled in the middle
    expect(h).toBeGreaterThanOrEqual(55);
    expect(x).toBe(50);
  });
});

describe('the Blitz clock is the same device as the LED display above it (owner, 2026-11-08)', () => {
  // "something makes our led display and the timer counter below look like they're from different
  // devices". Share smoked glass and inks, but the owner's 9 November correction removes the
  // dot-matrix background from this seven-segment instrument. Keep the readable time separator.
  it('shares the display glass and light palette without a dot-matrix background', async () => {
    const { BLITZ_CLOCK_CSS } = await import('../src/blitz/timer.js');
    const { LIGHT_TONES } = await import('../src/player/light.js');
    const { readFileSync } = await import('node:fs');
    const cockpit = readFileSync(new URL('../src/player/smart-cockpit.css', import.meta.url), 'utf8') +
      readFileSync(new URL('../src/player/smart-cockpit-2.css', import.meta.url), 'utf8');
    const glass = /#smart-led-window \{[^}]*background:(#[0-9a-f]{6})/.exec(cockpit)![1]!;
    expect(BLITZ_CLOCK_CSS).toMatch(new RegExp(`\\.bc-glass \\{[^}]*background:${glass}`));
    const grid = /#smart-led-window::before \{[^}]*background-image:(radial-gradient\([^;]*\));\s*background-size:([^;]*);/.exec(cockpit)!;
    expect(BLITZ_CLOCK_CSS).not.toContain(grid[1]!);
    expect(BLITZ_CLOCK_CSS).not.toContain(grid[2]!);
    expect(BLITZ_CLOCK_CSS).toContain(`--bc-ink:${LIGHT_TONES.amber.core}`);
    expect(BLITZ_CLOCK_CSS).toContain(`--bc-ink:${LIGHT_TONES.red.core}`);
  });
});

// A DISPLAY CANNOT GROW (owner, 2026-12-13: "Do all 8 of the ideas", detail 4 of the "Eight
// details"). In the final seconds the whole readout used to grow to 106% and shrink on each tick.
// Now each tick drives the glass brighter for a moment, and a segment that switches off fades like
// warm phosphor instead of vanishing. The old rule (a scale pulse) is gone, and so is its test.
describe('the Blitz clock ticks with light, not size (detail 4)', () => {
  it('a final-second tick is a short glow on the glass, inside the game\'s light limits', async () => {
    const { BLITZ_TICK_GLOW } = await import('../src/blitz/timer.js');
    const { LIGHT_CAPS } = await import('../src/player/light.js');
    // The rise to the peak is the "flash": never longer than 60ms.
    expect(BLITZ_TICK_GLOW.ms * BLITZ_TICK_GLOW.peakAt).toBeLessThanOrEqual(LIGHT_CAPS.flashMs);
    expect(BLITZ_TICK_GLOW.ms).toBeLessThanOrEqual(400); // over long before the next second
    expect(BLITZ_TICK_GLOW.peak).toBeGreaterThan(0);
    expect(BLITZ_TICK_GLOW.peak).toBeLessThanOrEqual(1);
  });

  it('the glow is the clock\'s own ink at low strength, never white', async () => {
    const { BLITZ_CLOCK_CSS } = await import('../src/blitz/timer.js');
    const { LIGHT_CAPS } = await import('../src/player/light.js');
    const flare = /#blitz-clock \.bc-flare \{([^}]*)\}/.exec(BLITZ_CLOCK_CSS);
    expect(flare).not.toBeNull();
    expect(flare![1]).toMatch(/opacity:0/);
    expect(flare![1]).toMatch(/pointer-events:none/);
    const strengths = [...flare![1]!.matchAll(/var\(--bc-ink\) (\d+)%/g)].map((m) => Number(m[1]) / 100);
    expect(strengths.length).toBeGreaterThan(0);
    for (const strength of strengths) expect(strength).toBeLessThanOrEqual(LIGHT_CAPS.flashWhite);
    expect(flare![1]).not.toMatch(/#fff|white/);
  });

  it('a segment that switches off fades like phosphor; one that switches on is instant', async () => {
    const { BLITZ_CLOCK_CSS } = await import('../src/blitz/timer.js');
    const off = /#blitz-clock polygon \{([^}]*)\}/.exec(BLITZ_CLOCK_CSS)![1]!;
    const on = /#blitz-clock polygon\.on \{([^}]*)\}/.exec(BLITZ_CLOCK_CSS)![1]!;
    const fade = /transition:opacity (\d+)ms linear/.exec(off);
    expect(fade).not.toBeNull();
    expect(Number(fade![1])).toBeGreaterThanOrEqual(80);
    expect(Number(fade![1])).toBeLessThanOrEqual(160);
    expect(on).toMatch(/transition:none/);
  });

  it('nothing on the clock is scaled any more', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('../src/blitz/timer.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/scale\(/);
    expect(source).not.toMatch(/transform:/);
  });
});
