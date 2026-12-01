// Visual effects for the board and the page: flash, sparks, floating numbers, captions,
// the turn banner and flying cards. They only decorate; they never change game state.
import { SUIT_NAMES } from '../../../src/engine/index.js';
import type { Card } from '../../../src/engine/index.js';
import type { BoardView } from './board.js';
import { S, centerOf, el, star } from './board.js';
import { BOMB_INDEX_SVG, BOMB_SVG, FRUIT_SVG, SUIT_SVG } from './icons.js';
declare const __CHANNEL__: string;
const IS_FUTA04 = typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05');
import { FRUIT } from '../../../src/strings.js';
import { ParticleBudget } from '../logic/juice.js';
import { JUICE } from '../logic/flourish.js';
import { EASE, MOTION, PINNED, oppDealMs } from '../logic/motion.js';
import { STRIKE_TIMING, fitStrikeLanding, strikeCardSize, strikeFlightFrames } from '../logic/strike.js';
import { planBoomerang } from './throw-boomerang.js';
import { dustSpecks } from '../logic/impact.js';

const $ = (id: string) => document.getElementById(id) as HTMLElement;

/**
 * THE CUT'S NUMBER, DESIGNED (owner, 2026-12-01: "the numbers have to look designed and lowkey, not
 * that random. make it clean"). It was a mint pill with a 2 px border. Now it is the game's own
 * numeral and nothing else: Futasaku Numerals in the board's ivory, set just above the cut, with a
 * soft dark edge so it reads on grass and on stone alike. No box, no border, no bounce. A Big/Huge
 * cut is one size larger and draws a single hairline rule beneath it when the count is complete.
 * My own losses use the same form in a muted warm red.
 */
const CUT_NUMBER_CSS = `
#cut-float .float {
  transform: translate(-50%, -100%);
  padding: 0; border: 0; border-radius: 0; background: none;
  font-family: 'Futasaku Numerals', var(--font-display, serif);
  font-weight: 700; font-size: 21px; line-height: 1; letter-spacing: .03em;
  font-variant-numeric: lining-nums tabular-nums;
  color: #f1eadc;
  text-shadow: 0 1px 0 rgba(12, 13, 14, .7), 0 0 8px rgba(12, 13, 14, .55);
}
#cut-float .float.major { font-size: 27px; }
#cut-float .float.bad { color: #e2a999; }
#cut-float .float::after {
  content: ''; position: absolute; left: 6%; right: 6%; bottom: -6px; height: 1px;
  background: currentColor; opacity: .5; transform: scaleX(0); transform-origin: 50% 50%;
  transition: transform 240ms cubic-bezier(0.2, 0.9, 0.2, 1);
}
#cut-float .float.ruled::after { transform: scaleX(1); }
`;

type FlightBox = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** Keep the card's own proportions and leave room for its small landing overshoot. */
export const fitBombLanding = (card: FlightBox, hex: FlightBox, view: FlightBox) => {
  const margin = 4;
  const scale = Math.min(1, .88 * hex.width / card.width, .88 * hex.height / card.height,
    (view.width - 2 * margin) / (1.1 * card.width), (view.height - 2 * margin) / (1.1 * card.height));
  const halfWidth = card.width * scale * .55 + margin;
  const halfHeight = card.height * scale * .55 + margin;
  const x = Math.min(view.left + view.width - halfWidth, Math.max(view.left + halfWidth, hex.left + hex.width / 2));
  const y = Math.min(view.top + view.height - halfHeight, Math.max(view.top + halfHeight, hex.top + hex.height / 2));
  return { x, y, scale };
};

const flightViewport = (): FlightBox => {
  const view = window.visualViewport;
  return view ? { left: view.offsetLeft, top: view.offsetTop, width: view.width, height: view.height }
    : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
};

export const anim = (target: Element | null | undefined, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
  if (!target) return null;
  try {
    return target.animate(frames, { fill: 'backwards', ...opts });
  } catch {
    return null;
  }
};
export const removeAfter = (a: Animation | null, node: Element, fallbackMs: number) => {
  if (a) a.finished.then(() => node.remove()).catch(() => node.remove());
  else setTimeout(() => node.remove(), fallbackMs);
};

/**
 * A throw onto the pile. The .68 mark is when the real pile top may change; the card is still a
 * hair small there. It then clicks to the pile's own size and only then fades, so the fade covers
 * an identical card and the old top never flashes. The whole flight stays on `EASE.out`: the
 * settle is these three frames, not a new curve on the fade.
 */
export const THROW_PILE = Object.freeze({
  landAt: 0.68,
  clickAt: 0.8,
  seatedAt: 0.9,
  approach: 0.96,
  click: 1.02,
});

