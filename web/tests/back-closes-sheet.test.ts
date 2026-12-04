// THE PHONE'S BACK CLOSES THE OPEN SHEET (owner, 2026-12-04). The history rules, on a fake browser
// history: one guard entry while a closable sheet is open; Back closes the top sheet the way Escape
// does; a sheet that refuses is not guarded again; the module NEVER moves history by itself (a page
// load that starts just after a sheet closes must not be cancelled, found by the release gate), so a
// guard left behind by a sheet's own Close is reused, and a Back on it still leaves in one press
// without re-opening a #hash sheet; the tutorial can tell these pops apart.
import { describe, expect, it } from 'vitest';
import { BACK_SETTLE_MS, BACK_STATE_KEY, mountBackClosesSheet, type BackEnv } from '../src/platform/back-closes-sheet.js';

type Entry = { state: unknown; url: string };
type Sheet = Element & { name: string; closes: boolean };

const fakeSheet = (name: string, closes = true): Sheet =>
  ({ name, closes, contains: (other: unknown) => other === undefined ? false : (other as { owner?: string }).owner === name }) as unknown as Sheet;

const harness = (startUrl = 'https://futasaku.com/test/', reloadedOnGuard = false) => {
  const entries: Entry[] = [{ state: null, url: 'about:blank' }, { state: null, url: startUrl }];
  // A reload keeps the entry's state: the page can start on a guard it left behind.
  if (reloadedOnGuard) entries.push({ state: { [BACK_STATE_KEY]: true }, url: startUrl });
  let index = entries.length - 1;
  /** history.back() calls the module made by itself, outside a popstate (none are allowed). */
  let ownMoves = 0;
  let inPop = false;
  const listeners = new Map<string, ((event: Event) => void)[]>();
  const timers: { fn: () => void; at: number }[] = [];
  let now = 0;
  const open: Sheet[] = [];
  const escaped: string[] = [];
  const hashChanges: string[] = [];
  const pendingPops: number[] = [];
  let left = false;
  let touched = true;
  let focus: { owner?: string } | null = null;
  const fire = (type: string, event: Event = { type } as Event) => { for (const l of listeners.get(type) ?? []) l(event); };
  const traverse = (to: number) => {
    if (to < 1) { left = true; return; }
    const before = entries[index]!.url;
    index = to;
    const after = entries[index]!.url;
    inPop = true;
    fire('popstate', { type: 'popstate' } as Event);
    inPop = false;
    // `hashchange` fires after `popstate`; the game's handlers read the address at that moment.
    if (before.split('#')[0] === after.split('#')[0] && before.split('#')[1] !== after.split('#')[1]) hashChanges.push(entries[index]!.url);
  };
  const env: BackEnv = {
    history: {
      get state() { return entries[index]!.state; },
      pushState(state, _u, url) { entries.splice(index + 1); entries.push({ state: structuredClone(state), url: url ?? entries[index]!.url }); index += 1; },
      replaceState(state, _u, url) { entries[index] = { state: structuredClone(state), url: url ?? entries[index]!.url }; },
      back() { if (!inPop) ownMoves += 1; pendingPops.push(index - 1); },
    },
    get location() { return { href: entries[index]!.url }; },
    on(_where, type, listener) { listeners.set(type, [...(listeners.get(type) ?? []), listener]); },
    later(fn, ms) { timers.push({ fn, at: now + ms }); },
    sheets: () => [...open],
    focused: () => focus as unknown as Element | null,
    escape(target) {
      const sheet = open.find((s) => s === target || s.contains(target));
      escaped.push(sheet?.name ?? '?');
      if (sheet?.closes) open.splice(open.indexOf(sheet), 1);
    },
    touched: () => touched,
  };
  const back = mountBackClosesSheet(env);
  /** Let the browser deliver queued history moves, then run the timers due within `ms`. */
  const settle = (ms = BACK_SETTLE_MS) => {
    for (let round = 0; round < 20; round++) {
      while (pendingPops.length) traverse(pendingPops.shift()!);
      now += 0;
      const due = timers.filter((t) => t.at <= now + ms).sort((a, b) => a.at - b.at);
      if (!due.length && !pendingPops.length) break;
      for (const t of due) timers.splice(timers.indexOf(t), 1);
      for (const t of due) { now = Math.max(now, t.at); t.fn(); }
    }
    now += ms;
  };
  return {
    back, env, entries, open, escaped, hashChanges,
    get index() { return index; },
    get ownMoves() { return ownMoves; },
    get left() { return left; },
    set focus(owner: string | null) { focus = owner ? { owner } : null; },
    set touched(v: boolean) { touched = v; },
    /** Something happens without the player (a sheet opens by itself and takes the focus). */
    untouched(change: () => void) { touched = false; change(); fire('focusin'); settle(); touched = true; },
    /** The player taps something that opens or closes a sheet. */
    tap(change: () => void) { change(); fire('click'); settle(); },
    /** The phone's Back. */
    pressBack() { traverse(index - 1); settle(); },
    /** A popstate as an outside listener (the tutorial) sees it, delivered after ours. */
    fire,
  };
};

