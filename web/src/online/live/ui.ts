// Live duels — the DOM pieces. Same dark glass, moss and lava, same fonts; no new visual language.
// Everything is created here and appended to existing containers; no shared markup is edited.
import type { BoltLook } from './bolt.js';
import { LIVE } from '../../../../src/strings.js';
import { glassBaseCss } from '../../player/glass-base.js';
import type { ChallengeWire } from './api.js';
import type { PopupPort } from './center.js';
import { WAIT_DOTS_CSS } from './wait-dots.js';
import { enterSurface, exitSurface } from '../../ui/interface-motion.js';
import { BACK_CLOSES } from '../../platform/back-closes-sheet.js';

const focusReady = new WeakSet<HTMLElement>();
const showLiveGlass = (panel: HTMLElement, scrim: HTMLElement) => {
  if (!focusReady.has(panel)) {
    focusReady.add(panel);
    panel.tabIndex = -1;
    panel.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const keys = [...panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter(el => el.getClientRects().length > 0);
      const first = keys[0], last = keys.at(-1);
      if (!first || !last) { event.preventDefault(); panel.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first.focus(); }
    });
  }
  scrim.hidden = panel.hidden = false;
  panel.style.removeProperty('--live-top');
  const baseTop = parseFloat(getComputedStyle(panel).top) || 14;
  const badge = document.getElementById('hud-brand')?.getBoundingClientRect();
  const menu = document.getElementById('hud-menu')?.getBoundingClientRect();
  const clear = Math.max(baseTop,badge?.width ? badge.bottom+8 : 0,menu?.width ? menu.bottom+8 : 0);
  panel.style.setProperty('--live-top',`${clear}px`);
  enterSurface(scrim, {travel:0,scale:1});
  enterSurface(panel, {travel:2,scale:1});
  panel.focus({preventScroll:true});
};
const hideLiveGlass = (panel: HTMLElement, scrim: HTMLElement) => {
  exitSurface(panel, {travel:2,scale:1,onDone:()=>{panel.hidden=true;}});
  exitSurface(scrim, {travel:0,scale:1,onDone:()=>{scrim.hidden=true;}});
};

const LAVA = '#e0735c';
const CREAM = '#f0e9dc';

/**
 * How long an INCOMING real-time challenge stays unarmed (owner, 2026-10-26: a duel started
 * "automatically … no one requested it, no one accepted it"). Accepting is irreversible — it puts a
 * server-configured turn clock and makes leaving a loss — and the window can surface under a finger
 * already travelling toward the board. 600ms is longer than any tap that was in flight when the
 * window appeared, so a stray touch can never accept a duel; a deliberate one loses nothing.
 * Not a motion token: this is an input-safety beat, and it runs even under Reduce motion.
 */
const ARM_DELAY_MS = 600;

