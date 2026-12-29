// THE DESKTOP MOUSE (Steam pass D2, 2026-12-16; docs/look/DESKTOP-STEAM.md). On a computer the game
// should feel made for a mouse, not carried over from a phone:
//   - Every key answers the pointer the same way: its glass warms a step (desk-mouse.css).
//   - A right-click never opens the browser's menu inside the game. In a match it cancels a pick or
//     a drawn path, as Esc does (match-keys.ts; the board cancels its own drawing). Fields, editable
//     text, links and the invite code keep the browser's menu (copy, paste, open a link).
//   - Dragging across the menus and the match no longer paints a text selection (desk-mouse.css).
//   - A FUTASAKU tooltip replaces the browser's grey box: the key's own words and its key caps
//     (aria-keyshortcuts), on the game's dark glass, after a short rest of the pointer. One element,
//     made on first use and reused. While the pointer is on the key, its `title` is held back (and
//     taken back again if the game rewrites it) so the browser's own box cannot open on top of
//     ours; it is given back the moment the pointer leaves.
// Phones and touch screens see none of it: touch pointers are ignored and the look is behind
// `(hover: hover) and (pointer: fine)`. Nothing runs while the pointer rests: two timers at most,
// each started by a pointer event and finished by the next.
import './desk-mouse.css';
import { forMouse } from '../logic/mouse-words.js';

/** Where a right-click keeps the browser's own menu. */
export const KEEPS_BROWSER_MENU = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), a[href], .online-code';

/** What the tooltip reads from a key: what it says when pointed at, else its name; and its keys. */
export const TIP_HOSTS = '[title]:not([title=""]), [aria-keyshortcuts]';

/** How a key reads on a key cap. */
export const keyCap = (k: string): string => (k === 'Escape' ? 'Esc' : k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k);

/** The game's words were written for a finger; a tooltip is only ever shown to a mouse. */
export { forMouse };

/** The tooltip's words and key caps, or null when there is nothing to say. */
export const tipContent = (s: { title: string | null; label: string | null; keys: string | null }): { words: string; caps: string[] } | null => {
  const words = forMouse(s.title?.trim() || s.label?.trim() || '');
  const caps = (s.keys ?? '').split(/\s+/).filter(Boolean).map(keyCap);
  return words || caps.length ? { words, caps } : null;
};

type Rect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
const GAP = 8;
const EDGE = 8;

/** A key this wide is a row of a menu's column: the next key sits right under it. */
const ROW_KEY = 240;

/**
 * Under the key, centred; above it when there is no room below; never past the window's sides. A
 * menu's full-width key speaks to its right instead: under it, the words lay across the next key.
 */
export const placeTip = (key: Rect, tip: { w: number; h: number }, view: { w: number; h: number }): { x: number; y: number; side: 'below' | 'above' | 'right' } => {
  const right = key.right + 3 * GAP;
  if (key.right - key.left >= ROW_KEY && right + tip.w <= view.w - EDGE) {
    return { x: Math.round(right), y: Math.round((key.top + key.bottom - tip.h) / 2), side: 'right' };
  }
  const centre = (key.left + key.right) / 2;
  const x = Math.round(Math.min(Math.max(centre - tip.w / 2, EDGE), view.w - tip.w - EDGE));
  const below = key.bottom + GAP;
  const above = below + tip.h > view.h - EDGE && key.top - GAP - tip.h >= EDGE;
  return { x, y: Math.round(above ? key.top - GAP - tip.h : below), side: above ? 'above' : 'below' };
};

/** The pointer rests this long on a key before its tooltip shows; once one has shown, the next
 *  key's shows at once for a short while (moving along a row of keys reads them one by one). */
const REST_MS = 450;
const WARM_MS = 600;

export function mountDeskMouse(): void {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let lastPointer = 'mouse';
  addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, { capture: true, passive: true });

  // RIGHT-CLICK: no browser menu inside the game. The match listens first (it cancels a pick) and
  // the board before it (it cancels a drawing); this only says no to the browser's menu.
  document.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented || lastPointer === 'touch' || lastPointer === 'pen') return;
    const t = e.target;
    if (t instanceof Element && t.closest(KEEPS_BROWSER_MENU)) return;
    e.preventDefault();
  });

  // THE TOOLTIP.
  let tip: HTMLElement | null = null;
  let host: HTMLElement | null = null;
  let held: string | null = null;
  // The game rewrites some titles as it renders (Undo, Sort): one written while the pointer rests on
  // the key is taken back too, so the browser's box never opens. Watches the one hovered key only.
  const retake = new MutationObserver(() => {
    const t = host?.getAttribute('title');
    if (!host || !t) return;
    held = t;
    host.removeAttribute('title');
  });
  let timer = 0;
  let warmUntil = 0;

  const make = (): HTMLElement => {
    const el = document.createElement('div');
    el.id = 'desk-tip';
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
    return el;
  };

  const hide = () => {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (tip && tip.dataset.on !== undefined) {
      delete tip.dataset.on;
      warmUntil = performance.now() + WARM_MS;
    }
  };

  /** The pointer left the key: hide, and give the key its title back (unless the game wrote a new one). */
  const leave = () => {
    hide();
    retake.disconnect();
    if (host && held !== null && !host.hasAttribute('title')) host.setAttribute('title', held);
    host = null;
    held = null;
  };

  const show = () => {
    timer = 0;
    if (!host || !host.isConnected || !host.getClientRects().length) return;
    // A key whose window or keys are already open has said what it does: its words would only cover them.
    if (host.getAttribute('aria-expanded') === 'true') return;
    const content = tipContent({
      title: held ?? host.getAttribute('title'),
      label: host.getAttribute('aria-label'),
      keys: host.getAttribute('aria-keyshortcuts'),
    });
    if (!content) return;
    tip ??= make();
    const words = document.createElement('span');
    words.className = 'desk-tip-words';
    words.textContent = content.words;
    tip.replaceChildren(...(content.words ? [words] : []), ...content.caps.map((c) => {
      const cap = document.createElement('kbd');
      cap.textContent = c;
      return cap;
    }));
    // One measure, at the moment it shows; nothing follows the pointer.
    const r = host.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const at = placeTip(r, { w: box.width, h: box.height }, { w: innerWidth, h: innerHeight });
    tip.style.left = `${at.x}px`;
    tip.style.top = `${at.y}px`;
    tip.dataset.side = at.side;
    tip.dataset.on = '';
  };

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !fine.matches) return;
    const t = e.target;
    const el = t instanceof Element ? t.closest<HTMLElement>(TIP_HOSTS) : null;
    if (el === host) return;
    leave();
    if (!el) return;
    host = el;
    // Hold the browser's own tooltip back while ours is on its way or showing.
    const title = el.getAttribute('title');
    if (title) { held = title; el.removeAttribute('title'); }
    retake.observe(el, { attributes: true, attributeFilter: ['title'] });
    timer = window.setTimeout(show, performance.now() < warmUntil ? 0 : REST_MS);
  }, { passive: true });

  document.addEventListener('pointerout', (e) => {
    if (!host) return;
    const to = e.relatedTarget;
    if (to instanceof Node && host.contains(to)) return;
    leave();
  }, { passive: true });

  // A press, a key, a wheel or a scroll means the player is busy: the tip steps out of the way.
  for (const type of ['pointerdown', 'keydown', 'wheel'] as const) addEventListener(type, hide, { capture: true, passive: true });
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('blur', leave);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
}
