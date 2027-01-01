// PLAY SAYS WHEN A MATCH WAITS (docs/look/PLAN-2027-01.md I): two words, from the same count as the list's own mark.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMenuOnlineKey } from '../src/online/lobby/menu-key.js';
import { ONLINE } from '../../src/strings.js';
import type { MatchListEntry } from '../../server/src/protocol.js';

const el = () => {
  const on = new Set<string>();
  return {
    textContent: '', hidden: true, title: '', innerHTML: '', className: '', isConnected: true,
    attrs: {} as Record<string, string>,
    classList: { add: (c: string) => on.add(c), toggle: (c: string, v: boolean) => (v ? on.add(c) : on.delete(c)) },
    setAttribute(k: string, v: string) { this.attrs[k] = v; }, getAttribute(k: string) { return this.attrs[k] ?? null; },
    append() {}, replaceChildren() {},
  };
};
const entry = (o: Partial<MatchListEntry>) => ({ status: 'active', mySeat: 0, turnPlayer: 0, ...o }) as MatchListEntry;
afterEach(() => vi.unstubAllGlobals());

describe('the menu tells the truth about a waiting match', () => {
  it('says it while one waits for me, and nothing once it does not', () => {
    const turn = el();
    vi.stubGlobal('document', { createElement: el, getElementById: (id: string) => (id === 'menu-play-turn' ? turn : null) });
    const paint = createMenuOnlineKey(el() as unknown as HTMLButtonElement);
    paint([]);
    expect([turn.hidden, turn.textContent]).toEqual([true, '']);
    paint([entry({}), entry({ turnPlayer: 1 })]);
    expect([turn.hidden, turn.textContent]).toEqual([false, ONLINE.menuYourMove]);
    paint([entry({ turnPlayer: 1 }), entry({ status: 'waiting' }), entry({ status: 'finished' })]);
    expect([turn.hidden, turn.textContent]).toEqual([true, '']);
  });
  it('adds no number, no clock and no exclamation', () => expect(ONLINE.menuYourMove).toMatch(/^[A-Z][a-z]+ [a-z]+$/));
});
