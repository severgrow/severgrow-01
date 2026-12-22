// THE NEW PLAYER'S PATH (owner, 2026-12-22: "smooth the way from lesson 1 to a first real match, first
// Seeds and first land on the Planet"). Each rule here is a fault met on a real walk through the game.
import { describe, expect, it } from 'vitest';
import type { SeedWallet } from '../../server/src/seeds/types.js';
import { PLANET_TILE_PRICE } from '../src/logic/finish-window.js';
import { signInFromPlanet, takeWantedTile } from '../src/accounts/ask-sign-in.js';
import { asReturnTo, savePending, takePending } from '../src/accounts/core.js';
import { DUEL_MET_KEY, firstDuelSuggested, mountFirstDuel } from '../src/online/lobby/first-duel.js';
import { worldInvitationTitle } from '../src/online/lobby/world-invitation.js';
import { PLANET_TEACH } from '../src/online/seed-icon.js';
import { askOpen } from '../src/ui/one-ask.js';
import { ACCOUNT, ONLINE } from '../../src/strings.js';

const memory = (start: Record<string, string> = {}) => {
  const map = new Map(Object.entries(start));
  return { map, get: (k: string) => map.get(k) ?? null, set: (k: string, v: string) => void map.set(k, v), remove: (k: string) => void map.delete(k) };
};

describe('after the lessons one lit key leads to a first duel', () => {
  it('waits for the lessons, and goes out for good with the first duel', () => {
    expect(firstDuelSuggested(10, 0, false)).toBe(false);
    expect(firstDuelSuggested(11, 0, false)).toBe(true);
    expect(firstDuelSuggested(11, 1, false)).toBe(false);
    expect(firstDuelSuggested(40, 0, true)).toBe(false);
  });

  const page = () => {
    const lit = new Map<string, boolean>();
    const doc = { getElementById: (id: string) => ({ classList: { toggle: (_: string, on: boolean) => lit.set(id, on) } }) };
    return { lit, doc: doc as unknown as Document };
  };

  it('lights PLAY ONLINE and FIND OPPONENT together, and remembers a duel once met', () => {
    const { lit, doc } = page();
    const storage = memory();
    const note = mountFirstDuel({ storage, level: () => 11, doc });
    note(0);
    expect([...lit]).toEqual([['menu-online', true], ['online-find', true]]);
    note(2);
    expect([...lit.values()]).toEqual([false, false]);
    expect(storage.map.get(DUEL_MET_KEY)).toBe('1');
    note(0); // the finished duels have left the list
    expect([...lit.values()]).toEqual([false, false]);
  });

  it('a blocked storage never stops the menu', () => {
    const { lit, doc } = page();
    const broken = { get: () => { throw new Error('blocked'); }, set: () => { throw new Error('blocked'); }, remove: () => undefined };
    mountFirstDuel({ storage: broken, level: () => 11, doc })(0);
    expect(lit.get('menu-online')).toBe(true);
  });
});

describe('the Planet invites honestly', () => {
  const wallet = (balance: number, worldInvitationSeen = false): SeedWallet => ({ balance, lifetimeEarned: balance, lifetimeSpent: 0, worldInvitationSeen });

  it('says what the player really has', () => {
    expect(worldInvitationTitle(wallet(200), 0)).toBe('200 SEEDS');
    expect(worldInvitationTitle(wallet(1200), 0)).toBe('1,200 SEEDS');
  });

  it('comes once, only when a tile can be bought, and only to someone without land', () => {
    expect(worldInvitationTitle(wallet(PLANET_TILE_PRICE - 1), 0)).toBeNull();
    expect(worldInvitationTitle(wallet(PLANET_TILE_PRICE), 0)).not.toBeNull();
    expect(worldInvitationTitle(wallet(500, true), 0)).toBeNull();
    expect(worldInvitationTitle(wallet(500), 3)).toBeNull();
    expect(worldInvitationTitle(null, 0)).toBeNull();
  });

  it('names the one thing to do, there and on the last lesson\u2019s card', () => {
    expect(ONLINE.worldInviteBody).toMatch(/^Grow your first tile/);
    expect(PLANET_TEACH.lines.join(' ')).toMatch(/Tap a tile to grow it/);
    expect(ACCOUNT.keepProgressBody).not.toMatch(/campaign/i);
  });
});

describe('one question at a time', () => {
  it('sees each window that asks the player something', () => {
    const asked: string[] = [];
    const doc = (open: boolean) => ({ querySelector: (q: string) => { asked.push(q); return open ? {} : null; } }) as unknown as Document;
    expect(askOpen(doc(true))).toBe(true);
    expect(askOpen(doc(false))).toBe(false);
    for (const root of ['#install-prompt', '#keep-progress', '.world-invitation']) expect(asked[0]).toContain(`${root}:not([hidden])`);
  });
});

describe('signing in from the Planet leads back to the Planet', () => {
  it('presses the one sign-in key with a note, and leaves no note behind', () => {
    const seen: (string | undefined)[] = [];
    const key = { dataset: {} as Record<string, string>, click: () => void seen.push(key.dataset.returnTo) };
    signInFromPlanet(null, { getElementById: () => key } as unknown as Document, null);
    expect(seen).toEqual(['planet']);
    expect(key.dataset).toEqual({});
    expect(() => signInFromPlanet('1,1', { getElementById: () => null } as unknown as Document, null)).not.toThrow();
  });

  it('keeps the chosen tile for the way back, once, and not for another day', () => {
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
    const doc = { getElementById: () => ({ dataset: {}, click: () => undefined }) } as unknown as Document;
    signInFromPlanet('3,-2', doc, store, 1_000);
    expect(takeWantedTile(store, 60_000)).toBe('3,-2');
    expect(takeWantedTile(store, 60_000)).toBeNull();
    signInFromPlanet('3,-2', doc, store, 1_000);
    expect(takeWantedTile(store, 1_000 + 15 * 60_000)).toBeNull();
    map.set('futasaku.planet.wanted.v1', 'not json');
    expect(takeWantedTile(store, 1_000)).toBeNull();
    expect(takeWantedTile(null, 1_000)).toBeNull();
  });

  it('survives the trip to Google; an unknown destination is the menu', () => {
    const kv = memory();
    savePending(kv, { verifier: 'v'.repeat(43), returnTo: 'planet', at: 1000 });
    expect(takePending(kv, 2000)?.returnTo).toBe('planet');
    expect(asReturnTo('settings')).toBe('settings');
    expect(asReturnTo('elsewhere')).toBe('menu');
    expect(asReturnTo(undefined)).toBe('menu');
  });
});