describe('the phone Back closes the open sheet first', () => {
  it('pushes ONE guard entry with the same address while a sheet is open, none otherwise', () => {
    const h = harness();
    expect(h.entries).toHaveLength(2);
    const settings = fakeSheet('settings');
    h.tap(() => h.open.push(settings));
    expect(h.entries).toHaveLength(3);
    expect(h.index).toBe(2);
    expect((h.entries[2]!.state as Record<string, unknown>)[BACK_STATE_KEY]).toBe(true);
    expect(h.entries[2]!.url).toBe(h.entries[1]!.url);
    // More taps inside the open sheet add nothing.
    h.tap(() => undefined);
    h.tap(() => undefined);
    expect(h.entries).toHaveLength(3);
  });

  it('Back closes the sheet (as Escape does) and stays in the game; the next Back leaves', () => {
    const h = harness();
    h.tap(() => h.open.push(fakeSheet('settings')));
    h.pressBack();
    expect(h.escaped).toEqual(['settings']);
    expect(h.open).toHaveLength(0);
    expect(h.left).toBe(false);
    expect(h.index).toBe(1);
    h.pressBack();
    expect(h.left).toBe(true);
  });

  it('a sheet closed by its own key leaves the guard in place (no history move), and the next Back still leaves in one press', () => {
    const h = harness();
    const settings = fakeSheet('settings');
    h.tap(() => h.open.push(settings));
    expect(h.index).toBe(2);
    h.tap(() => h.open.splice(0, 1));
    expect(h.index).toBe(2); // not moved: a page load starting now must not be cancelled
    expect(h.ownMoves).toBe(0);
    // The next sheet reuses it: still one guard.
    h.tap(() => h.open.push(fakeSheet('menu')));
    h.tap(() => h.open.splice(0, 1));
    expect(h.entries).toHaveLength(3);
    expect(h.escaped).toEqual([]);
    h.pressBack();
    expect(h.left).toBe(true);
  });

  it('a reload on a guard it left behind makes no history move; Back from it still leaves in one press', () => {
    const h = harness('https://futasaku.com/test/', true);
    h.fire('pageshow');
    h.tap(() => undefined);
    expect(h.ownMoves).toBe(0);
    expect(h.index).toBe(2);
    h.tap(() => h.open.push(fakeSheet('settings')));
    expect(h.entries).toHaveLength(3); // reused, not a second guard
    h.pressBack();
    expect(h.escaped).toEqual(['settings']);
    expect(h.left).toBe(false);
    h.pressBack();
    expect(h.left).toBe(true);
  });

  it('stacked sheets close one Back at a time, the focused (top) one first', () => {
    const h = harness();
    const settings = fakeSheet('settings');
    const privacy = fakeSheet('privacy');
    h.tap(() => h.open.push(settings));
    h.tap(() => { h.open.push(privacy); h.focus = 'privacy'; });
    expect(h.entries).toHaveLength(3); // still one guard
    h.pressBack();
    expect(h.escaped).toEqual(['privacy']);
    expect(h.open).toEqual([settings]);
    expect(h.index).toBe(2); // Settings is still open: guarded again
    h.focus = 'settings';
    h.pressBack();
    expect(h.escaped).toEqual(['privacy', 'settings']);
    expect(h.left).toBe(false);
    h.pressBack();
    expect(h.left).toBe(true);
  });

  it('a sheet that refuses Escape is not guarded again: Back is never trapped', () => {
    const h = harness();
    h.tap(() => h.open.push(fakeSheet('name', false)));
    h.pressBack();
    expect(h.escaped).toEqual(['name']);
    expect(h.index).toBe(1); // no new guard for the sheet that refused
    h.tap(() => undefined);
    expect(h.index).toBe(1);
    h.pressBack();
    expect(h.left).toBe(true);
  });

  it('a sheet that clears its #hash as it closes does not re-open on the way back', () => {
    const h = harness('https://futasaku.com/#privacy');
    h.tap(() => h.open.push(fakeSheet('privacy')));
    // Its own Close clears the hash (replaceState on the guard entry), then closes.
    h.tap(() => { h.env.history.replaceState(h.env.history.state, '', 'https://futasaku.com/'); h.open.splice(0, 1); });
    expect(h.ownMoves).toBe(0);
    expect(h.env.location.href).toBe('https://futasaku.com/'); // the cleared address is kept
    h.pressBack();
    // The entry below still said #privacy; the game reads the address the player last saw instead.
    expect(h.hashChanges.some((url) => url.includes('#privacy'))).toBe(false);
    expect(h.left).toBe(true);
  });

  it('a sheet that opened by itself is guarded only from the player\'s first touch', () => {
    const h = harness('https://futasaku.com/#privacy');
    h.untouched(() => h.open.push(fakeSheet('privacy')));
    expect(h.index).toBe(1); // no entry a browser would skip (and with it, skip the game)
    h.tap(() => undefined); // the player touches the sheet
    expect(h.index).toBe(2);
    h.pressBack();
    expect(h.escaped).toEqual(['privacy']);
    expect(h.left).toBe(false);
  });

  it('the tutorial can tell Back-closes-a-sheet and a guard left behind from a real Back', () => {
    const h = harness();
    const seen: boolean[] = [];
    h.env.on('window', 'popstate', (event) => seen.push(h.back.ownsPop(event)));
    h.env.history.pushState({ futasakuTutorial: true }, ''); // a tutorial is running
    h.tap(() => h.open.push(fakeSheet('menu')));
    expect((h.env.history.state as Record<string, unknown>).futasakuTutorial).toBe(true); // the guard keeps what was there
    h.pressBack(); // closes the sheet: ours
    h.tap(() => h.open.push(fakeSheet('menu')));
    h.tap(() => h.open.splice(0, 1)); // its own key: the guard stays
    expect(h.index).toBe(3);
    // One Back: the guard left behind (ours), then on out of the tutorial's entry (not ours).
    h.pressBack();
    expect(seen).toEqual([true, true, false]);
    expect(h.index).toBe(1);
  });

  it('an entry pushed over the guard (the tutorial) is left alone; the guard under it costs no extra Back', () => {
    const h = harness();
    h.tap(() => h.open.push(fakeSheet('tutorial-list')));
    // Starting a chapter pushes the tutorial's own entry and closes the list.
    h.tap(() => { h.env.history.pushState({ futasakuTutorial: true }, ''); h.open.splice(0, 1); });
    expect(h.index).toBe(3);
    const seen: boolean[] = [];
    h.env.on('window', 'popstate', (event) => seen.push(h.back.ownsPop(event)));
    h.pressBack(); // leaves the tutorial's entry: the tutorial sees a real Back and ends
    expect(seen[0]).toBe(false);
    expect(h.ownMoves).toBe(0);
    expect(h.left).toBe(false);
    h.pressBack(); // the guard left under it: one press still leaves
    expect(h.left).toBe(true);
  });
});
