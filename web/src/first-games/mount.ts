// THE FIRST THREE GAMES ON SCREEN (owner, 2026-12-31; docs/game/FIRST-GAMES.md).
//
// The lights go down and only the thing to touch is lit; a hand of dots shows the move; the display does sums
// (app/lessons.ts writes them); a wrong tap shakes its head; and the few things a picture cannot say pop up as a line of words (say.ts).
//
// COST. Two still layers and one small moving group. The hand is a Web Animation with an end: it shows a step a
// few times and rests, and a quiet spell asks for it again (lessons/idle.ts). No frame loop, no timer at rest,
// nothing at all outside a staged game.
import './first-games.css';
import type { Action, State } from '../../../src/engine/index.js';
import type { Beat } from '../lessons/lessons.js';
import type { Cut } from '../player/glass-surface.js';
import { outlineOf, outlinePath } from '../player/outline.js';
import { TIP, cardPicture, handPicture } from './dots.js';
import { gestureFor, goesTo, handSize, handWait } from './plan.js';
import type { Gesture } from './plan.js';
import { handAt, mountSay, sayPlace } from './say.js';
import type { Words } from './words.js';

export type FirstGamesHooks = {
  game: HTMLElement;
  /** Motion is on: not Reduce motion, not Speed Off. */
  lively: () => boolean;
  /** Hands over the outlines of what is lit, whenever they move (player/glass-surface.ts). */
  follow: (cut: (cuts: readonly Cut[]) => void) => void;
  /** The knock of a tap that is not the one. */
  knock: () => void;
};
/** Whose light it is: my step, my move being made, their turn, a step left to me, or a hint in a real game. */
export type Light = 'mine' | 'settle' | 'theirs' | 'free' | 'hint';
export type FirstGames = ReturnType<typeof mountFirstGames>;

/** #hand's own place, px above its row (styles/24-symmetric-dock-and-menus.css). */
const HAND_RESTS = 4;
const SVG = 'http://www.w3.org/2000/svg';
type P = { x: number; y: number };

/** The numbers to turn. */
export const SHOW = Object.freeze({
  /** One press, and how many times a step is shown before the hand rests. */
  pressMs: 1500, carryMs: 2100, stepMs: 620, times: 3,
  /** From where the hand comes in, px from its target. */
  from: { x: 30, y: 46 },
});