export const throwPileFrames = (dx: number, dy: number, sc: number): Keyframe[] => {
  const approach = sc * THROW_PILE.approach;
  const click = sc * THROW_PILE.click;
  return [
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * .55}px, ${dy * .55 - 20}px) scale(${(1 + sc) / 2})`, opacity: 1, offset: .48 },
    { transform: `translate(${dx}px, ${dy}px) scale(${approach})`, opacity: 1, offset: THROW_PILE.landAt },
    { transform: `translate(${dx}px, ${dy}px) scale(${click})`, opacity: 1, offset: THROW_PILE.clickAt },
    { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 1, offset: THROW_PILE.seatedAt },
    // NO FADE (owner, 2026-11-10: "the card that just flew to the discard pile should cover the prev
    // card as it lands"): the pile is already this card underneath; the flyer simply goes.
    { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, opacity: 1 },
  ];
};

/**
 * The opponent's throw's beat: a short reveal on their seat, then the arc into the pile. OWNER
 * CHANGED THE VALUES (2026-11-20: "speed up ALL the throw fly animations"): every leg is 80% of
 * what it was (reveal 80 -> 64, arc 260 -> 208; the quick catch-up 45/175 -> 36/140), so the shape
 * — how long it holds the face before it leaves — is exactly the same.
 */
export const OPP_THROW = Object.freeze({ reveal: 64, arc: 208, quickReveal: 36, quickArc: 140 });

/** The class for a card's look: its suit (s0-s3), or `fruit` for a v0.6 Fruit card. */
export const suitClass = (c: Card): string => (c.suit === null ? 'fruit' : `s${c.suit}`);

/**
 * A card's face: number and suit, or (a Fruit card, v0.8 UI pass) the same two parts with the
 * mushroom in both places: a small corner index where the number sits, a big icon where the suit sits.
 */
export const cardFace = (c: Card) => {
  const art = IS_FUTA04 ? c.suit === null
    ? '<span class="futa04-card-art futa04-card-bomb" data-card-art="bomb" aria-hidden="true"></span>'
    : `<span class="futa04-card-art" data-card-art="${c.suit}:${c.rank}" style="background-position:${((c.rank - 1) % 3) * 50}% ${Math.floor((c.rank - 1) / 3) * 50}%" aria-hidden="true"></span>`
    : '';
  // NO browser-native `title` (owner, 2026-11-20): the suit's name is drawn in the game's own quiet
  // detail bubble (ui/card-tip.ts), while the card button's aria-label still speaks the full card
  // name for keyboard and touch.
  return art + (c.suit === null
    ? `<span class="c-num c-idx" aria-hidden="true">${IS_FUTA04 ? BOMB_INDEX_SVG : FRUIT_SVG}</span><span class="c-suit c-fruit" data-card-detail="${IS_FUTA04 ? 'Bomb' : FRUIT.print}">${IS_FUTA04 ? BOMB_SVG : FRUIT_SVG}</span>`
    : `<span class="c-num num">${c.rank}</span><span class="c-suit" data-card-detail="${SUIT_NAMES[c.suit]}">${SUIT_SVG[c.suit]}</span>`);
};

export const shakeFrames = (a: number): Keyframe[] => [
  { transform: 'translate(0,0)' },
  { transform: `translate(${-a}px, ${a * 0.4}px)` },
  { transform: `translate(${a * 0.8}px, ${-a * 0.3}px)` },
  { transform: `translate(${-a * 0.55}px, ${a * 0.25}px)` },
  { transform: `translate(${a * 0.35}px, ${-a * 0.15}px)` },
  { transform: `translate(${-a * 0.2}px, ${a * 0.1}px)` },
  { transform: 'translate(0,0)' },
];

/** Heavier, slower board thud for Blast — lowkey but you feel the weight. */
export const heavyShakeFrames = (a: number): Keyframe[] => [
  { transform: 'translate(0,0) scale(1)' },
  { transform: `translate(${-a * 0.9}px, ${a * 0.55}px) scale(1.012)`, offset: 0.12 },
  { transform: `translate(${a * 0.7}px, ${-a * 0.35}px) scale(0.995)`, offset: 0.32 },
  { transform: `translate(${-a * 0.45}px, ${a * 0.28}px) scale(1.008)`, offset: 0.52 },
  { transform: `translate(${a * 0.25}px, ${-a * 0.12}px) scale(1)`, offset: 0.72 },
  { transform: `translate(${-a * 0.1}px, ${a * 0.06}px)`, offset: 0.88 },
  { transform: 'translate(0,0) scale(1)' },
];

/** Effects bound to the board and the current animation speed / motion settings. */
export const createEffects = (board: BoardView, timeScale: () => number, motion: () => number) => {
  // At most 60 particles on screen at once; each one frees its slot when it ends.
  const particles = new ParticleBudget(60);
  const particle = (node: Element, a: Animation | null, ms: number) => {
    const done = () => {
      node.remove();
      particles.free(1);
    };
    if (a) a.finished.then(done).catch(done);
    else setTimeout(done, ms);
  };

  /**
   * A soft ring spreading from a hex (photosensitivity: at most 35% strength, fading at once).
   * `dark` draws the Mega Bomb's short dark pulse instead; `ms`/`radius` size the pulse to the
   * destroyed set (opacity stays at or under 40%).
   */
  function flash(key: string, f: number, big: boolean, opts: { ms?: number; dark?: boolean; radius?: number } = {}) {
    const { x, y } = centerOf(key);
    const r0 = S * (opts.radius ?? 0.5);
    const c = el('circle', { cx: x, cy: y, r: r0, class: `fx-flash${big ? ' big' : ''}${opts.dark ? ' dark' : ''}` }, board.fx);
    const ms = opts.ms ?? 624 * Math.max(f, 0.3);
    const alpha = opts.dark ? 0.42 : 0.38;
    const grow = big ? 3.4 : opts.radius ? Math.max(2.35, opts.radius * 1.75) : 2.35;
    removeAfter(anim(c, [{ transform: 'scale(.3)', opacity: alpha }, { transform: `scale(${grow})`, opacity: 0 }], { duration: ms, easing: EASE.out, fill: 'forwards' }), c, ms + 60);
  }

  /** Part 2: the cut's impact flash: local (a few hexes), white at `alpha` (≤38%), short.
   *  `linkTo` is the torn edge: one hex (the link that snapped), or several for a Severe cut so
   *  the flash runs along the whole seam. */
  function cutFlash(key: string, ms: number, alpha: number, radius: number, linkTo?: string | readonly string[]) {
    if (ms <= 0 || alpha <= 0) return;
    const { x, y } = centerOf(key);
    const links = linkTo === undefined ? [] : typeof linkTo === 'string' ? [linkTo] : linkTo;
    const a = Math.min(0.38, alpha * (IS_FUTA04 ? 1.12 : 1));
    const c = IS_FUTA04 && links.length
      ? el('path', { d: links.map((k) => {
          const o = centerOf(k);
          return `M${x.toFixed(2)},${y.toFixed(2)}L${o.x.toFixed(2)},${o.y.toFixed(2)}`;
        }).join(''), fill:'none',stroke:'#fff2d2','stroke-width':3.2,'stroke-linecap':'round' }, board.fx)
      : el('circle', { cx: x, cy: y, r: S * radius * (IS_FUTA04 ? 1.08 : 1), class: 'fx-cutflash' }, board.fx);
    removeAfter(anim(c, [{ opacity: a }, { opacity: 0 }], { duration: Math.max(ms, IS_FUTA04 ? ms * 1.15 : ms), easing: EASE.out, fill: 'forwards' }), c, ms + 50);
  }

  /** A surviving tile beside a Severe cut: a 1.5px flinch toward the tear and a 6% dim, then back. */
  function flinch(key: string, origin: string, ms: number) {
    if (motion() === 0) return;
    const tile = board.tile(key);
    if (!tile || ms <= 0) return;
    const p = centerOf(key);
    const o = centerOf(origin);
    const len = Math.hypot(p.x - o.x, p.y - o.y) || 1;
    const dx = ((o.x - p.x) / len) * 1.5;
    const dy = ((o.y - p.y) / len) * 1.5;
    anim(tile, [
      { transform: 'translate(0,0)', opacity: 1 },
      { transform: `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`, opacity: 0.94, offset: 0.45 },
      { transform: 'translate(0,0)', opacity: 1 },
    ], { duration: ms, easing: EASE.out });
  }

  /** A burst of n small sparks from a hex (a tile replaced, a big grow, a win). */
  function sparks(key: string, who: 'you' | 'bot', delay: number, f: number, n = 9) {
    if (motion() === 0) return;
    const { x, y } = centerOf(key);
    const k = particles.take(n);
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2 + i;
      const d = S * (0.7 + (i % 3) * 0.28);
      const p = el('path', { d: star(x, y, 3.4), class: `fx-spark ${who}` }, board.fx);
      particle(p, anim(p, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(.2)`, opacity: 0 }], { duration: 672 * f, delay, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' }), 960);
    }
  }

  /** One grey mote drifting up and away from a cut-off tile (a short ash fade). */
  function drift(key: string, delay: number, f: number, n = 1) {
    if (motion() === 0) return;
    const { x, y } = centerOf(key);
    const count = IS_FUTA04 ? Math.min(n + 1, 3) : n;
    const k = particles.take(count);
    for (let i = 0; i < k; i++) {
      const dx = (i % 2 ? 1 : -1) * (4 + ((x + i * 7) % 9));
      // Beta 0.8: a soft glow (svg.board .fx-mote uses the dust gradient), so a little larger than the old dot
      const c = el('circle', { cx: x, cy: y, r: IS_FUTA04 ? 2.8 : 1.6, class: 'fx-mote' }, board.fx);
      particle(c, anim(c, [{ transform: 'translate(0,0)', opacity: IS_FUTA04 ? 0.6 : 0.85 }, { transform: `translate(${dx}px, ${-S * 0.6}px)`, opacity: 0 }], { duration: MOTION.move * f, delay: delay + i * PINNED.ripple, easing: EASE.out, fill: 'both' }), MOTION.move * f + 240);
    }
  }

  /**
   * Beta 0.8: a few specks of dust thrown up by a Bomb or a Blast. Each is a soft-edged glow (the
   * board's `fx-dust` radial gradient, never a flat dot), leaves in its own direction, drifts out and
   * settles downward as it fades, with its own size, brightness and timing.
   */
  function dust(key: string, n: number, f: number, seed: number) {
    if (motion() === 0 || n <= 0) return;
    const { x, y } = centerOf(key);
    const specks = dustSpecks(particles.take(n), seed);
    for (const d of specks) {
      const c = el('circle', { cx: x, cy: y, r: (S * d.r).toFixed(2), class: 'fx-dust' }, board.fx);
      const tx = S * d.dx;
      const ty = S * d.dy;
      particle(c, anim(c, [
        { transform: 'translate(0,0) scale(.6)', opacity: 0 },
        { transform: `translate(${(tx * 0.55).toFixed(1)}px, ${(ty * 0.55).toFixed(1)}px) scale(1)`, opacity: d.peak, offset: 0.22 },
        { transform: `translate(${tx.toFixed(1)}px, ${(ty + S * d.fall).toFixed(1)}px) scale(.85)`, opacity: 0 },
      ], { duration: d.dur * f, delay: d.delay * f, easing: EASE.out, fill: 'both' }), (d.dur + d.delay) * f + 120);
    }
  }

  /**
   * Beta 0.8: the light dips for a heavy impact: one soft vignette over the board, peak `amount`
   * (≤0.26), in and out once. A plain opacity fade on one layer that exists only while it plays.
   */
  function impactDim(amount: number, ms: number) {
    if (amount <= 0 || ms <= 0) return;
    // The whole screen dims, not the board's box (owner, 2026-11-08: on desktop it stopped at the
    // board's edge "like a rectangle"): a fixed, full-viewport layer inside the game.
    // On the page itself, not inside #game: an installed app gives #game its measured height, which
    // can stop short of the screen (owner, 2026-11-09: a strip below the deck stayed lit).
    // z-index 3 at the root is above every screen (1) and below every overlay.
    const host = document.body;
    const d = document.createElement('div');
    d.className = 'impact-dim';
    host.appendChild(d);
    removeAfter(anim(d, [{ opacity: 0 }, { opacity: amount, offset: 0.18 }, { opacity: 0 }], { duration: ms, easing: EASE.out, fill: 'forwards' }), d, ms + 60);
  }

  /** One tiny spark for a small move. */
  function spark(key: string, delay: number, f: number) {
    if (motion() === 0 || !particles.take(1)) return;
    const { x, y } = centerOf(key);
    const p = el('path', { d: star(x + S * 0.35, y - S * 0.35, 3), class: 'fx-spark you' }, board.fx);
    particle(p, anim(p, [{ transform: 'scale(0)', opacity: 1 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.4 }, { transform: 'scale(0)', opacity: 0 }], { duration: 420 * f, delay, fill: 'both', transformOrigin: 'center' } as KeyframeAnimationOptions), 600);
  }

  function boardWrapPoint(key: string | null) {
    const wrap = $('board-wrap').getBoundingClientRect();
    if (!key) return { x: wrap.width / 2, y: wrap.height * 0.16 };
    const p = board.screenPoint(key);
    return { x: p.x - wrap.left, y: p.y - wrap.top };
  }

  /**
   * THE CUT'S NUMBER IS SHOWN ON THE BOARD (owner, 2026-12-01: "yes show it on the board"). The
   * product cockpit hides the board's caption layer (`#captions`) by design, and the cut's −N lived
   * there, so it was never seen in the live game. The cut's number now has its own layer over the
   * board, which nothing hides; every other caption stays where it was. Decoration only: the display
   * and the caption text still speak the cut.
   */
  const cutFloatHost = (): HTMLElement => {
    const have = document.getElementById('cut-float');
    if (have) return have;
    const host = document.createElement('div');
    host.id = 'cut-float';
    host.className = 'captions';
    host.setAttribute('aria-hidden', 'true');
    $('board-wrap').appendChild(host);
    if (!document.getElementById('cut-float-style')) {
      const style = document.createElement('style');
      style.id = 'cut-float-style';
      style.textContent = CUT_NUMBER_CSS;
      document.head.append(style);
    }
    return host;
  };

  /** The cut's number at rest above its hex; `major` (Big/Huge) is set a size larger with its rule. */
  const cutNumber = (text: string, key: string, tone: string, major: boolean): HTMLElement => {
    const d = document.createElement('div');
    d.className = `float num ${tone}${major ? ' major' : ''}`;
    d.textContent = text;
    const p = boardWrapPoint(key);
    d.style.left = `${p.x}px`;
    d.style.top = `${p.y - S * 0.62}px`;
    return d;
  };
  /** It leaves the way it came: a short hold, then up a few pixels and out. No bounce, no scale. */
  const cutNumberLeave = (d: HTMLElement, f: number) => {
    const ms = 900 * Math.max(f, 0.5);
    removeAfter(anim(d, [
      { translate: '0 0', opacity: 1 },
      { translate: '0 0', opacity: 1, offset: 0.5 },
      { translate: '0 -8px', opacity: 0 },
    ], { duration: ms, easing: EASE.out, fill: 'forwards' }), d, ms);
    return ms;
  };

  function floatText(text: string, key: string, tone: string, f: number, force = false, stamp = false) {
    // Futa04 tells most of this through the LED and the outcome light; a cut's single −N is the
    // one floating payoff it keeps (and never with Reduce motion, which the caller guards).
    if (IS_FUTA04 && !force) return;
    if (force) {
      // The cut's own number, on the board's visible layer, in its designed form (CUT_NUMBER_CSS):
      // it fades in a few pixels low, draws its rule on a Big/Huge cut (`stamp`), holds, and leaves.
      const n = cutNumber(text, key, tone, stamp);
      cutFloatHost().appendChild(n);
      anim(n, [{ translate: '0 4px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: MOTION.quick * Math.max(f, 0.5), easing: EASE.out });
      if (stamp && motion() > 0) requestAnimationFrame(() => n.classList.add('ruled'));
      setTimeout(() => cutNumberLeave(n, f), 700 * Math.max(f, 0.5));
      setTimeout(() => n.remove(), 2400);
      return;
    }
    const d = document.createElement('div');
    d.className = `float num ${tone}`;
    d.textContent = text;
    const p = boardWrapPoint(key);
    d.style.left = `${p.x}px`;
    d.style.top = `${p.y}px`;
    $('captions').appendChild(d);
    removeAfter(anim(d, [{ transform: 'translate(-50%, -20%) scale(.7)', opacity: 0 }, { transform: 'translate(-50%, -90%) scale(1.15)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, -200%) scale(1)', opacity: 0 }], { duration: 1600 * Math.max(f, 0.5), easing: 'ease-out', fill: 'forwards' }), d, 1600);
  }

  /**
   * Juice pass 2, item 4: THE RUNNING COUNT. The cut's ONE number counts the tiles as they fall
   * (`ticks`, from logic/flourish.ts `cutCountTicks`), then leaves exactly as `floatText` does at
   * `payoffAt`. One element, never one per tile. The caller skips it with Reduce motion.
   */
  function floatCount(ticks: readonly { at: number; n: number }[], key: string, tone: string, f: number, payoffAt: number, stamp: boolean, alive: () => boolean) {
    if (!ticks.length) return;
    const d = cutNumber('', key, tone, stamp);
    let shown = false;
    for (const t of ticks) {
      setTimeout(() => {
        if (!alive() && !shown) return;
        if (!shown) { shown = true; cutFloatHost().appendChild(d); }
        d.textContent = `−${t.n}`;
        // one quiet step per tick: the new figure comes up from just below, never a pop
        anim(d, [{ translate: '0 3px', opacity: 0.55 }, { translate: '0 0', opacity: 1 }], { duration: JUICE.countTickMs * Math.max(f, 0.5), easing: EASE.out });
      }, t.at);
    }
    const end = Math.max(payoffAt, ticks[ticks.length - 1]!.at);
    // the count is complete: a Big/Huge cut draws its rule, then the number holds and leaves
    setTimeout(() => {
      if (!shown) return;
      if (stamp) d.classList.add('ruled');
      setTimeout(() => cutNumberLeave(d, f), 380 * Math.max(f, 0.5));
    }, end);
    // whatever happens to the timers above, the number never outlives its moment
    setTimeout(() => d.remove(), end + 2400);
  }

  function caption(text: string, key: string | null, tone: string) {
    if (IS_FUTA04) return;
    const box = $('captions');
    const d = document.createElement('div');
    d.className = `caption ${tone}`;
    d.textContent = text;
    const p = boardWrapPoint(key);
    const wrap = $('board-wrap').getBoundingClientRect();
    d.style.left = `${Math.min(Math.max(p.x, 110), wrap.width - 110)}px`;
    d.style.top = `${Math.min(Math.max(p.y + (key ? S * 1.1 : 0), 20), wrap.height - 40)}px`;
    box.querySelectorAll('.caption').forEach((c) => c.remove());
    box.appendChild(d);
    const ms = 2400 * Math.max(timeScale(), 0.7);
    removeAfter(anim(d, [{ opacity: 0, transform: 'translate(-50%, 6px)' }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0, transform: 'translate(-50%, 0)' }], { duration: ms, fill: 'forwards' }), d, ms);
  }

  function banner(text: string, tone?: 'you' | 'bot' | 'big' | 'calm') {
    if (IS_FUTA04) return;
    const b = $('banner');
    b.textContent = text;
    b.className = `banner ${tone ?? 'you'}`;
    const f = Math.max(timeScale(), 0.5);
    anim(
      b,
      motion() === 0
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }]
        : [{ transform: 'translate(-50%, 0) translateX(-40vw)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1, offset: 0.22 }, { transform: 'translate(-50%, 0)', opacity: 1, offset: 0.75 }, { transform: 'translate(-50%, 0) translateX(30vw)', opacity: 0 }],
      { duration: 1300 * f, easing: 'ease-in-out', fill: 'both' },
    );
  }

  /**
   * The human's throw: from the hand to the Throw pile. `onLand` fires once, at the instant the
   * card is seated on the pile (the .68 stop of the flight), so the caller can advance the pile
   * top then — NOT after the fade. The card then fades away over the identical new top, so the
   * old card is never uncovered: that fade-over-the-old-top was the "previous card flashes again"
   * the owner saw (2026-10-20).
   */
  function flyCard(c: Card, from: DOMRect, to: DOMRect, f: number, onLand?: () => void, boardTarget = false, beatMs = 0) {
    // A hidden source has no box: there is nothing to fly from (and the scale would explode).
    if (from.width < 1 || from.height < 1 || to.width < 1 || to.height < 1) { onLand?.(); return; }
    const d = document.createElement('div');
    d.className = `flyer card ${suitClass(c)}`;
    d.innerHTML = cardFace(c);
    // A Bomb that lands ON A TILE plays the strike's own beat (logic/strike.ts): the card arrives
    // with the replay's overshoot, stays whole on the tile while the burst goes, and fades out with
    // the replay's tiny swell. It used to fly the PILE's curve and then simply vanish — a jump-cut
    // with nothing underneath it, which read as "not smooth" (owner, 2026-11-20).
    const strike = boardTarget && IS_FUTA04;
    // The card's box at the landing is the STRIKE's size — 2.15 hex radii tall, as in the replay —
    // and carries the hand card's own aspect, so the art is painted exactly as the player picked it
    // up (no squash, no extra `cover` crop at the top and bottom).
    const sized = strike ? strikeCardSize(to, from.width / from.height) : null;
    const landing = sized ? fitStrikeLanding(to, flightViewport(), sized.width, sized.height) : null;
    const classic = boardTarget && !landing ? fitBombLanding(from, to, flightViewport()) : null;
    const box = landing ? { width: landing.width, height: landing.height } : { width: from.width, height: from.height };
    const left = landing ? landing.x - box.width / 2 : from.left;
    const top = landing ? landing.y - box.height / 2 : from.top;
    Object.assign(d.style, { left: `${left}px`, top: `${top}px`, width: `${box.width}px`, height: `${box.height}px` });
    document.body.appendChild(d);
    const fromMid = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
    // A landing card is already centred on its tile: a frame only moves it back to the hand.
    // Every other flight starts at the hand's own box: a frame moves it to where it lands.
    const dx = landing ? fromMid.x - (left + box.width / 2) : (classic?.x ?? to.left + to.width / 2) - fromMid.x;
    const dy = landing ? fromMid.y - (top + box.height / 2) : (classic?.y ?? to.top + to.height / 2) - fromMid.y;
    const sc = landing ? 1 : classic?.scale ?? to.height / from.height;
    const frames: Keyframe[] = motion() === 0
      ? [{ opacity: 1 }, { opacity: 0 }]
      : landing
        // `logic/strike.ts` is pure (no DOM types), so its frames are handed to the DOM here
        ? strikeFlightFrames({ dx, dy, startScale: from.width / box.width, liftPx: Math.max(to.width, to.height) / 2 }) as Keyframe[]
        : IS_FUTA04
          ? throwPileFrames(dx, dy, sc)
          : [{ transform: 'translate(0,0) rotateY(0deg)' }, { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) rotateY(90deg) scale(${(1 + sc) / 2})`, offset: 0.5 }, { transform: `translate(${dx}px, ${dy}px) rotateY(0deg) scale(${sc})` }];
    const duration = (landing && beatMs > 0 ? beatMs : IS_FUTA04 ? PINNED.throwFlight : 440) * f;
    if (onLand && IS_FUTA04) {
      // A pile landing hands the pile over on its own mark; a tile landing on the strike's.
      if (landing) setTimeout(onLand, duration * STRIKE_TIMING.landEnd);
      else setTimeout(onLand, duration * THROW_PILE.landAt);
    } else onLand?.();
    // A LANDING RUNS LINEAR, ON PURPOSE: an animation-level easing re-times the KEYFRAME OFFSETS
    // (measured: 312 ms into a 624 ms beat with EASE.out reported progress 0.96, so the card was
    // already gone at a fifth of its beat). The strike's offsets ARE its timing — the curve is
    // inside `strikeFlightFrames` — so the only honest easing here is `linear`. Every other flight
    // keeps the shared out-curve over its own offsets.
    removeAfter(anim(d, frames, landing
      ? { duration, easing: 'linear', fill: 'forwards' }
      : { duration, easing: IS_FUTA04 ? EASE.out : 'ease-in-out', fill: 'forwards' }), d, duration + 40);
    return duration;
  }

  /**
   * The swipe-up throw: REPLACES the ordinary flyCard for that one gesture (never stacks on it).
   * The card lifts from the hand, settles over the board, then boomerangs back onto the real
   * Throw pile. Returns the time it runs; with Reduce motion / Speed off it returns 0, hands the
   * pile over immediately and never creates a flyer.
   */
  function throwBoomerang(
    c: Card,
    from: DOMRect,
    boardPoint: { x: number; y: number },
    to: DOMRect,
    f: number,
    onLand?: () => void,
    opts: { spin?: boolean } = {},
  ): number {
    // the hand's middle: a card left of it bows and turns one way, right of it the other
    const handRect = document.getElementById('hand')?.getBoundingClientRect();
    const handMid = handRect && handRect.width > 0 ? handRect.left + handRect.width / 2 : undefined;
    // The card's id varies the natural rest angle between throws (the same card always lands the
    // same way): owner, 2026-11-12, "1-3 degrees, varying between throws, NOT perfectly straight".
    // `spin` is the full-turn variant, chosen once per throw in main.ts by the deterministic gate.
    const plan = planBoomerang(from, boardPoint, to, motion() > 0 && f > 0, { width: window.innerWidth, height: window.innerHeight }, { ...(handMid === undefined ? {} : { handMid }), variant: c.id, spin: opts.spin === true });
    if (!plan.duration) {
      onLand?.();
      return 0;
    }
    const d = document.createElement('div');
    d.className = `flyer card ${suitClass(c)}`;
    d.innerHTML = cardFace(c);
    Object.assign(d.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.appendChild(d);
    const duration = plan.duration * f;
    if (onLand) setTimeout(onLand, plan.landMs * f);
    removeAfter(
      // The legs carry their own easing (throw-boomerang.ts); the whole flight runs on an even clock.
      anim(d, plan.frames, { duration, easing: 'linear', fill: 'forwards' }),
      d,
      duration + 40,
    );
    return duration;
  }

  function flyBack(from: HTMLElement, to: HTMLElement, f: number, home = false) {
    if (motion() === 0) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const d = document.createElement('div');
    d.className = 'flyer card back';
    Object.assign(d.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.appendChild(d);
    // A cancelled drag goes home at full size and settles. The rare hidden-draw fallback still
    // shrinks into a score pill, but on the same move beat — it used to be a hardcoded 380ms.
    const tx = b.left + b.width / 2 - (a.left + a.width / 2);
    const ty = b.top + b.height / 2 - (a.top + a.height / 2);
    const frames: Keyframe[] = home
      ? [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(1)`, opacity: 1, offset: 0.82 },
          { transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(1)`, opacity: 0 },
        ]
      : [
          { transform: 'translate(0,0) scale(1)', opacity: 1 },
          { transform: `translate(${(tx * 0.7).toFixed(1)}px, ${(ty * 0.7).toFixed(1)}px) scale(.6)`, opacity: 1, offset: 0.65 },
          { transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(.4)`, opacity: 0 },
        ];
    removeAfter(anim(d, frames, { duration: MOTION.move * f, easing: home ? EASE.settle : EASE.out, fill: 'forwards' }), d, 0);
  }

  /**
   * The opponent's cards live in one layer inside the game (see `.enemy-flight`). Its seat anchor
   * is placed on layout/resize, so a flight only reads two rects when it starts: never per frame.
   */
  const flightLayer = () => document.getElementById('enemy-flight');
  const clearFlights = (layer: HTMLElement) => {
    for (const n of layer.querySelectorAll('.flyer.opp')) n.remove();
  };
  const placeFlyer = (d: HTMLElement, r: DOMRect, layer: DOMRect) => {
    Object.assign(d.style, {
      left: `${(r.left - layer.left).toFixed(1)}px`,
      top: `${(r.top - layer.top).toFixed(1)}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  };

  /**
   * The opponent's hidden draw: a card back leaves the Draw pile and settles on their seat.
   * A lift, a few degrees of tilt and a short hold; never a face. Returns how long it runs.
   * Reduce motion keeps the card still on the seat and only fades it.
   */
  function oppDraw(from: HTMLElement | DOMRect, seat: HTMLElement, f: number, quick = false): number {
    const layer = flightLayer();
    if (!layer) return 0;
    clearFlights(layer);
    const a = 'getBoundingClientRect' in from ? from.getBoundingClientRect() : from;
    const b = seat.getBoundingClientRect();
    const layerRect = layer.getBoundingClientRect();
    const d = document.createElement('div');
    d.className = 'flyer card back opp';
    d.setAttribute('aria-hidden', 'true');
    placeFlyer(d, a, layerRect);
    layer.appendChild(d);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const sc = b.height / Math.max(a.height, 1);
    const atSeat = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sc.toFixed(3)})`;
    // ONE beat for every path (live reveal, async catch-up, in-game replay). A replay plays at 60%
    // of live speed (x1.67), and that used to stretch this 280 ms deal to ~467 ms and hold the
    // hand-over to the player's turn; PINNED.oppDeal is a wall-clock CEILING after every speed scale
    // (owner, 2026-11-12: "fast and snappy", never slower than the player's own draw).
    const ms = oppDealMs(f, quick);
    const frames: Keyframe[] = motion() === 0
      ? [
          { transform: atSeat, opacity: 0 },
          { transform: atSeat, opacity: 0.9, offset: 0.2 },
          { transform: atSeat, opacity: 0.9, offset: 0.8 },
          { transform: atSeat, opacity: 0 },
        ]
      : [
          { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 0.96 },
          { transform: `translate(${(dx * 0.58).toFixed(1)}px, ${(dy * 0.58 - 18).toFixed(1)}px) rotate(4deg) scale(${((1 + sc) / 2).toFixed(3)})`, opacity: 1, offset: 0.58 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(0deg) scale(${sc.toFixed(3)})`, opacity: 1, offset: 0.82 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(0deg) scale(${sc.toFixed(3)})`, opacity: 1, offset: 0.9 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(0deg) scale(${sc.toFixed(3)})`, opacity: 0 },
        ];
    removeAfter(anim(d, frames, { duration: ms, easing: EASE.out, fill: 'forwards' }), d, ms + 50);
    return ms;
  }

  /**
   * The opponent's throw: the real card turns face up on their seat, holds for a beat, then arcs
   * into the Throw pile and settles. Returns how long it runs; the caller advances the pile on
   * that arrival, never before. A Bomb gets one brief border pulse at the reveal.
   * Reduce motion: a fade on the seat, then a fade on the pile, with no travel between them.
   */
  function oppThrow(card: Card, seat: HTMLElement, pile: Element, f: number, quick = false, onLand?: () => void, boardTarget = false): number {
    const layer = flightLayer();
    if (!layer) { onLand?.(); return 0; }
    clearFlights(layer);
    const a = seat.getBoundingClientRect();
    const b = pile.getBoundingClientRect();
    if (boardTarget && (a.width < 1 || a.height < 1 || b.width < 1 || b.height < 1)) return 0;
    const layerRect = layer.getBoundingClientRect();
    const d = document.createElement('div');
    d.className = `flyer card opp ${suitClass(card)}`;
    d.setAttribute('aria-hidden', 'true');
    d.innerHTML = cardFace(card);
    placeFlyer(d, a, layerRect);
    layer.appendChild(d);
    const landing = boardTarget ? fitBombLanding(a, b, flightViewport()) : null;
    const dx = (landing?.x ?? b.left + b.width / 2) - (a.left + a.width / 2);
    const dy = (landing?.y ?? b.top + b.height / 2) - (a.top + a.height / 2);
    const sc = landing?.scale ?? b.height / Math.max(a.height, 1);
    const reveal = quick ? OPP_THROW.quickReveal : OPP_THROW.reveal;
    const arc = quick ? OPP_THROW.quickArc : OPP_THROW.arc;
    const ms = Math.max(1, Math.round((reveal + arc) * Math.max(f, 0.1)));
    const hold = reveal / (reveal + arc);
    const atSeat = 'translate(0, 0)';
    const atPile = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sc.toFixed(3)})`;
    const frames: Keyframe[] = motion() === 0
      ? [
          { transform: atSeat, opacity: 0 },
          { transform: atSeat, opacity: 1, offset: Math.min(0.5, hold * 0.45) },
          { transform: atSeat, opacity: 1, offset: hold },
          // Reduce motion: no travel - the card leaves the seat and is simply on the pile.
          { transform: atPile, opacity: 1, offset: Math.min(0.97, hold + 0.02) },
          { transform: atPile, opacity: 1 },
        ]
      : [
          { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
          { transform: 'translate(0, 0) rotate(-1deg) scale(1)', opacity: 1, offset: hold * 0.7 },
          { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1, offset: hold },
          { transform: `translate(${(dx * 0.52).toFixed(1)}px, ${(dy * 0.52 - 26).toFixed(1)}px) rotate(3deg) scale(${((1 + sc) / 2).toFixed(3)})`, opacity: 1, offset: hold + (1 - hold) * 0.55 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(-1deg) scale(${(sc * 1.04).toFixed(3)})`, opacity: 1, offset: 0.93 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(0deg) scale(${sc.toFixed(3)})`, opacity: 1 },
        ];
    // THE CARD COVERS THE OLD ONE AS IT LANDS (owner, 2026-11-10). It never fades: when the flight
    // ends the card sits exactly on the pile, fully visible, and in that same moment the pile becomes
    // this card and the flyer goes, so nothing underneath is ever uncovered. (It used to fade on the
    // pile while the pile still showed the old card: the easing runs over the whole flight, so the
    // fade began ~25% before the clock-timed swap and the old card showed through.)
    let landed = false;
    const land = () => {
      if (landed || !d.isConnected) return;
      landed = true;
      onLand?.();
      d.remove();
    };
    const flight = anim(d, frames, { duration: ms, easing: EASE.out, fill: 'forwards' });
    if (flight) void flight.finished.then(land, () => undefined);
    else land();
    removeAfter(flight, d, ms + 60);
    if (card.suit === null) {
      anim(d, [
        { boxShadow: '0 0 0 0 rgba(255,225,167,0)' },
        { boxShadow: '0 0 0 6px rgba(255,225,167,.46)', offset: 0.4 },
        { boxShadow: '0 0 0 0 rgba(255,225,167,0)' },
      ], { duration: Math.max(220, reveal * 2), easing: EASE.out, fill: 'none' });
    }
    return ms;
  }

  /** One quiet ring, only on the tile that just changed (bigger shine for a top rank). */
  const ring = (key: string, f: number, big: boolean) => {
    const { x, y } = centerOf(key);
    const c = el('circle', { cx: x, cy: y, r: S * 0.55, class: `fx-ring${big ? ' big' : ''}` }, board.fx);
    const ms = (big ? MOTION.moment : MOTION.move) * f;
    const a = anim(c, [{ transform: 'scale(0.6)', opacity: 0.95 }, { transform: `scale(${big ? 2.1 : 1.6})`, opacity: 0 }], { duration: ms, easing: EASE.out, fill: 'forwards' } as KeyframeAnimationOptions);
    removeAfter(a, c, ms + 60);
  };

  /** After a cut wave: the removed hexes' edges linger faintly, then go (about 400ms).
   *  Futa04 skips this — cut tiles must leave no remnant outline. */
  const scar = (keys: readonly string[], f: number) => {
    if (IS_FUTA04 || motion() === 0 || keys.length === 0) return;
    const g = el('g', { class: 'fx-scar' }, board.fx);
    for (const key of keys) el('path', { d: board.hexPath(key, S - 1.6), class: 'fx-scar-edge' }, g);
    const ms = 400 * Math.max(f, 0.5);
    removeAfter(anim(g, [{ opacity: 0.3 }, { opacity: 0 }], { duration: ms, easing: EASE.out, fill: 'forwards' }), g, ms + 40);
  };
  /** Fruit: spore puffs stream from each given-up tile to the target. */
  const stream = (from: readonly string[], to: string, f: number, n: number) => {
    const t = centerOf(to);
    const k = particles.take(n);
    for (let i = 0; i < k; i++) {
      const s = centerOf(from[i % from.length]!);
      const c = el('circle', { cx: s.x, cy: s.y, r: 2.2, class: 'fx-spore' }, board.fx);
      const bend = ((i % 3) - 1) * S * 0.5;
      const a = anim(
        c,
        [
          { transform: 'translate(0,0) scale(1)', opacity: 0 },
          { transform: `translate(${(t.x - s.x) / 2 + bend}px,${(t.y - s.y) / 2 - S * 0.4}px) scale(1.4)`, opacity: 0.95, offset: 0.45 },
          { transform: `translate(${t.x - s.x}px,${t.y - s.y}px) scale(0.6)`, opacity: 0 },
        ],
        { duration: (560 + (i % 4) * 60) * f, delay: i * 18 * f, easing: 'ease-in-out', fill: 'forwards' },
      );
      particle(c, a, 900 * f);
    }
  };
  return { flash, cutFlash, flinch, sparks, spark, drift, dust, impactDim, ring, stream, scar, boardWrapPoint, floatText, floatCount, caption, banner, flyCard, throwBoomerang, flyBack, oppDraw, oppThrow, particles };
};
