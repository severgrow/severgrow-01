// THE ANDROID BACK BUTTON INSIDE THE APP (owner, 2026-12-15: "do all" to "Back closes windows first
// and only leaves the game from the main menu"). The website's Back is the browser's; inside the
// Android app the button reaches the page through the App plugin, and the page decides.
import { describe, expect, it } from 'vitest';
import { appBackAction, mountAppBack, type AppBackEnv } from '../src/platform/app-back.js';

describe('what the Android Back button does in the app', () => {
  const none = { canGoBack: false, openSheet: false, lesson: false, backKey: false, matchMenu: false };

  it('steps back through the page history first (an open window closes; the tutorial ends)', () => {
    expect(appBackAction({ ...none, canGoBack: true, openSheet: true, backKey: true })).toBe('history');
    expect(appBackAction({ ...none, canGoBack: true, lesson: true, matchMenu: true })).toBe('history');
  });
  // 2026-12-24, GitHub's Android phone: a window closed by its own key, or a lesson left by the match menu, leaves
  // its step in the history. With nothing of it on screen the step is dead, and Back on the main menu did nothing.
  it('ignores a step left behind by something that is gone', () => {
    expect(appBackAction({ ...none, canGoBack: true })).toBe('leave');
    expect(appBackAction({ ...none, canGoBack: true, backKey: true })).toBe('back-key');
    expect(appBackAction({ ...none, canGoBack: true, matchMenu: true })).toBe('match-menu');
  });
  it('closes an open window that holds no history entry', () => {
    expect(appBackAction({ ...none, openSheet: true, backKey: true, matchMenu: true })).toBe('sheet');
  });
  it("otherwise presses the screen's own back key", () => {
    expect(appBackAction({ ...none, backKey: true, matchMenu: true })).toBe('back-key');
  });
  it('in a match, opens the in-game menu instead of leaving the match', () => {
    expect(appBackAction({ ...none, matchMenu: true })).toBe('match-menu');
  });
  it('leaves the app (to the background, like any Android app) only with nothing else to do', () => {
    expect(appBackAction(none)).toBe('leave');
  });
});

describe('mountAppBack', () => {
  const env = (over: Partial<AppBackEnv> = {}) => {
    const log: string[] = [];
    let handler: ((event: { canGoBack: boolean }) => void) | null = null;
    const base: AppBackEnv = {
      listen: (fn) => { handler = fn; return true; },
      historyBack: () => log.push('history'),
      openSheet: () => null,
      lesson: () => false,
      closeSheet: () => log.push('sheet'),
      backKey: () => null,
      matchMenu: () => null,
      press: (key) => log.push(`press:${key.id}`),
      leave: () => log.push('leave'),
      ...over,
    };
    return { base, log, back: (canGoBack: boolean) => handler?.({ canGoBack }) };
  };

  it('does each action through its own door', () => {
    const sheet = { id: 'sheet' } as unknown as Element;
    const key = { id: 'levels-back' } as unknown as HTMLElement;
    const menu = { id: 'hud-menu' } as unknown as HTMLElement;
    const a = env({ openSheet: () => sheet, backKey: () => key, matchMenu: () => menu });
    expect(mountAppBack(a.base)).toBe(true);
    a.back(true);
    a.back(false);
    expect(a.log).toEqual(['history', 'sheet']);
    const b = env({ backKey: () => key, matchMenu: () => menu });
    mountAppBack(b.base);
    b.back(false);
    expect(b.log).toEqual(['press:levels-back']);
    const c = env({ matchMenu: () => menu });
    mountAppBack(c.base);
    c.back(false);
    expect(c.log).toEqual(['press:hud-menu']);
    const d = env();
    mountAppBack(d.base);
    d.back(false);
    expect(d.log).toEqual(['leave']);
  });

  it('does nothing on the website (no App plugin to listen to)', () => {
    const a = env({ listen: () => false });
    expect(mountAppBack(a.base)).toBe(false);
  });
});
