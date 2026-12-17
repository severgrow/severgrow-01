// NEVER LOSE A TAP (AAA pass item 7, owner 2026-12-16). A tap on a pile while the opponent's turn
// is still being shown used to do nothing (the pile is a disabled button until the showing ends).
// Now it is held for a moment and plays the instant the turn opens. These tests pin the rule
// (logic/held-tap.ts) and the wiring (app/held-tap.ts, main.ts, match-keys.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HELD_TAP_MS, holdsTap, settleHeldTap, type TapMoment } from '../src/logic/held-tap.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const theirs: TapMoment = { playing: true, lesson: false, watching: false, covered: false, pileShut: true, theirTurnShowing: true };

describe('which taps are held', () => {
  it('a pile tap while their turn is still on screen is held', () => {
    expect(holdsTap(theirs)).toBe(true);
  });

  it('anything else is left alone', () => {
    expect(holdsTap({ ...theirs, playing: false }), 'no match on screen').toBe(false);
    expect(holdsTap({ ...theirs, lesson: true }), 'lessons answer their own taps').toBe(false);
    expect(holdsTap({ ...theirs, watching: true }), 'watching a game').toBe(false);
    expect(holdsTap({ ...theirs, covered: true }), 'a sheet, a pause or the opening ritual').toBe(false);
    expect(holdsTap({ ...theirs, pileShut: false }), 'an open pile takes its own tap').toBe(false);
    expect(holdsTap({ ...theirs, theirTurnShowing: false }), 'my turn, just not a Draw step').toBe(false);
  });
});

describe('what a held tap does when the piles are drawn again', () => {
  const match = {};
  const held = { pile: 'deck' as const, at: 1000, match };

  it('plays the instant the pile opens inside the hold', () => {
    expect(settleHeldTap(held, 1000, true, match)).toBe('fire');
    expect(settleHeldTap(held, 1000 + HELD_TAP_MS, true, match)).toBe('fire');
  });

  it('waits while the pile is still shut inside the hold', () => {
    expect(settleHeldTap(held, 1400, false, match)).toBe('wait');
  });

  it('lets go once the hold has run out, open or not', () => {
    expect(settleHeldTap(held, 1001 + HELD_TAP_MS, true, match)).toBe('drop');
    expect(settleHeldTap(held, 1001 + HELD_TAP_MS, false, match)).toBe('drop');
  });

  it('lets go when the match changed or the clock went backwards', () => {
    expect(settleHeldTap(held, 1200, true, {})).toBe('drop');
    expect(settleHeldTap(held, 999, true, match)).toBe('drop');
  });

  it('does nothing with nothing held', () => {
    expect(settleHeldTap(null, 1200, true, match)).toBe('none');
  });

  it('the hold covers the measured hand-over (about 1.2 s) and stays short', () => {
    expect(HELD_TAP_MS).toBeGreaterThanOrEqual(1200);
    expect(HELD_TAP_MS).toBeLessThanOrEqual(2000);
  });
});

describe('the held tap is wired into every way of tapping a pile', () => {
  const mod = read('../src/app/held-tap.ts');
  const main = read('../src/main.ts');
  const keys = read('../src/app/match-keys.ts');
  const css = read('../src/app/held-tap.css');

  it('listens to the press itself, which a disabled pile still receives', () => {
    expect(mod).toMatch(/addEventListener\('pointerdown', [\s\S]*?\{ capture: true, passive: true \}\)/);
    expect(mod).toMatch(/closest(\?\.)?\('#deck, #discard'\)/);
  });

  it('a fired tap is an ordinary click on the open pile, after the redraw, never inside it', () => {
    expect(mod).toMatch(/queueMicrotask\(/);
    expect(mod).toMatch(/!b\.disabled\) b\.click\(\)/);
  });

  it('runs no clock of its own', () => {
    expect(mod).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
  });

  it('main settles the held tap after every redraw of the piles', () => {
    expect(main).toMatch(/renderPiles: \(\.\.\.a\) => \{ renderPiles\(\.\.\.a\); heldTap\.settle\(\); \}/);
    expect(main).toMatch(/const heldTap = mountHeldTap\(/);
  });

  it('online, a tap belongs to the duel, not to the board copy rebuilt at every server update', () => {
    expect(main).toMatch(/match: \(\) => \(isOnlineDuel\(\) \? getOnlineSession\(\) : session\)/);
  });

  it('main reads the same turn answer the board rim reads', () => {
    expect(main).toMatch(/moveTappable\(tapAvailability\(\)\)/);
    expect(main).toMatch(/theirTurnShowing: a\.actor !== a\.me \|\| !a\.inputOpen/);
  });

  it('the D and T keys hold their pile when it is shut', () => {
    expect(keys).toMatch(/if \(!pressPlayKey\(playKey\) && !e\.repeat && \(playKey === 'deck' \|\| playKey === 'discard'\)\) app\.holdTap\(playKey\);/);
  });

  it('the light that says "heard you" fades on its own and never animates a shadow', () => {
    expect(css).toMatch(/\[data-tap-held/);
    expect(css).toMatch(/forwards/);
    expect(css).not.toMatch(/@keyframes[^{]*\{[^}]*box-shadow/);
    expect(css).not.toMatch(/infinite/);
  });

  it('the light lasts exactly as long as the hold', () => {
    const durations = [...css.matchAll(/animation: held-tap-[a-z]+-[ab] (\d+)ms/g)].map((m) => Number(m[1]));
    expect(durations.length).toBe(4);
    for (const d of durations) expect(d).toBe(HELD_TAP_MS);
  });
});