const CSS = `
${glassBaseCss('.live-glass')}
${WAIT_DOTS_CSS}
.live-glass { z-index:90; }
.live-glass[hidden], .live-scrim[hidden] { display:none !important; }
.live-scrim { position:fixed; inset:0; z-index:89; background:rgba(4,6,5,.34); touch-action:none; }
.live-glass[data-mode='challenge'], .live-glass[data-mode='confirm'], .live-glass[data-mode='end'] { left:50%; top:var(--live-top,max(14px, env(safe-area-inset-top, 0px))); transform:translateX(-50%);
  width:min(360px, calc(100vw - 32px)); padding:14px 14px 12px; display:grid; grid-template-columns:28px 1fr; gap:6px 12px; align-items:center;
  max-height:calc(100dvh - var(--live-top,14px) - max(12px,env(safe-area-inset-bottom,0px))); overflow-y:auto;
  background:rgba(8,10,10,.78); }
.live-glass[data-mode='note'] { left:50%; top:max(14px, env(safe-area-inset-top, 0px)); transform:translateX(-50%); padding:10px 16px;
  max-width:calc(100vw - 32px); background:rgba(8,10,10,.72); pointer-events:none; letter-spacing:.06em; }
.live-glass .lg-ring { grid-row:1 / span 3; width:28px; height:28px; }
.live-glass .lg-ring circle { fill:none; stroke-width:3; }
.live-glass .lg-ring .bg { stroke:rgba(214,204,177,.16); }
.live-glass .lg-ring .fg { stroke:#f2c879; stroke-linecap:round; transform:rotate(-90deg); transform-origin:50% 50%; }
.live-glass .lg-dot { width:10px; height:10px; border-radius:50%; background:${LAVA}; box-shadow:0 0 10px ${LAVA}; justify-self:center; grid-row:1 / span 3; }
.live-glass .lg-name { font:700 16px/1.2 var(--font-ui,'Fragment Mono',ui-monospace,monospace); color:${CREAM}; letter-spacing:.04em; overflow-wrap:anywhere; }
.live-glass #live-end-title { font-family:var(--font-display,Georgia,serif); letter-spacing:.005em; }
.live-glass .lg-what { color:#e2d4b4; letter-spacing:.08em; font-size:12px; text-transform:uppercase; }
.live-glass .lg-terms { color:#b7a98a; font-size:12px; letter-spacing:.08em; }
/* The real-time forfeit rule, said BEFORE it matters: one short line, then the fuller explanation
   in the same glass window (never a wall of text). */
.live-glass .lg-warn { grid-column:1 / -1; margin-top:2px; color:#e2d4b4; font-size:12px; letter-spacing:.04em; line-height:1.35; }
.live-glass .lg-warn .lg-warn-short { display:block; color:#f6d3c8; font-weight:700; letter-spacing:.06em; }
.live-glass .lg-warn small { display:block; color:#b7a98a; font-size:12px; letter-spacing:.03em; line-height:1.4; }
.live-glass .lg-actions { grid-column:1 / -1; display:flex; gap:8px; margin-top:10px; }
.live-glass .lg-actions button { flex:1; min-height:44px; min-width:44px; border-radius:10px; font:400 14px/1.2 var(--font-ui,'Fragment Mono',ui-monospace,monospace); text-transform:uppercase;
  letter-spacing:.08em; cursor:pointer; border:1px solid transparent; background:var(--matte-key, rgba(242,237,228,.04)); box-shadow:var(--matte-key-shadow, none); color:${CREAM}; }
/* The game's own glass key; only the suggested one keeps a line and its glow. */
.live-glass .lg-actions button.primary { border-color:var(--matte-key-line, rgba(242,200,121,.28)); box-shadow:var(--matte-key-shadow, none), 0 0 15px rgba(245,216,164,.2); }
.live-glass .lg-actions button:active { box-shadow:inset 0 2px 5px rgba(0,0,0,.45); }
.live-glass .lg-actions button:disabled { opacity:.5; cursor:default; }
.live-glass .lg-actions button:focus-visible { outline:2px solid ${CREAM}; outline-offset:2px; }
/* The real-time BOLT (owner, 2026-10-15): one icon, no words. It now lives in the HUD header,
   IMMEDIATELY to the right of the hamburger (owner, 2026-10-26: it used to sit rightmost in the rail
   under the wordmark, where on a phone it crowded the open chat's own ×). An outline while a
   real-time duel is not possible (the opponent is away, busy, or has real time switched off);
   filled and softly glowing when the opponent is here and a tap asks to confirm; breathing while the
   invite waits (a tap cancels it); steady while the duel is live. Its words live only in the
   accessible name and a visually hidden label. */
.live-pill { width:44px; height:44px; display:grid; place-items:center; padding:0; border:0; border-radius:10px;
  background:transparent; color:${CREAM}; cursor:pointer; position:relative; -webkit-tap-highlight-color:transparent; }
/* The product HUD is the slim header (main.ts adds 'slim-hud'): menu | score lane | edge. Putting the
   bolt in the second column, start-aligned, is exactly "directly right of the menu"; it can never
   reach the wordmark or the chat's close key in the opposite corner. */
html.slim-hud .game > .hud > .live-pill { grid-column:2; grid-row:1; justify-self:start; align-self:center; z-index:1; }
.live-pill svg { width:24px; height:24px; overflow:visible; }
.live-pill svg path { fill:transparent; stroke:currentColor; stroke-width:1.5; stroke-linejoin:round; transition:fill .3s ease, filter .3s ease, opacity .3s ease; }
/* The look is the opponent's presence (online/live/bolt.ts): filled = here, empty and dimmed = offline. */
.live-pill:is([data-state='away'], [data-state='disabled'], [data-state='hidden']) { cursor:default; }
.live-pill[data-presence='offline'] { opacity:.6; }
.live-pill[data-presence='online'] svg path {
  fill:#f2dfb0; stroke:#f6e6bd; filter:drop-shadow(0 0 3px rgba(242,214,140,.55)) drop-shadow(0 0 8px rgba(242,200,110,.28)); }
.live-pill[data-state='live'] { cursor:default; }
.live-pill[data-state='waiting'] svg { animation:live-bolt-wait 1.4s ease-in-out infinite; }
@keyframes live-bolt-wait { 0%,100% { opacity:1; } 50% { opacity:.45; } }
.live-pill:focus-visible { outline:2px solid ${CREAM}; outline-offset:-2px; }
.live-pill .label { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.live-pill[hidden] { display:none; }
.live-ring { position:fixed; z-index:7; pointer-events:none; }
/* The go-live pulse on the two homes, fitted INSIDE each home's hex (96% of its inner radius). */
.live-ring circle { fill:none; }
.live-ring .sh { stroke:rgba(0,0,0,.42); stroke-linecap:butt; }
.live-ring .bg { stroke:rgba(0,0,0,.26); stroke-linecap:butt; }
.live-ring .fg { stroke-linecap:butt; transform:rotate(-90deg); transform-origin:50% 50%; }
.live-ring.pulse { animation:live-pulse 600ms ease-out 1; }
/* A warm halo behind it: a static radial gradient, no filter. */
.live-ring .halo { fill:url(#live-halo); opacity:.35; }
.live-ring .ember { fill:#ffe6b8; opacity:.9; }
.live-sr { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
.live-setting small { display:block; opacity:.7; font-size:.8em; }
@keyframes live-pulse { 0% { transform:scale(1); opacity:1 } 50% { transform:scale(1.35); opacity:.6 } 100% { transform:scale(1); opacity:1 } }
.large-text .live-glass .lg-name { font-size:19px; }
.large-text .live-glass .lg-actions button { font-size:15px; }
.reduce-motion .live-ring.pulse, .reduce-motion .live-pill[data-state='waiting'] svg { animation:none !important; }
@media (prefers-reduced-motion: reduce) { .live-ring.pulse, .live-pill[data-state='waiting'] svg { animation:none !important; } }
`;

