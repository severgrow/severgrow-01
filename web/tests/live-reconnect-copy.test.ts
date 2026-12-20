// The real-time RECONNECT copy and the SHARED animated-ellipsis treatment.
//
// These are cheap pins on the owner's rules, so a later change cannot quietly break them:
//   * the strip's words state the fact and nothing more — the dots are the ANIMATION, never text;
//   * the header copy standard holds (<= 24 target, 32 hard cap);
//   * the one dots implementation is shared and stops animating under Reduce motion.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIVE } from '../../src/strings.js';
import { createHud, createPill, type HudModel } from '../src/online/live/ui.js';
import { WAIT_DOTS_CLASS, WAIT_DOTS_CSS } from '../src/online/live/wait-dots.js';
import { descendantsOf, makeEl, type FakeEl } from './helpers/fake-dom.js';

/** A match page as the live pieces see it: the header with its menu key and status strip. */
const livePage = () => {
  const html = makeEl('html'), body = makeEl('body');
  const part = (tag: string, id: string) => { const el = makeEl(tag); el.id = id; return el; };
  const game = part('div', 'game'), header = makeEl('div'), menu = part('button', 'hud-menu'), strip = part('div', 'duel-hud');
  // `after` is the one DOM call the helper lacks: the bolt goes in right after the menu key
  (menu as unknown as { after: (node: FakeEl) => void }).after = (node) => header.insertBefore(node, header.children[header.children.indexOf(menu) + 1] ?? null);
  header.append(menu, strip);
  game.append(header);
  body.append(game);
  const all = () => descendantsOf(body);
  const frames: (() => void)[] = [];
  vi.stubGlobal('document', {
    documentElement: html, body,
    createElement: makeEl,
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
    getElementById: (id: string) => all().find((el) => el.id === id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => { frames.push(f); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  return { html, body, header, menu, strip, all };
};
const dotsIn = (node: FakeEl) => descendantsOf(node).filter((el) => el.classList.contains(WAIT_DOTS_CLASS));
afterEach(() => { vi.unstubAllGlobals(); });

describe('the reconnecting copy', () => {
  it('states the fact, inside the header copy standard, with the dots left to the animation', () => {
    expect(LIVE.opponentReconnecting).toBe('Opponent reconnecting');
    expect(LIVE.opponentReconnecting.length).toBeLessThanOrEqual(24); // the target
    expect(LIVE.opponentReconnecting.length).toBeLessThanOrEqual(32); // the hard cap
    // The ellipsis is an animation, not characters: no dots, no ellipsis character, no emoji.
    expect(LIVE.opponentReconnecting).not.toMatch(/\./);
    expect(LIVE.opponentReconnecting).not.toMatch(/[\u2026\u{1F300}-\u{1FAFF}]/u);
  });

  it('the forfeit warning is short too, with the longer explanation as its own line', () => {
    expect(LIVE.leaveWarning.length).toBeLessThanOrEqual(24);
    // OWNER CHANGED THE RULE (0.82, 2026-11-06): "BLITZ replaces real time"; running out of time now
    // ends the turn (it no longer loses the match). Leaving still forfeits.
    expect(LIVE.leaveConfirm).toBe('Leave and lose this Blitz duel?');
    expect(LIVE.leaveWarningHelp.toLowerCase()).toContain('running out of time ends your turn');
    // The help line explains how a Blitz duel is lost. Owner, 2026-10-15: the reconnect
    // grace still exists but is never explained to players.
    expect(LIVE.leaveWarning).toContain('loses the match');
    expect(LIVE.leaveWarningHelp.toLowerCase()).not.toContain('leaving'); // no duplicate warning
    expect(LIVE.leaveWarningHelp).not.toMatch(/seconds|reconnect|grace/i);
    expect(LIVE.leaveWarningHelp).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
  });
});

describe('the shared wait-dots treatment', () => {
  it('is ONE reusable class, with three dots revealed in sequence by CSS only', () => {
    expect(WAIT_DOTS_CLASS).toBe('futasaku-wait-dots');
    expect(WAIT_DOTS_CSS).toContain(`.${WAIT_DOTS_CLASS}`);
    // Three dots, staggered.
    expect(WAIT_DOTS_CSS).toContain(':nth-child(2)');
    expect(WAIT_DOTS_CSS).toContain(':nth-child(3)');
    expect(WAIT_DOTS_CSS).toContain('@keyframes futasaku-wait-dot');
    // CSS only: no JavaScript animation hook.
    expect(WAIT_DOTS_CSS).not.toContain('javascript');
  });

  it('shows a steady ellipsis when motion is reduced (both switches)', () => {
    expect(WAIT_DOTS_CSS).toMatch(/\.reduce-motion[^}]*\.futasaku-wait-dots i[^}]*animation:none/s);
    expect(WAIT_DOTS_CSS).toMatch(/prefers-reduced-motion[^}]*\.futasaku-wait-dots i[^}]*animation:none/s);
    // ...and the steady form is still visible (opacity 1), so it still says "waiting".
    expect(WAIT_DOTS_CSS).toMatch(/animation:none !important; opacity:1/);
  });

  it('can be hidden by any caller (the author display rule beats the browser [hidden] rule)', () => {
    // Without its own hidden rule, `display:inline-flex` would keep the dots on screen after a
    // caller sets `dots.hidden = true` — the pill's waiting state relies on this.
    expect(WAIT_DOTS_CSS).toMatch(/\.futasaku-wait-dots\[hidden\]\s*\{\s*display:none/);
  });
});

// The owner's rule: a waiting/connecting state always carries the animated ellipsis, and there is
// exactly ONE treatment. Static checks on the source, in the spirit of the other static suites.
const uiSource = readFileSync(new URL('../src/online/live/ui.ts', import.meta.url), 'utf8');

describe('every waiting state reuses the one dots treatment', () => {
  it('the reconnect notice uses the SHARED dots, not its own animation', () => {
    const page = livePage();
    const hud = createHud();
    const live: HudModel = { live: true, limitMs: 30_000, deadline: null, side: 'me', homeKey: null, opponentReconnecting: true, reduceMotion: false };
    hud.render(live);
    // in the status strip: one status line, the words then the shared dots, three of them, unspoken
    const notices = page.strip.children.filter((el) => el.dataset.live === 'reconnect');
    expect(notices).toHaveLength(1);
    const notice = notices[0]!;
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.hidden).toBe(false);
    expect(notice.children.map((el) => [el.tag, el.className, el.textContent])).toEqual([
      ['span', '', LIVE.opponentReconnecting],
      ['span', WAIT_DOTS_CLASS, ''],
    ]);
    const dots = notice.children[1]!;
    expect(dots.getAttribute('aria-hidden')).toBe('true');
    expect(dots.children.map((el) => el.tag)).toEqual(['i', 'i', 'i']);
    // the only dots the live HUD puts on the page
    expect(dotsIn(page.body)).toEqual([dots]);
    // shown only while the opponent is reconnecting in a live duel; the node is kept, never rebuilt
    hud.render({ ...live, opponentReconnecting: false });
    expect(notice.hidden).toBe(true);
    hud.render(live);
    expect(notice.hidden).toBe(false);
    hud.render(null);
    expect(notice.hidden).toBe(true);
    hud.render({ ...live, live: false });
    expect(notice.hidden).toBe(true);
    expect(page.strip.children.filter((el) => el.dataset.live === 'reconnect')).toEqual([notice]);
    // No second dots animation: the one keyframe lives in the shared module only.
    expect(uiSource).not.toContain('@keyframes futasaku-wait-dot');
  });

  it('the real-time bolt has no words and so no dots: a waiting invite breathes instead (owner, 2026-10-15)', () => {
    expect(uiSource.match(/waitDots\(\)/g) ?? []).toHaveLength(1); // the reconnect notice only
    const page = livePage();
    const pill = createPill(() => undefined, () => undefined);
    pill.render({ kind: 'waiting', label: 'Waiting for Sam', name: 'Sam', secs: 30 }, 'online');
    const bolt = pill.element as unknown as FakeEl;
    expect(page.header.children.indexOf(bolt)).toBe(page.header.children.indexOf(page.menu) + 1);
    expect(bolt.dataset.state).toBe('waiting');
    expect(dotsIn(bolt)).toEqual([]);
    expect(uiSource).toMatch(/\.live-pill\[data-state='waiting'\] svg \{ animation:live-bolt-wait/);
  });
});

describe('the dead header circles are gone for good', () => {
  it('the chip lamp and the clock dot nodes are deleted, not merely hidden', () => {
    // The header session's e2e accepts either (its `circleGone` treats an absent node as gone), so
    // deleting is the honest form: a node that is always hidden is dead weight.
    expect(uiSource).not.toContain("el('span', 'lamp')");
    expect(uiSource).not.toContain('live-clock-dot');
    expect(uiSource).not.toContain('.live-chip .lamp');
  });
});

// The lane's own stylesheet. A rule is only dead when the NODE it styles is gone, so the two rules
// the deleted circles left behind were removed while the two live ones stayed.
const cssSource = readFileSync(new URL('../src/online/online.css', import.meta.url), 'utf8');

describe('the lane hides only nodes that still exist', () => {
  it('no rule references the deleted clock dot', () => {
    // The `live-clock-dot` node was deleted with the chip's lamp, so its rule was styling nothing.
    expect(cssSource).not.toContain('live-clock-dot');
  });

  it('the chip rule stays: the chip NODE is still created for the go-live light', () => {
    // `createHud` still builds the chip and prepends it into the lane, so this rule is the only
    // thing keeping it out of the header — deleting it would paint a chip in the strip.
    expect(uiSource).toContain("el('span', 'live-chip')");
    expect(cssSource).toContain('#duel-hud .live-chip');
  });

});

describe('the real-time bolt (owner, 2026-10-15): one icon, no words on screen', () => {
  it('a waiting invite is cancelled by tapping the bolt itself — the whole 44px icon is the target', () => {
    // The old pill had a separate ~55x13px "Cancel" word that needed a hit-box overlay. The bolt has
    // no words: while an invite waits, a tap anywhere on the icon cancels it.
    livePage();
    const calls: string[] = [];
    const pill = createPill(() => calls.push('ask'), () => calls.push('cancel'));
    const bolt = pill.element as unknown as FakeEl;
    // one listener, on the bolt itself: no smaller target inside it
    expect(bolt.heard.map((h) => h.name)).toEqual(['click']);
    expect(descendantsOf(bolt).flatMap((el) => el.heard)).toEqual([]);
    pill.render({ kind: 'waiting', label: 'Waiting for Sam', name: 'Sam', secs: 30 }, 'online');
    expect(bolt.getAttribute('aria-label')).toBe(`Waiting for Sam. ${LIVE.cancel}`);
    expect(bolt.getAttribute('aria-disabled')).toBe('false');
    bolt.fire('click');
    expect(calls).toEqual(['cancel']);
    // the same tap asks for a duel when the opponent is here, and does nothing in any other state
    pill.render({ kind: 'ready', name: 'Sam', secs: 30 }, 'online');
    bolt.fire('click');
    expect(calls).toEqual(['cancel', 'ask']);
    for (const m of [{ kind: 'away', name: 'Sam' }, { kind: 'disabled', label: 'x' }, { kind: 'live' }, { kind: 'hidden' }] as const) {
      pill.render(m, m.kind === 'hidden' ? 'hidden' : 'offline');
      expect(bolt.getAttribute('aria-disabled')).toBe('true');
      bolt.fire('click');
    }
    expect(calls).toEqual(['cancel', 'ask']);
    expect(uiSource).toMatch(/\.live-pill \{[^}]*width:44px;[^}]*height:44px;/s);
  });

  it('its words are never on screen: only a visually hidden label and the accessible name', () => {
    expect(uiSource).toMatch(/\.live-pill \.label \{[^}]*clip-path:inset\(50%\)/s);
    expect(uiSource).not.toContain("el('span', 'cancel'");
  });

  // OWNER RULE CHANGE (2026-11-17): the bolt is the presence signal in every online game — filled and
  // glowing when the opponent is here, empty when they are offline (online/live/bolt.ts). It used to be
  // "outline when a live duel is not possible", which emptied it for an opponent who was online.
  it('empty when the opponent is offline, filled and glowing when the opponent is here', () => {
    expect(uiSource).toMatch(/\.live-pill\[data-presence='offline'\] \{ opacity:\.6; \}/);
    expect(uiSource).toMatch(/\[data-presence='online'\] svg path \{[^}]*fill:#f2dfb0;[^}]*drop-shadow/s);
  });
});