export function mountFirstGames(h: FirstGamesHooks) {
  let lights: SVGSVGElement | null = null;
  let layer: HTMLElement | null = null;
  let said: HTMLElement | null = null;
  let hand: HTMLElement | null = null;
  let ring: HTMLElement | null = null;
  let ghost: HTMLElement | null = null;
  let running: Animation[] = [];
  let key = '';
  /** How long it has been quiet, as the idle watch counts it (lessons/idle.ts). */
  let wake = 0;
  let frame = 0;
  let again: (() => void) | null = null;

  const build = (): void => {
    if (layer) return;
    lights = document.createElementNS(SVG, 'svg');
    lights.id = 'first-lights';
    lights.setAttribute('aria-hidden', 'true');
    // the lesson light's own outlines (one shape, one edge), handed over as they move; around them the half light
    lights.innerHTML = '<defs><radialGradient id="first-pool"><stop offset=".35" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>'
      // the room's one lamp, from above
      + '<linearGradient id="first-lamp" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fae7c8" stop-opacity=".2"/><stop offset="1" stop-color="#fae7c8" stop-opacity=".07"/></linearGradient>'
      + '<mask id="first-half" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"><rect width="100%" height="100%" fill="#fff"/><g/></mask>'
      + '<filter id="first-black" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0"/></filter>'
      + '<mask id="first-cut" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"><rect width="100%" height="100%" fill="#fff"/><g/></mask></defs>'
      + '<g mask="url(#first-cut)"><rect class="first-dark" width="100%" height="100%" mask="url(#first-half)"/></g><g class="first-lit"/>';
    h.follow(cutOut);
    layer = document.createElement('div');
    layer.id = 'first-show';
    layer.setAttribute('aria-hidden', 'true');
    ring = Object.assign(document.createElement('div'), { className: 'first-ring' });
    ghost = Object.assign(document.createElement('div'), { className: 'first-ghost' });
    hand = Object.assign(document.createElement('div'), { className: 'first-hand' });
    hand.append(handPicture());
    layer.append(ring, ghost, hand);
    said = Object.assign(document.createElement('p'), { className: 'first-said' });
    said.setAttribute('role', 'status');
    lights.setAttribute('hidden', '');
    h.game.append(lights, layer, said);
    // The screen changed shape: once it is still, point at where things are now.
    let settle = 0;
    window.addEventListener('resize', () => {
      clearTimeout(settle);
      settle = window.setTimeout(() => { say.settle(); if (!layer!.hidden) { halfLight(); again?.(); } }, 350);
    }, { passive: true });
  };

  /** The lit things, cut out of the dark: the same outlines the glow is drawn on, in this drawing. */
  const cutOut = (cuts: readonly Cut[]): void => {
    lights!.querySelector('#first-cut > g')!.innerHTML = cuts.map((c) => `<path d="${c.d}" fill="${c.cover ? '#fff' : '#000'}"/>`).join('')
      + cuts.map(({ art }) => (art ? `<image href="${art.href}" x="${art.box.x.toFixed(1)}" y="${art.box.y.toFixed(1)}" width="${art.box.width.toFixed(1)}" height="${art.box.height.toFixed(1)}" preserveAspectRatio="none" filter="url(#first-black)"/>` : '')).join('');
    // An opening is not a light: burnt ground left at its own dark hardly stood out of the dimmed ground round it. The lamp
    // falls on the tile that is meant. (A home stands up out of its tile, lit by itself.)
    lights!.querySelector('.first-lit')!.innerHTML = cuts.map((c) => (c.tile && !c.art ? `<path d="${c.d}"/>` : '')).join('');
  };

  const stop = (): void => {
    cancelAnimationFrame(frame);
    clearTimeout(looks);
    aim = null;
    for (const a of running) a.cancel();
    running = [];
    layer?.classList.remove('is-still');
  };

  /** The hand is as big as suits the card it points at: on a small phone it covered most of one. */
  let size = 1;
  const fit = (selector: string): void => {
    const el = document.querySelector<HTMLElement>(selector.includes('.card') ? selector : '#hand .card');
    size = handSize(el?.offsetWidth ?? 62);
  };
  /** Where to touch a thing: the middle of a tile or a pile; a card in its open corner, under its number and its picture. */
  const touch = (selector: string): P | null => {
    const el = document.querySelector(selector);
    const box = (el?.matches('.hex-cell') ? el.querySelector(':scope > path.hex') ?? el : el)?.getBoundingClientRect();
    if (!box || !box.width) return null;
    const card = selector.includes('.card');
    return { x: box.left + box.width * (card ? 0.4 : 0.5), y: box.top + box.height * (card ? 0.68 : 0.5) };
  };
  /** The hand with its fingertip on a point. */
  const tipAt = (p: P, scale = 1): string => `translate(${(p.x - TIP.x).toFixed(1)}px, ${(p.y - TIP.y).toFixed(1)}px) scale(${(scale * size).toFixed(3)})`;
  const at = (p: P, scale: number): string => `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${scale})`;

  const run = (el: HTMLElement, frames: Keyframe[], duration: number, delay: number): void => {
    running.push(el.animate(frames, { duration, delay, iterations: SHOW.times, easing: 'linear', fill: 'none' }));
  };

  const press = (points: readonly P[], delay: number): void => {
    const total = SHOW.pressMs + (points.length - 1) * SHOW.stepMs;
    const k = (ms: number): number => Math.min(1, ms / total);
    const first = points[0]!, last = points.at(-1)!;
    const frames: Keyframe[] = [{ transform: tipAt({ x: first.x + SHOW.from.x, y: first.y + SHOW.from.y }), opacity: 0, offset: 0, easing: 'cubic-bezier(.22,1,.36,1)' }];
    const rings: Keyframe[] = [{ transform: at(first, 0.4), opacity: 0, offset: 0 }];
    points.forEach((p, i) => {
      const t = 460 + i * SHOW.stepMs;
      frames.push(
        { transform: tipAt(p), opacity: 1, offset: k(t), easing: 'ease-in' },
        { transform: tipAt(p, 0.86), opacity: 1, offset: k(t + 110), easing: 'ease-out' },
        { transform: tipAt(p), opacity: 1, offset: k(t + 250), easing: 'cubic-bezier(.45,0,.2,1)' },
      );
      rings.push(
        { transform: at(p, 0.4), opacity: 0, offset: k(t + 100) },
        { transform: at(p, 0.5), opacity: 0.9, offset: k(t + 112), easing: 'ease-out' },
        { transform: at(p, 1.5), opacity: 0, offset: k(t + 480) },
      );
    });
    frames.push({ transform: tipAt({ x: last.x + 10, y: last.y + 18 }), opacity: 0, offset: k(total - 320) }, { transform: tipAt({ x: last.x + 10, y: last.y + 18 }), opacity: 0, offset: 1 });
    rings.push({ transform: at(last, 1.5), opacity: 0, offset: 1 });
    run(hand!, frames, total, delay);
    run(ring!, rings, total, delay);
  };

  const carry = (from: P, to: P, delay: number): void => {
    const box = ghost!.firstElementChild as HTMLElement;
    const w = parseFloat(box.style.width), ht = parseFloat(box.style.height);
    // the card hangs a little above the fingertip, so its number is never under the hand
    const held = (p: P, scale: number, rot = 0): string => `translate(${(p.x - w / 2).toFixed(1)}px, ${(p.y - ht * 0.92).toFixed(1)}px) rotate(${rot}deg) scale(${scale})`;
    const lean = Math.max(-9, Math.min(9, (to.x - from.x) / 26));
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - 14 };
    const path = 'cubic-bezier(.5,0,.24,1)';
    run(hand!, [
      { transform: tipAt({ x: from.x + SHOW.from.x, y: from.y + SHOW.from.y }), opacity: 0, offset: 0, easing: 'cubic-bezier(.22,1,.36,1)' },
      { transform: tipAt(from), opacity: 1, offset: 0.2, easing: 'ease-in' },
      { transform: tipAt(from, 0.86), opacity: 1, offset: 0.27, easing: path },
      { transform: tipAt(to, 0.86), opacity: 1, offset: 0.64, easing: 'ease-out' },
      { transform: tipAt(to), opacity: 1, offset: 0.72 },
      { transform: tipAt({ x: to.x + 12, y: to.y + 20 }), opacity: 0, offset: 0.86 },
      { transform: tipAt({ x: to.x + 12, y: to.y + 20 }), opacity: 0, offset: 1 },
    ], SHOW.carryMs, delay);
    run(ghost!, [
      { transform: held(from, 0.8), opacity: 0, offset: 0 },
      { transform: held(from, 0.8), opacity: 0, offset: 0.24 },
      { transform: held(from, 1), opacity: 1, offset: 0.3, easing: path },
      { transform: held(mid, 1.06, lean), opacity: 1, offset: 0.46, easing: path },
      { transform: held(to, 1), opacity: 1, offset: 0.64, easing: 'ease-in' },
      { transform: held({ x: to.x, y: to.y + ht * 0.4 }, 0.72), opacity: 0.9, offset: 0.72 },
      { transform: held({ x: to.x, y: to.y + ht * 0.4 }, 0.72), opacity: 0, offset: 0.88 },
      { transform: held(to, 0.72), opacity: 0, offset: 1 },
    ], SHOW.carryMs, delay);
    run(ring!, [
      { transform: at(to, 0.4), opacity: 0, offset: 0 },
      { transform: at(to, 0.5), opacity: 0, offset: 0.645 },
      { transform: at(to, 0.6), opacity: 0.9, offset: 0.66, easing: 'ease-out' },
      { transform: at(to, 1.7), opacity: 0, offset: 0.86 },
      { transform: at(to, 1.7), opacity: 0, offset: 1 },
    ], SHOW.carryMs, delay);
  };

  /** What the hand was aimed at and where that was: a table still finding its place takes the hand along (a few looks, then done). */
  let aim: { at: { q: string; p: P }[]; g: Gesture; due: number } | null = null, looks = 0;
  const LOOKS = [420, 900, 1500, 2400];
  const follow = (i = 0): void => {
    clearTimeout(looks);
    if (i < LOOKS.length) looks = window.setTimeout(() => {
      if (!aim || !layer || layer.hidden) return;
      const strayed = aim.at.some(({ q, p }) => { const now = touch(q); return !!now && Math.hypot(now.x - p.x, now.y - p.y) > 6; });
      if (strayed) { halfLight(); perform(aim.g, Math.max(0, aim.due - performance.now()), i + 1); } else follow(i + 1);
    }, LOOKS[i]! - (LOOKS[i - 1] ?? 0));
  };

  const perform = (g: Gesture, wait: number, look = 0): void => {
    stop();
    const due = performance.now() + wait;
    // the light finds its target in this same frame; the hand reads where things are in the next one
    frame = requestAnimationFrame(() => {
      if (!layer || layer.hidden) return;
      const at = (g.t === 'press' ? g.at : [g.from]).flatMap((q) => { const p = touch(q); return p ? [{ q, p }] : []; }), points = at.map((a) => a.p);
      if (!points.length) return;
      aim = { at, g, due };
      fit(at[0]!.q);
      follow(look);
      if (!h.lively()) {
        hand!.style.transform = tipAt(points[0]!);
        layer.classList.add('is-still');
        return;
      }
      const to = g.t === 'carry' ? touch(g.to) : null;
      if (g.t === 'carry' && to) {
        ghost!.replaceChildren(cardPicture(g.card.suit, g.card.rank));
        carry(points[0]!, to, wait);
      } else press(points, wait);
    });
  };

  /** What shows faintly in the dark: where the lit thing goes, the two homes, and the display with the score. */
  let half: readonly string[] = [], homes = false, settled = 0;
  const halfLight = (): void => {
    const shapes: string[] = [];
    // (its own shape, as the full light has it: the whole button of the Throw pile, card and count together, was a grey box)
    const own = (el: Element | null, faint = true): void => {
      const o = el && outlineOf(el);
      if (o) shapes.push(`<path d="${outlinePath(o)}"${faint ? ' fill-opacity=".62"' : ''}/>`);
    };
    for (const q of half) {
      const el = document.querySelector<SVGGraphicsElement>(q.startsWith('#board') ? `${q} > path.hex` : q);
      const m = el?.getScreenCTM?.();
      if (m) shapes.push(`<path d="${el!.getAttribute('d')}" transform="matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].map((n) => n.toFixed(3)).join(' ')})" fill-opacity=".62"/>`);
      else { own(el); own(el?.querySelector('.pile-count') ?? null); }
    }
    if (homes) for (const q of ['#board .lm-tree', '#board .lm-volcano']) {
      const box = document.querySelector(q)?.getBoundingClientRect();
      if (box?.width) shapes.push(`<circle cx="${(box.left + box.width / 2).toFixed(1)}" cy="${(box.top + box.height / 2).toFixed(1)}" r="${(box.width * 0.72).toFixed(1)}" fill="url(#first-pool)"/>`);
    }
    own(document.getElementById('smart-led'), false);
    // the bulb whose answer this is (bulb/mount.ts)
    own(document.querySelector('#futa04-help-button[aria-pressed="true"]'), false);
    const g = lights!.querySelector('#first-half > g')!, html = shapes.join('');
    if (g.innerHTML !== html && g.getAttribute('data-was') !== html) { g.innerHTML = html; g.setAttribute('data-was', html); }
  };
  /** Set the light. The board may still be easing into place: measured in the next frame, and once more when it is still. */
  const dim = (to: Light): void => {
    if (document.documentElement.dataset.first !== to) document.documentElement.dataset.first = to;
    lights!.removeAttribute('hidden');
    if (to === 'mine' || to === 'hint') requestAnimationFrame(() => { if (!lights!.hasAttribute('hidden')) halfLight(); });
    clearTimeout(settled);
    settled = window.setTimeout(() => { say.settle(); if (!lights!.hasAttribute('hidden')) halfLight(); }, 420);
  };

  const say = mountSay({
    game: h.game, lively: h.lively,
    moved: () => { if (aim) follow(); },
    place: (height) => {
      const boxes = (q: string): DOMRect[] => [...document.querySelectorAll(q)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0), box = (q: string): DOMRect | undefined => boxes(q)[0];
      const led = box('#smart-led'), tiles = boxes('#board .hex-cell > path.hex');
      const row = document.getElementById('hand'), cards = [...document.querySelectorAll<HTMLElement>('#hand .card')];
      if (!led || !row || !tiles.length || !cards.length) return null;
      // the cards where they rest: the row's own place, whatever step it may be taking right now (an iPhone tells the step and the place
      // from two different moments, and the hand once came back up under the words)
      const at = row.offsetParent as HTMLElement | null, r = at?.getBoundingClientRect();
      if (!at || !r) return null;
      const k = r.width / (at.offsetWidth || r.width);
      const hand = handAt({ x: r.left + (at.clientLeft + row.offsetLeft) * k, y: r.top + (at.clientTop + row.offsetTop) * k - HAND_RESTS, k },
        cards.map((c) => ({ left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight, rot: parseFloat(c.style.getPropertyValue('--rot')) || 0 })));
      const low = Math.max(...boxes('#deck .pile-count, #discard .pile-count, #futa04-actions button, #smart-led, #smart-bloom-button').map((r) => r.bottom).filter((y) => y < hand.bottom));
      const edge = Math.max(...tiles.map((r) => r.right));
      const roof = Math.max(0, ...boxes('#hud-brand, #hud-rail, #duel-hud, #desk-window').filter((r) => r.right > led.left && r.top < led.top).map((r) => r.bottom));
      return sayPlace({ screen: { w: innerWidth, h: innerHeight }, edge, beside: led.left >= edge, cockpit: { top: led.top, pile: document.querySelector<HTMLElement>('#deck .pile-card')?.offsetHeight ?? led.height * 1.7, roof }, hand, row: low, height });
    },
  });

  return {
    /**
     * One step, shown. `light`: see Light. `beat`: what to touch, or null when nothing is shown. In levels 4-10 (`hint`)
     * only the light and the hand come, after a pause. `wake`: a quiet spell has passed, show it again now.
     */
    show(o: { beat: Beat | null; move: Action | null; state: State; level: number; light: Light; wake: number; say?: string; /** The bulb's answer: these show faintly instead of where the move goes. */ half?: readonly string[]; /** false: the light alone, no hand. */ hand?: boolean }): void {
      build();
      layer!.hidden = false;
      half = o.half ?? (o.beat ? goesTo(o.beat.lit, o.move) : []);
      homes = o.light !== 'hint';
      dim(o.light);
      const text = [o.say, o.beat?.say].filter(Boolean).join(' ');
      if (said!.textContent !== text) said!.textContent = text;
      const next = o.beat ? `${o.beat.id}|${JSON.stringify(o.beat.lit)}` : '';
      const woken = o.wake > wake;
      wake = o.wake;
      if (next === key && !woken) return;
      key = next;
      const g = next && o.hand !== false ? gestureFor(o.beat!.lit, o.move, o.state) : null;
      if (!g) { again = null; stop(); return; }
      const wait = o.wake > 0 ? 0 : handWait(o.level, o.beat!);
      again = () => perform(g, 0);
      perform(g, wait);
    },
    /** Not that one: the thing that was touched shakes its head, and the hand shows the right one again. */
    no(target: Element | null): void {
      h.knock();
      const el = target?.closest<HTMLElement>('#hand .card, #deck, #discard, #board .hex-cell, button') ?? null;
      if (el && h.lively() && typeof el.animate === 'function') {
        const d = el.matches('.hex-cell') ? 2.2 : 5;
        el.animate([0, -d, d, -d * 0.6, d * 0.3, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 300, easing: 'ease-out', composite: 'add' });
      }
      again?.();
    },
    /** The line of words for this step, or null (words.ts). */
    words(w: Words | null): void { say.sync(w); },
    hush(): void { say.clear(); },
    /** The line leaves now (the bulb's answer was touched away). */
    drop(): void { say.drop(); },
    clear(): void {
      if (!layer || layer.hidden) return;
      key = '';
      wake = 0;
      again = null;
      stop();
      delete document.documentElement.dataset.first;
      layer.hidden = true;
      clearTimeout(settled);
      lights!.setAttribute('hidden', '');
      said!.textContent = '';
    },
  };
}