export const injectLiveStyles = (): void => {
  if (document.getElementById('futasaku-live-style')) return;
  const style = document.createElement('style');
  style.id = 'futasaku-live-style';
  style.textContent = CSS;
  document.head.append(style);
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

const SVGNS = 'http://www.w3.org/2000/svg';

/**
 * The home pulse's geometry.
 *
 * The tile is a hexagon, so the bound that can never leak is its INNER radius, and for a regular
 * hexagon that is `min(width, height) / 2` whichever way the board is turned (flat-top: the width is
 * corner to corner; pointy-top: the height is). The ring's whole outer edge — the black under-stroke
 * included — is fitted inside 96% of that, so the arc reads as drawn ON the tile and never crosses
 * its borders. The e2e measures every sample of the outer edge against the real hexagon.
 */
export const RING_FIT = 0.96;
/** The arc's stroke width at a 60 px tile, scaled with the tile so it stays proportional. */
export const RING_STROKE_PX = 2;

/** The ring's elements: a black under-stroke (`sh`), the time track (`bg`) and the arc (`fg`). */
type RingParts = { svg: SVGSVGElement; fg: SVGCircleElement; sh: SVGCircleElement };

/**
 * Build the ring in a `size`-px box. The viewBox is the pixel box, so every stroke width below is a
 * literal px and the geometry can be measured against the tile directly. `outerPx` is the radius the
 * widest stroke's OUTER edge reaches; each circle is pulled in by its own half-stroke so no stroke
 * can cross that bound.
 */
const ringSvg = (cls: string, outerPx: number, strokes: { fg: number; track: number; shadow: number }): RingParts => {
  const size = outerPx * 2;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('aria-hidden', 'true');
  // A soft warm halo (a static radial gradient, opacity only) so the ring sits on the tile like heat
  // rather than a bare line — no filter, nothing per frame.
  const defs = document.createElementNS(SVGNS, 'defs');
  defs.innerHTML = `<radialGradient id="live-halo"><stop offset="0%" stop-color="#e0735c" stop-opacity="0"/><stop offset="62%" stop-color="#e0735c" stop-opacity=".16"/><stop offset="86%" stop-color="#e0735c" stop-opacity=".30"/><stop offset="100%" stop-color="#e0735c" stop-opacity="0"/></radialGradient>`;
  svg.append(defs);
  const halo = document.createElementNS(SVGNS, 'circle');
  halo.setAttribute('class', 'halo');
  halo.setAttribute('cx', String(size / 2));
  halo.setAttribute('cy', String(size / 2));
  halo.setAttribute('r', String(Math.max(1, outerPx)));
  svg.append(halo);

  const order: { cls: string; stroke: number }[] = [
    { cls: 'sh', stroke: strokes.shadow },
    { cls: 'bg', stroke: strokes.track },
    { cls: 'fg', stroke: strokes.fg },
  ];
  const nodes = order.map((spec) => {
    const node = document.createElementNS(SVGNS, 'circle');
    node.setAttribute('class', spec.cls);
    node.setAttribute('stroke-width', String(spec.stroke));
    node.setAttribute('cx', String(size / 2));
    node.setAttribute('cy', String(size / 2));
    node.setAttribute('r', String(Math.max(1, outerPx - spec.stroke / 2)));
    svg.append(node);
    return node;
  });
  const ember = document.createElementNS(SVGNS, 'circle');
  ember.setAttribute('class', 'ember');
  ember.setAttribute('cx', String(size / 2));
  ember.setAttribute('cy', String(Math.max(1, outerPx - strokes.fg / 2)));
  ember.setAttribute('r', String(Math.max(0.9, strokes.fg * 0.62)));
  svg.append(ember);
  const [sh, , fg] = nodes as [SVGCircleElement, SVGCircleElement, SVGCircleElement];
  const length = 2 * Math.PI * Number(fg.getAttribute('r'));
  for (const node of nodes) node.style.strokeDasharray = `${length}`;
  return { svg, fg, sh };
};

/** The stroke widths for a tile of `tilePx` (the arc, the hairlines, the under-shadow). */
export const ringStrokes = (tilePx: number): { fg: number; track: number; shadow: number } => {
  const fg = Math.max(1.4, Math.min(2.4, (RING_STROKE_PX * tilePx) / 60));
  return { fg, track: Math.max(1, fg - 0.6), shadow: fg + 2 };
};

/** A screen-reader line (polite). Only ever written at thresholds. */
export const createAnnouncer = (): ((text: string) => void) => {
  const box = el('div', 'live-sr');
  box.setAttribute('aria-live', 'polite');
  box.setAttribute('role', 'status');
  document.body.append(box);
  return (text) => {
    box.textContent = '';
    window.setTimeout(() => (box.textContent = text), 30);
  };
};

/** The challenge pop-up: the glass window in challenge mode, over a scrim so the game ignores taps. */
export const createChallengePopup = (opts: { localDeadline: (c: ChallengeWire) => number; onShown?: () => void }): PopupPort & { element: HTMLElement } => {
  const scrim = el('div', 'live-scrim');
  scrim.hidden = true;
  const panel = el('section', 'live-glass');
  panel.dataset.mode = 'challenge';
  panel.hidden = true;
  panel.setAttribute('role', 'alertdialog');
  panel.setAttribute('aria-modal', 'true');
  // The challenge window's countdown keeps its own compact ring (a 44 px box, 22 px outer radius) —
  // this is NOT the home ring and its look is unchanged.
  const { svg, fg } = ringSvg('lg-ring', 22, { fg: 3, track: 3, shadow: 3 });
  const length = 2 * Math.PI * Number(fg.getAttribute('r'));
  const name = el('div', 'lg-name');
  const what = el('div', 'lg-what');
  const terms = el('div', 'lg-terms');
  const warn = el('div', 'lg-warn');
  warn.append(el('span', 'lg-warn-short', LIVE.leaveWarning), el('small', '', LIVE.leaveWarningHelp));
  const actions = el('div', 'lg-actions');
  const accept = el('button', 'primary', LIVE.accept);
  const decline = el('button', '', LIVE.notNow);
  accept.type = decline.type = 'button';
  accept.dataset.live = 'accept';
  decline.dataset.live = 'decline';
  actions.append(decline, accept);
  panel.append(svg, name, what, terms, warn, actions);
  const titleId = 'live-challenge-title';
  name.id = titleId;
  what.id = 'live-challenge-mode';terms.id = 'live-challenge-terms';warn.id = 'live-challenge-warning';
  panel.setAttribute('aria-labelledby', `${titleId} ${what.id}`);
  panel.setAttribute('aria-describedby', `${terms.id} ${warn.id}`);
  // The game beneath ignores every tap while the window is open.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart']) {
    scrim.addEventListener(type, (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }
  document.body.append(scrim, panel);
  let open = false;
  let raf = 0;
  let armTimer: ReturnType<typeof setTimeout> | null = null;
  let current: ChallengeWire | null = null;
  let handlers: { accept: () => void; decline: () => void } | null = null;
  /**
   * Hold both keys for one deliberate beat, then hand them over. The DECLINE key is held too, so the
   * rule is symmetric and the window cannot be dismissed by the same stray finger either — by the
   * time the beat is over the tap that opened it has long since lifted. Focus is only moved once the
   * keys are live, so a keyboard user cannot press Enter into an unarmed window.
   */
  const arm = (delay: number) => {
    if (armTimer !== null) clearTimeout(armTimer);
    accept.disabled = true;
    decline.disabled = true;
    panel.setAttribute('aria-busy', 'true');
    armTimer = setTimeout(() => {
      armTimer = null;
      // The window may have been dismissed (or replaced) during the beat: never arm a closed one.
      if (!open || panel.hidden) return;
      accept.disabled = false;
      decline.disabled = false;
      panel.removeAttribute('aria-busy');
      accept.focus({ preventScroll: true });
    }, delay);
  };
  accept.addEventListener('click', () => handlers?.accept());
  decline.addEventListener('click', () => handlers?.decline());
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') handlers?.decline();
  });
  const draw = () => {
    if (!open || !current) return;
    const end = opts.localDeadline(current);
    const total = current.expiresAt - current.createdAt;
    const left = Math.max(0, end - Date.now());
    fg.style.strokeDashoffset = `${length * (1 - left / total)}`;
    raf = requestAnimationFrame(draw);
  };
  return {
    element: panel,
    show(c, a) {
      current = c;
      handlers = a;
      name.textContent = c.fromName ?? '';
      what.textContent = c.kind === 'rematch' ? LIVE.wantsRematch : LIVE.wantsToGoLive;
      terms.textContent = LIVE.terms(Math.round(c.limitMs / 1000));
      showLiveGlass(panel, scrim);
      open = true;
      // A STRAY TAP MUST NOT ACCEPT A DUEL WHERE LEAVING FORFEITS THE MATCH (owner, 2026-10-26).
      // Accepting is the one irreversible choice here — it starts the configured per-turn clock and
      // makes leaving a loss — yet this window can appear under a finger already on its way down
      // (the player was reaching for the board, or for the bolt beside the menu). So the window
      // arrives with both keys inert for one deliberate beat (~600ms, longer than any tap that was
      // already in flight) and says so: the scrim already eats board taps, and `aria-busy` keeps
      // assistive tech from announcing a key that cannot yet be used. The countdown in the ring
      // still runs, so the wait costs nothing.
      arm(ARM_DELAY_MS);
      cancelAnimationFrame(raf);
      draw();
      opts.onShown?.();
    },
    hide() {
      open = false;
      cancelAnimationFrame(raf);
      if (armTimer !== null) {
        clearTimeout(armTimer);
        armTimer = null;
      }
      accept.disabled = false;
      decline.disabled = false;
      panel.removeAttribute('aria-busy');
      hideLiveGlass(panel, scrim);
      current = null;
      handlers = null;
    },
    isOpen: () => open,
  };
};

