// OWNER, 2026-11-20: "also add a small addition of the whole pile feeling small impact of the card
// landing on it".
//
// There was already a pile thud (PILE_THUD, played by thudPile at the catch), but it only scaled the
// pile BUTTON — which also carries the step's glow, the count and the Throw swell's transform
// transition — so it read as a small flicker of the whole control rather than the stack taking a
// hit. Now the pile's own body takes the landing: a press + settle (transform only) plus a short
// contact shade at the top of the stack (opacity only, removed when it ends). Nothing here runs
// under Reduce motion, and nothing lengthens the turn: the press is a fire-and-forget one-shot that
// overlaps the catch that already happens.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { motionAllowed } from '../src/logic/motion.js';
import { thudPile } from '../src/ui/feel.js';
import { PILE_THUD, PILE_THUD_MS } from '../src/ui/throw-boomerang.js';
import { makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource } from './helpers/main-source.js';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../src/style.css');
const main = mainSource();

// A pile as the board builds one: the BUTTON (glow, count, swell transition) with its body, the
// stack, as a direct child. Every element records the animations it was asked to play.
type Played = { frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
type Animated = FakeEl & { played: Played[] };
const animated = (tag: string, className = ''): Animated => {
  const el = makeEl(tag) as Animated;
  el.className = className;
  el.played = [];
  (el as unknown as { animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => { finished: Promise<void> } }).animate = (frames, options) => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    el.played.push({ frames, options, finish });
    return { finished };
  };
  return el;
};
const pile = (withBody = true) => {
  const button = animated('button', 'pile');
  const count = animated('span', 'pile-count');
  const body = animated('span', 'pile-card');
  button.append(count);
  if (withBody) button.append(body);
  const created: Animated[] = [];
  vi.stubGlobal('document', { createElement: (tag: string) => { const el = animated(tag); created.push(el); return el; } });
  return { button, count, body, created };
};
const thud = (el: FakeEl | null, f: number, motionOn: boolean) => thudPile(el as unknown as Element | null, f, motionOn, 'ease-out');

afterEach(() => { vi.unstubAllGlobals(); });

const scaleOf = (t: Keyframe['transform']) => Number(/scale\(([\d.]+)\)/.exec(String(t))?.[1] ?? 1);
const pressOf = (t: Keyframe['transform']) => Number(/translateY\((-?[\d.]+)px\)/.exec(String(t))?.[1] ?? 0);

describe('the pile takes the card landing (small, local, one shot)', () => {
  it('presses down and settles back: 2-5% smaller, a couple of px, then exactly still', () => {
    expect(PILE_THUD.length).toBeGreaterThanOrEqual(4);
    const deepest = Math.min(...PILE_THUD.map((k) => scaleOf(k.transform)));
    expect(1 - deepest).toBeGreaterThan(0.02);
    expect(1 - deepest).toBeLessThan(0.05);
    const press = Math.max(...PILE_THUD.map((k) => pressOf(k.transform)));
    expect(press).toBeGreaterThan(1.5);
    expect(press).toBeLessThan(4);
    // it ends exactly where it started (a settle, not a drift)
    expect(scaleOf(PILE_THUD.at(-1)!.transform)).toBe(1);
    expect(pressOf(PILE_THUD.at(-1)!.transform)).toBe(0);
    // short enough to overlap the catch, never a second beat of its own
    expect(PILE_THUD_MS).toBeLessThanOrEqual(220);
  });

  it('is transform only: no filter, no box-shadow, no layout property moves', () => {
    for (const k of PILE_THUD) {
      expect(Object.keys(k).filter((x) => !['transform', 'offset'].includes(x))).toEqual([]);
      expect(String(k.transform)).not.toMatch(/rotate|filter|box-shadow|width|height|top|left/);
    }
  });

  it('plays on the pile body, so the glow, the count and the swell transition do not move', async () => {
    const { button, count, body, created } = pile();
    thud(button, 1, true);
    // the press is the pinned thud, on the stack; the button and its count are never animated
    expect(body.played.map((p) => [p.frames, p.options])).toEqual([[PILE_THUD, { duration: PILE_THUD_MS, easing: 'ease-out' }]]);
    expect(button.played).toEqual([]);
    expect(count.played).toEqual([]);
    // the shade is one child of the pile body and animates opacity only: up from nothing, back to nothing
    expect(created).toHaveLength(1);
    const shade = created[0]!;
    expect(shade.className).toBe('pile-impact');
    expect(body.children).toEqual([shade]);
    expect(button.children).toEqual([count, body]);
    expect(shade.played).toHaveLength(1);
    const { frames, options, finish } = shade.played[0]!;
    expect(frames.map((k) => Object.keys(k).filter((key) => key !== 'offset'))).toEqual([['opacity'], ['opacity'], ['opacity']]);
    expect(frames[0]!.opacity).toBe(0);
    expect(frames.at(-1)!.opacity).toBe(0);
    expect(Number(frames[1]!.opacity)).toBeGreaterThan(0);
    expect(Number(frames[1]!.opacity)).toBeLessThan(1);
    // a little longer than the press, and still inside the catch
    expect(Number(options.duration)).toBeGreaterThan(PILE_THUD_MS);
    expect(Number(options.duration)).toBeLessThan(PILE_THUD_MS * 1.5);
    // it is removed when it ends: a landing leaves no element behind
    finish();
    await Promise.resolve();
    expect(body.children).toEqual([]);
  });

  it('follows the game speed, and a pile without a stack takes the press alone', () => {
    const fast = pile();
    thud(fast.button, 0.5, true);
    expect(fast.body.played[0]!.options.duration).toBe(PILE_THUD_MS * 0.5);
    // no stack to carry the shade: the press on the control is the whole beat, and no DOM is built
    const bare = pile(false);
    thud(bare.button, 1, true);
    expect(bare.button.played.map((p) => p.frames)).toEqual([PILE_THUD]);
    expect(bare.created).toEqual([]);
    expect(bare.button.children).toEqual([bare.count]);
  });

  it('Reduce motion / Speed Off skips all of it, with no DOM and no animation', () => {
    expect(motionAllowed(true, 1)).toBe(false);
    expect(motionAllowed(false, 0)).toBe(false);
    const { button, count, body, created } = pile();
    thud(button, 1, false);
    expect(body.played).toEqual([]);
    expect(button.played).toEqual([]);
    expect(created).toEqual([]);
    expect(body.children).toEqual([]);
    expect(button.children).toEqual([count, body]);
    // a pile that is not on screen is not an error either
    expect(() => thud(null, 1, true)).not.toThrow();
    // every caller feeds it the one motion gate
    expect(main).toContain('thudPile(pileEl, f, motionOn(),');
    // (`quickShow` is main.ts's live state; code moved to web/src/app/ reads it as `app.quickShow`)
    expect(main).toMatch(/thudPile\(\$\('discard'\), f, motionOn\(\) && !(?:app\.)?quickShow,/);
  });

  it('the contact shade is a short opacity layer at the top of the stack, nothing else', () => {
    const rule = /\.pile-impact \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('position: absolute');
    expect(rule).toContain('inset: 0');
    expect(rule).toContain('pointer-events: none');
    expect(rule).toContain('opacity: 0');
    expect(rule).toContain('linear-gradient(180deg');
    expect(rule).not.toMatch(/filter|box-shadow|animation/);
  });

  it('is still the beat both catches call: mine and the opponent\'s', () => {
    expect(main).toContain('thudPile(pileEl, f, motionOn()');
    expect(main).toMatch(/const ms = oppThrow\([\s\S]{0,400}thudPile\(\$\('discard'\)/);
  });
});
