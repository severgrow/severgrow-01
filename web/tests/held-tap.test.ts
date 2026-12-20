// NEVER LOSE A TAP (AAA pass item 7, owner 2026-12-16). A tap on a pile while the opponent's turn
// is still being shown used to do nothing (the pile is a disabled button until the showing ends).
// Now it is held for a moment and plays the instant the turn opens. These tests pin the rule
// (logic/held-tap.ts) and the wiring (app/held-tap.ts, main.ts, match-keys.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountHeldTap } from '../src/app/held-tap.js';
import { HELD_TAP_MS, holdsTap, settleHeldTap, type TapMoment } from '../src/logic/held-tap.js';
import { listenerBag, makeEl, type FakeEl } from './helpers/fake-dom.js';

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

  // The two piles as the board draws them: buttons with a face inside, shut (disabled) while the
  // opponent's turn shows. `clicks` is what the pile's own handler would receive.
  type Pile = FakeEl & { disabled: boolean; clicks: number; face: FakeEl };
  const table = (moment: Partial<Omit<TapMoment, 'pileShut'>> = {}) => {
    const pile = (id: string): Pile => {
      const el = makeEl('button') as Pile;
      el.id = id; el.disabled = true; el.clicks = 0;
      (el as unknown as { click: () => void }).click = () => { el.clicks += 1; };
      el.face = makeEl('span'); el.append(el.face);
      return el;
    };
    const deck = pile('deck'), discard = pile('discard'), elsewhere = makeEl('div');
    const doc = listenerBag();
    vi.stubGlobal('document', { ...doc, getElementById: (id: string) => (id === 'deck' ? deck : id === 'discard' ? discard : null) });
    const clock = { now: 5_000 }, match = { current: {} as unknown };
    const tap = mountHeldTap({ moment: () => ({ ...theirs, ...moment }), match: () => match.current, now: () => clock.now });
    const press = (target: FakeEl, fields: Record<string, unknown> = {}) => doc.fire('pointerdown', { target, button: 0, isPrimary: true, ...fields });
    return { deck, discard, elsewhere, doc, clock, match, tap, press };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it('listens to the press itself, which a disabled pile still receives', () => {
    const { deck, discard, doc, tap, press, match } = table();
    // one listener for the page: it sees the press before the disabled button swallows the click,
    // and it can never hold up a scroll
    expect(doc.heard.map((h) => [h.name, h.options])).toEqual([['pointerdown', { capture: true, passive: true }]]);
    // a press on the shut pile's face is held, and the pile lights to say so
    press(deck.face);
    expect(tap.held()).toEqual({ pile: 'deck', at: 5_000, match: match.current });
    expect(deck.dataset.tapHeld).toBeTruthy();
    expect(discard.dataset.tapHeld).toBeUndefined();
    // a later press on the other pile replaces it (the player changed their mind)
    press(discard);
    expect(tap.held()?.pile).toBe('discard');
    expect(deck.dataset.tapHeld).toBeUndefined();
    expect(discard.dataset.tapHeld).toBeTruthy();
    expect(deck.clicks + discard.clicks).toBe(0);

    // what is NOT held: an open pile (it takes its own click), the rest of the page, a second
    // finger, a right button, and a moment that is not the opponent's turn
    const open = table();
    open.deck.disabled = false;
    open.press(open.deck.face);
    open.press(open.elsewhere);
    open.press(open.discard, { isPrimary: false });
    open.press(open.discard, { button: 2 });
    expect(open.tap.held()).toBeNull();
    const mine = table({ theirTurnShowing: false });
    mine.press(mine.deck);
    expect(mine.tap.held()).toBeNull();
    expect(mine.deck.dataset.tapHeld).toBeUndefined();
  });

  it('a fired tap is an ordinary click on the open pile, after the redraw, never inside it', async () => {
    const { deck, discard, tap, press, clock } = table();
    press(deck);
    // the piles are redrawn and the deck is still shut: the tap waits, lit
    tap.settle();
    expect(tap.held()?.pile).toBe('deck');
    // the turn opens inside the hold: the next redraw settles it…
    clock.now += HELD_TAP_MS - 1;
    deck.disabled = false; discard.disabled = false;
    tap.settle();
    // …but never inside that redraw (the pile's handler may draw the board again),
    expect(deck.clicks).toBe(0);
    expect(tap.held()).toBeNull();
    expect(deck.dataset.tapHeld).toBeUndefined();
    await Promise.resolve();
    // and then as one ordinary click on the held pile only.
    expect(deck.clicks).toBe(1);
    expect(discard.clicks).toBe(0);
    tap.settle();
    await Promise.resolve();
    expect(deck.clicks).toBe(1);

    // A pile that shut again before the click could land is not clicked (a disabled pile is never pressed).
    const shut = table();
    shut.press(shut.discard);
    shut.discard.disabled = false;
    shut.tap.settle();
    shut.discard.disabled = true;
    await Promise.resolve();
    expect(shut.discard.clicks).toBe(0);

    // A hold that ran out, or a tap from another match, is let go: no click, and the light goes off.
    const late = table();
    late.press(late.deck);
    late.clock.now += HELD_TAP_MS + 1;
    late.deck.disabled = false;
    late.tap.settle();
    const other = table();
    other.press(other.deck);
    other.match.current = {};
    other.deck.disabled = false;
    other.tap.settle();
    await Promise.resolve();
    for (const t of [late, other]) {
      expect(t.deck.clicks).toBe(0);
      expect(t.tap.held()).toBeNull();
      expect(t.deck.dataset.tapHeld).toBeUndefined();
    }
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
    // (the rim's answer moved with `tapAvailability` to app/turn-gate.ts; main takes both from that one mount)
    expect(read('../src/app/turn-gate.ts')).toMatch(/moveTappable\(tapAvailability\(\)\)/);
    expect(main).toMatch(/const \{ tapAvailability, syncTurnRim \} = mountTurnGate\(/);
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