/**
 * The SENDER's confirmation (owner, 2026-10-26: "after tapping lightning show window saying ... do
 * you want to challenge them ... confirm/cancel"). Same `.live-glass` material, ring slot, name,
 * what, terms, warn and actions as the incoming window — but it is NOT an invitation to answer: it
 * only decides whether an invite leaves this device. It carries its own `data-mode='confirm'` so it
 * can never be mistaken for the incoming window.
 *
 * The seconds are the server's own `limitMs` (LIVE_TURN_MS, default 30 s and env-overridable), so
 * the window never promises a clock the match is not using.
 */
export const createChallengeConfirm = (opts: {
  onSend: () => void;
  onClose: () => void;
}) => {
  const scrim = el('div', 'live-scrim');
  scrim.hidden = true;
  const panel = el('section', 'live-glass');
  // Its OWN mode, never 'challenge': both windows live in the DOM at once (the incoming popup and
  // this sender-side confirmation), so a shared mode made `[data-mode="challenge"]` ambiguous — a
  // query could land on the hidden confirm while the real popup was on screen. The look is shared
  // through the CSS selector list below, not through the attribute.
  panel.dataset.mode = 'confirm';
  panel.dataset.live = 'confirm';
  panel.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape (nothing is sent)
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  // The same 44px mark slot as the incoming window, carrying the bolt instead of a countdown: there
  // is no clock to show before the invite exists.
  const mark = document.createElementNS(SVGNS, 'svg');
  mark.setAttribute('class', 'lg-ring');
  mark.setAttribute('viewBox', '0 0 24 24');
  mark.setAttribute('aria-hidden', 'true');
  const bolt = document.createElementNS(SVGNS, 'path');
  bolt.setAttribute('d', 'M13.4 2.5 5 13.6h6.1l-1.3 7.9 8.6-11.3h-6.2z');
  bolt.setAttribute('fill', 'none');
  bolt.setAttribute('stroke', '#f2c879');
  bolt.setAttribute('stroke-width', '1.6');
  bolt.setAttribute('stroke-linejoin', 'round');
  mark.append(bolt);
  const name = el('div', 'lg-name');
  const what = el('div', 'lg-what');
  const terms = el('div', 'lg-terms');
  const warn = el('div', 'lg-warn');
  warn.append(
    el('span', 'lg-warn-short', LIVE.leaveWarning),
    el('small', '', LIVE.leaveWarningHelp),
  );
  const actions = el('div', 'lg-actions');
  const send = el('button', 'primary', LIVE.sendChallenge);
  const notNow = el('button', '', LIVE.notNow);
  send.type = notNow.type = 'button';
  send.dataset.live = 'confirm-send';
  notNow.dataset.live = 'confirm-cancel';
  actions.append(notNow, send);
  panel.append(mark, name, what, terms, warn, actions);
  name.id = 'live-confirm-title';
  what.id = 'live-confirm-mode';terms.id = 'live-confirm-terms';warn.id = 'live-confirm-warning';
  panel.setAttribute('aria-labelledby', `${name.id} ${what.id}`);
  panel.setAttribute('aria-describedby', `${terms.id} ${warn.id}`);
  // The game beneath ignores every tap while the window is open, exactly like the incoming one.
  for (const type of ['pointerdown', 'pointerup', 'click', 'touchstart']) {
    scrim.addEventListener(type, (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }
  document.body.append(scrim, panel);
  let open = false;
  const hide = () => {
    open = false;
    hideLiveGlass(panel, scrim);
  };
  send.addEventListener('click', () => {
    if (!open) return;
    hide();
    opts.onSend();
  });
  notNow.addEventListener('click', () => {
    if (!open) return;
    hide();
    opts.onClose();
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    hide();
    opts.onClose();
  });
  return {
    element: panel,
    show(opponent: string, secs: number) {
      name.textContent = opponent;
      what.textContent = LIVE.duelQuestion;
      terms.textContent = LIVE.duelTerms(secs);
      showLiveGlass(panel, scrim);
      open = true;
      send.focus({ preventScroll: true });
    },
    hide,
    isOpen: () => open,
  };
};

/** A quiet glass line ("Fern: Not now"). */
export const createGlassNote = (): ((text: string, ms?: number) => void) => {
  const note = el('div', 'live-glass');
  note.dataset.mode = 'note';
  note.setAttribute('role', 'status');
  note.hidden = true;
  document.body.append(note);
  let t = 0;
  return (text, ms = 2600) => {
    note.textContent = text;
    note.hidden = false;
    window.clearTimeout(t);
    t = window.setTimeout(() => (note.hidden = true), ms);
  };
};

export type PillModel =
  | { kind: 'hidden' }
  | { kind: 'away'; name: string }
  | { kind: 'ready'; name: string; secs: number }
  | { kind: 'disabled'; label: string }
  | { kind: 'waiting'; label: string; name: string; secs: number }
  | { kind: 'live' };

const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.4 2.5 5 13.6h6.1l-1.3 7.9 8.6-11.3h-6.2z"/></svg>';

/**
 * The real-time bolt (owner, 2026-10-15): an icon-only control. It sits in the HUD header right of
 * the hamburger, so it never competes with the chat controls in the far corner. Outline = no
 * real-time duel possible right now; filled and glowing = the opponent is here, tap to ask for
 * confirmation; breathing = the invite is waiting, tap to cancel; steady = the duel is live. The
 * state words stay in a visually hidden `.label` and the accessible name, never on screen.
 */
export const createPill = (onTap: () => void, onCancel: () => void) => {
  const pill = el('button', 'live-pill');
  pill.type = 'button';
  pill.dataset.live = 'pill';
  pill.hidden = true;
  pill.innerHTML = BOLT;
  const label = el('span', 'label');
  pill.append(label);
  let state: PillModel['kind'] = 'hidden';
  pill.addEventListener('click', () => {
    if (state === 'waiting') onCancel(); // the whole icon is the way back out of a waiting invite
    else if (state === 'ready') onTap();
  });
  const attach = () => {
    if (pill.parentElement) return;
    const menu = document.getElementById('hud-menu');
    // Immediately right of the menu, in the header grid's own second column.
    if (menu?.parentElement) menu.after(pill);
    else document.getElementById('game')?.prepend(pill);
  };
  return {
    element: pill,
    render(m: PillModel, look: BoltLook) {
      attach();
      state = m.kind;
      pill.dataset.state = m.kind;
      pill.hidden = look === 'hidden';
      if (look === 'hidden') delete pill.dataset.presence;
      else pill.dataset.presence = look;
      pill.setAttribute('aria-disabled', String(!(m.kind === 'ready' || m.kind === 'waiting')));
      label.textContent = '';
      if (m.kind === 'ready') {
        label.textContent = LIVE.goLive;
        pill.setAttribute('aria-label', LIVE.goLiveAria(m.name, m.secs));
      } else if (m.kind === 'waiting') {
        label.append(el('span', 'full', LIVE.waitingFor(m.name)), el('span', 'short', LIVE.waitingShort), el('span', 'tiny', LIVE.waitingTiny));
        pill.setAttribute('aria-label', `${m.label}. ${LIVE.cancel}`);
      } else if (m.kind === 'disabled') {
        label.textContent = m.label;
        pill.setAttribute('aria-label', m.label);
      } else if (m.kind === 'away') {
        label.textContent = LIVE.away;
        pill.setAttribute('aria-label', LIVE.awayAria(m.name));
      } else if (m.kind === 'live') {
        label.textContent = LIVE.live;
        pill.setAttribute('aria-label', LIVE.chipAria(0));
      }
    },
  };
};

/**
 * The 600 ms go-live moment: both homes pulse once (`homeKeys`: mine first). From then on the cockpit
 * tells a Blitz duel's story: the LED stopwatch counts the turn, the dot display says whose it is.
 */
export const lightHomes = (homeKeys: readonly string[], reduceMotion: boolean): void => {
  if (reduceMotion) return;
  for (const key of homeKeys) {
    const hex = document.querySelector<SVGGElement>(`#board .hex-cell[data-key="${key}"]`);
    if (!hex) continue;
    const r = hex.getBoundingClientRect();
    const size = Math.min(r.width, r.height) * RING_FIT;
    const { svg } = ringSvg('live-ring pulse', size / 2, ringStrokes(size));
    svg.dataset.live = 'pulse';
    Object.assign(svg.style, { left: `${r.left + r.width / 2 - size / 2}px`, top: `${r.top + r.height / 2 - size / 2}px`, width: `${size}px`, height: `${size}px` });
    document.body.append(svg);
    window.setTimeout(() => svg.remove(), 650);
  }
};

/** The end-of-live window: Back to <what I was doing> · Rematch · Close. */
export const createEndWindow = () => {
  const scrim = el('div', 'live-scrim');
  scrim.hidden = true;
  const panel = el('section', 'live-glass');
  panel.dataset.mode = 'end';
  panel.dataset.live = 'end';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  const dot = el('span', 'lg-dot');
  const title = el('div', 'lg-name', LIVE.endedTitle);
  title.id = 'live-end-title';
  panel.setAttribute('aria-labelledby', title.id);
  const why = el('div', 'lg-what');
  const actions = el('div', 'lg-actions');
  panel.append(dot, title, why, el('div', 'lg-terms'), actions);
  document.body.append(scrim, panel);
  const hide = () => {
    hideLiveGlass(panel, scrim);
  };
  scrim.addEventListener('click', hide);
  return {
    element: panel,
    isOpen: () => !panel.hidden,
    hide,
    show(opts: { reason: string; back: { label: string; run: () => void } | null; rematch: (() => void) | null }) {
      why.textContent = opts.reason;
      actions.textContent = '';
      const close = el('button', '', LIVE.close);
      close.type = 'button';
      close.dataset.live = 'end-close';
      close.addEventListener('click', hide);
      actions.append(close);
      if (opts.rematch) {
        const r = el('button', opts.back ? '' : 'primary', LIVE.rematch);
        r.type = 'button';
        r.dataset.live = 'rematch';
        const go = opts.rematch;
        r.addEventListener('click', () => {
          hide();
          go();
        });
        actions.append(r);
      }
      if (opts.back) {
        const b = el('button', 'primary', opts.back.label);
        b.type = 'button';
        b.dataset.live = 'back';
        const go = opts.back.run;
        b.addEventListener('click', () => {
          hide();
          go();
        });
        actions.append(b);
      }
      showLiveGlass(panel, scrim);
      (actions.lastElementChild as HTMLElement | null)?.focus({ preventScroll: true });
    },
  };
};

/** "Leave live" in the pause menu, shown only while this match is live. */
export const mountLeaveItem = (onLeave: () => void): ((show: boolean) => void) => {
  const btn = el('button', 'btn ghost gm-act', LIVE.leaveLive);
  btn.type = 'button';
  btn.id = 'gm-leave-live';
  btn.dataset.live = 'leave';
  btn.hidden = true;
  btn.addEventListener('click', () => {
    if (!window.confirm(LIVE.leaveConfirm)) return;
    document.querySelector<HTMLElement>('#sheet-menu [data-close]')?.click();
    onLeave();
  });
  const resign = document.getElementById('gm-resign');
  if (resign?.parentElement) resign.parentElement.insertBefore(btn, resign);
  else document.querySelector('#sheet-menu .gm-acts')?.append(btn);
  return (show) => {
    btn.hidden = !show;
  };
};
