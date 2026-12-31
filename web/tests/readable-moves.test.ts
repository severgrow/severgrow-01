// READABLE MOVES: three small cues on /test only (owner, 2026-12-04: "Do 1,2, and 3 on test, easily
// reversible for current build in /test"). They come from the Content Studio's "what makes a move
// easy to read", which until now existed only in clips:
//   1. a tile the opponent is about to wipe out is ringed in red just before it goes (the rest of
//      the board already steps back during the opponent's move; that part was in the game);
//   2. when a tile is grown from the end screen, the won board gathers into a tile and lands on it;
//   3. as a match opens, one ring on each home says who is who.
// Everything lives in web/src/readable/ behind ONE switch. This file holds the switch, the pure
// rules, and the handful of wiring lines in files that existed before.
import { blastBeat } from '../src/logic/blast-beat.js';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Step } from '../src/logic/anim.js';
import { readableMoves } from '../src/switches.js';
import { doomedKeys } from '../src/readable/doomed.js';
import { FLIGHT, flightPlan, hexClip } from '../src/readable/flight.js';
import { READABLE_CSS, ensureReadableCss } from '../src/readable/css.js';
import { CUES, mountReadableMoves } from '../src/readable/board-cues.js';
import { MOTION } from '../src/logic/motion.js';
import { descendantsOf, makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource } from './helpers/main-source.js';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const ME = 0, THEM = 1;
const grow = (player: 0 | 1, key: string): Step => ({ k: 'grow', style: 'sprout', player, tiles: [{ key, strength: 3, replaced: false }] });
const sever = (by: 0 | 1, keys: string[]): Step => ({ k: 'sever', player: by === ME ? THEM : ME, by, keys, origin: keys[0]! });
const turn = (player: 0 | 1): Step => ({ k: 'turn', player, final: false });

/** A ring as the page holds it: what it was asked to play, and the browser's hold on it. */
type Ring = FakeEl & { played: { frames: Keyframe[]; opts: KeyframeAnimationOptions; paused: boolean; end: () => void; cut: () => void }[] };
/**
 * A match's board as the cues see it: the effects layer, the two homes, and a page at `path` whose
 * new elements can be animated (the test ends or cuts each animation by hand).
 */
const cuePage = (o: { path?: string; search?: string; motion?: number; teaching?: boolean; timeScale?: number } = {}) => {
  const head = makeEl('head');
  const fx = makeEl('g');
  const state = { motion: o.motion ?? 1, teaching: o.teaching ?? false };
  const create = (_ns: string, tag: string): FakeEl => {
    const node = makeEl(tag) as Ring;
    node.played = [];
    Object.defineProperty(node, 'isConnected', { get: () => node.parentElement !== null });
    (node as unknown as { animate: unknown }).animate = (frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      let end = () => undefined as void, cut = () => undefined as void;
      const finished = new Promise<void>((resolve, reject) => { end = resolve; cut = () => reject(new Error('cancelled')); });
      const run = { frames, opts, paused: false, end, cut };
      node.played.push(run);
      return { finished, pause: () => { run.paused = true; }, effect: {} };
    };
    return node;
  };
  vi.stubGlobal('location', { pathname: o.path ?? '/test/', search: o.search ?? '' });
  vi.stubGlobal('document', {
    head,
    createElement: makeEl,
    createElementNS: create,
    getElementById: (id: string) => descendantsOf(head).find((el) => el.id === id) ?? null,
  });
  const cues = mountReadableMoves({
    board: { fx, rootKey: (seat: number) => (seat === ME ? '0,3' : '0,-3') } as never,
    motion: () => state.motion,
    timeScale: () => o.timeScale ?? 1,
    teaching: () => state.teaching,
    me: ME, opponent: THEM,
  });
  const rings = (cls: string) => fx.children.filter((node) => node.classList.contains(cls)) as Ring[];
  /** Let promise callbacks (an animation ending) run. */
  const tick = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  return { cues, fx, head, state, rings, tick };
};
afterEach(() => { vi.unstubAllGlobals(); });

describe('the one switch', () => {
  it('is on only on the /test route: a promote can never bring the cues to futasaku.com', () => {
    expect(readableMoves('/test/', '')).toBe(true);
    expect(readableMoves('/test', '')).toBe(true);
    expect(readableMoves('/', '')).toBe(false);
    expect(readableMoves('/3/', '')).toBe(false);
    expect(readableMoves('/testing/', '')).toBe(false);
  });

  it('?plain shows /test exactly as it was, for comparing on a phone; nothing can switch it ON elsewhere', () => {
    expect(readableMoves('/test/', '?plain')).toBe(false);
    expect(readableMoves('/test/', '?seed=4&plain=1')).toBe(false);
    expect(readableMoves('/test/', '?explain')).toBe(true);
    expect(readableMoves('/', '?readable')).toBe(false);
    expect(readableMoves('/', '?readable=1&plain=0')).toBe(false);
  });

  it('every cue asks that one function, so removing the folder and its wiring removes all three', () => {
    // the board cues: no handle at all off /test or with ?plain, and nothing added to the page
    for (const [path, search] of [['/', ''], ['/3/', ''], ['/test/', '?plain'], ['/', '?readable=1']] as const) {
      const off = cuePage({ path, search });
      expect(off.cues, `${path}${search}`).toBeNull();
      expect(off.head.children).toEqual([]);
    }
    const on = cuePage({ path: '/test/' });
    expect(on.cues).not.toBeNull();
    // the flight needs a real finish card and picture: its one question stays read in the source
    expect(read('../src/readable/tile-flight.ts')).toContain('readableMoves()');
  });
});

describe('1. which tiles get the red warning', () => {
  it('the opponent\'s Bomb: its target, during the Bomb\'s own step', () => {
    const bomb: Step = { k: 'fruit', player: THEM, card: { rank: 0, suit: 0 } as never, target: '1,0', strength: 4 };
    expect(doomedKeys(bomb, [], THEM)).toEqual(['1,0']);
  });

  it('the opponent\'s Blast: every tile it destroys', () => {
    const blast: Step = { k: 'megaBomb', player: THEM, target: '0,0', destroyed: ['0,0', '1,0', '0,1'] };
    expect(doomedKeys(blast, [], THEM)).toEqual(['0,0', '1,0', '0,1']);
  });

  it('a cut is warned during the step that CAUSES it: the cut itself is too quick to carry a warning', () => {
    expect(doomedKeys(grow(THEM, '2,0'), [sever(THEM, ['3,0', '4,0']), turn(ME)], THEM)).toEqual(['3,0', '4,0']);
    // Two cuts from one move are both warned; the look-ahead stops at the first step that is not a removal.
    expect(doomedKeys(grow(THEM, '2,0'), [sever(THEM, ['3,0']), sever(THEM, ['5,5']), turn(ME), sever(THEM, ['9,9'])], THEM))
      .toEqual(['3,0', '5,5']);
  });

  it('a Bomb followed by the cut it opens warns both, once each', () => {
    const bomb: Step = { k: 'fruit', player: THEM, card: { rank: 0, suit: 0 } as never, target: '1,0', strength: 4 };
    expect(doomedKeys(bomb, [{ k: 'remove', reason: 'fruit', keys: ['1,0'] }, sever(THEM, ['2,0', '1,0'])], THEM)).toEqual(['1,0', '2,0']);
  });

  it('nothing for a move that removes nothing, and nothing for my own moves', () => {
    expect(doomedKeys(grow(THEM, '2,0'), [turn(ME)], THEM)).toEqual([]);
    expect(doomedKeys(grow(ME, '2,0'), [sever(ME, ['3,0'])], THEM)).toEqual([]);
    const mine: Step = { k: 'megaBomb', player: ME, target: '0,0', destroyed: ['0,0'] };
    expect(doomedKeys(mine, [], THEM)).toEqual([]);
  });

  it('the cut\'s own step adds nothing new (its tiles were warned a step earlier)', async () => {
    expect(doomedKeys(sever(THEM, ['3,0']), [turn(ME)], THEM)).toEqual(['3,0']); // the caller's "already warned" set drops it
    // On the board: the opponent's tile lands and its cut is ringed, once. The cut's own step draws
    // no second ring; the ring it has stays a beat on the falling tiles, fades and is taken away.
    const page = cuePage();
    const cut = sever(THEM, ['3,0', '4,0']);
    page.cues!.step(grow(THEM, '2,0'), [cut, turn(ME)], 1);
    const doomed = page.rings('rm-doom');
    expect(doomed.map((r) => r.getAttribute('data-key'))).toEqual(['3,0', '4,0']);
    for (const ring of doomed) {
      // the ground giving way (ui/doom-cue.ts), never an outline (owner, 2026-12-31)
      expect(ring.tag).toBe('g');
      expect(ring.getAttribute('aria-hidden')).toBe('true');
      expect(ring.played).toHaveLength(1);
      // the warning waits for the new tile to start landing, draws in, then holds, capped
      expect(ring.played[0]!.opts).toMatchObject({ delay: MOTION.move * 0.5, duration: CUES.warnCap, fill: 'both' });
      expect(ring.played[0]!.frames.at(-1)).toMatchObject({ opacity: 1 });
    }
    page.cues!.step(cut, [turn(ME)], 1);
    expect(page.rings('rm-doom')).toHaveLength(2);
    for (const ring of doomed) {
      expect(ring.played).toHaveLength(2);
      expect(ring.played[0]!.paused).toBe(true);
      expect(ring.played[1]!.frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(ring.played[1]!.opts).toMatchObject({ delay: MOTION.quick, duration: MOTION.move });
      ring.played[1]!.end();
    }
    await page.tick();
    expect(page.fx.children).toEqual([]);
  });

  it('two cuts from one move: the second keeps its one ring while the first falls', () => {
    const page = cuePage();
    const first = sever(THEM, ['3,0']), second = sever(THEM, ['5,5']);
    page.cues!.step(grow(THEM, '2,0'), [first, second, turn(ME)], 1);
    const [a, b] = page.rings('rm-doom');
    expect([a!.getAttribute('data-key'), b!.getAttribute('data-key')]).toEqual(['3,0', '5,5']);
    page.cues!.step(first, [second, turn(ME)], 1);
    // the first is let go as it falls; the second, already warned, is neither redrawn nor let go
    expect(page.rings('rm-doom')).toEqual([a, b]);
    expect(a!.played).toHaveLength(2);
    expect(b!.played).toHaveLength(1);
    expect(b!.played[0]!.paused).toBe(false);
  });

  it('a Blast\'s rings have their own short life; a warning whose move never comes still ends', async () => {
    const page = cuePage();
    const blast: Step = { k: 'megaBomb', player: THEM, target: '0,0', destroyed: ['0,0', '1,0'] };
    page.cues!.step(blast, [], 1);
    const fall = page.rings('rm-doom');
    expect(fall.map((r) => r.getAttribute('data-key'))).toEqual(['0,0', '1,0']);
    for (const ring of fall) expect(ring.played[0]!.opts).toMatchObject({ delay: 0, duration: blastBeat(1).fallAt(0) + MOTION.move });
    // my own Blast warns nobody
    const mine = cuePage();
    mine.cues!.step({ k: 'megaBomb', player: ME, target: '0,0', destroyed: ['0,0'] }, [], 1);
    expect(mine.fx.children).toEqual([]);
    // the cap: the warning's own animation ends, and the ring lets go by itself
    const late = cuePage();
    late.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    const [ring] = late.rings('rm-doom');
    ring!.played[0]!.end();
    await late.tick();
    expect(ring!.played).toHaveLength(2);
    expect(ring!.played[1]!.opts).toMatchObject({ delay: 0, duration: MOTION.quick });
    ring!.played[1]!.end();
    await late.tick();
    expect(late.fx.children).toEqual([]);
    // a move that turns out to remove nothing lets its warning go at the next step
    const spared = cuePage();
    spared.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    spared.cues!.step(turn(ME), [], 1);
    expect(spared.rings('rm-doom')[0]!.played).toHaveLength(2);
  });
});

describe('2. the board becomes a tile and lands', () => {
  const from = { x: 200, y: 120, size: 160 };
  const to = { x: 260, y: 520, tile: 48 };

  it('starts on the board picture and ends exactly on the grown tile, at the tile\'s own size', () => {
    const plan = flightPlan(from, to);
    expect(plan.start).toEqual({ x: 200, y: 120, scale: 1 });
    expect(plan.land.x).toBe(260);
    expect(plan.land.y).toBe(520);
    expect(plan.land.scale).toBeCloseTo(48 / 160, 5);
  });

  it('flies on a shallow arc, never a straight slide, and never leaves by more than the arc\'s own lift', () => {
    const plan = flightPlan(from, to);
    const straightY = (from.y + to.y) / 2;
    expect(plan.mid.y).toBeLessThan(straightY);
    expect(straightY - plan.mid.y).toBeLessThanOrEqual(FLIGHT.maxLift);
    expect(plan.mid.x).toBeCloseTo((from.x + to.x) / 2, 5);
    // A tile already next to the picture hardly lifts at all.
    const near = flightPlan(from, { x: 204, y: 130, tile: 48 });
    expect((from.y + 130) / 2 - near.mid.y).toBeLessThan(6);
  });

  it('is short: an effect in a game, not a film (the clip takes 5.6 s; this takes under 1.7)', () => {
    expect(FLIGHT.gather + FLIGHT.fly + FLIGHT.land).toBeLessThanOrEqual(1700);
    expect(FLIGHT.gather).toBeGreaterThanOrEqual(400);
  });

  it('never makes a tile bigger than the picture or absurdly small', () => {
    expect(flightPlan(from, { x: 0, y: 0, tile: 900 }).land.scale).toBeLessThanOrEqual(1);
    expect(flightPlan(from, { x: 0, y: 0, tile: 1 }).land.scale).toBeGreaterThanOrEqual(FLIGHT.minScale);
  });

  it('the picture is cut to a flat-topped hexagon, six points, as a tile lies on The Planet', () => {
    const tight = hexClip(50);
    expect(tight.startsWith('polygon(')).toBe(true);
    expect(tight.split(',')).toHaveLength(6);
    expect(tight).toContain('100.00% 50.00%');
    expect(tight).toContain('0.00% 50.00%');
    // Loose and tight have the same six points, so the browser can tween one into the other.
    expect(hexClip(64).split(',')).toHaveLength(6);
  });

  it('the grow on the end screen asks for the flight, and the rings wait for the landing', () => {
    const pane = read('../src/online/endgame-planet.ts');
    expect(pane).toContain("from '../readable/tile-flight.js'");
    expect(pane).toMatch(/const flight = flyBoardToTile\(/);
    // Without a flight (live, Reduce motion, no picture) the rings fire at once, exactly as before.
    expect(pane).toMatch(/if \(flight\) void flight\.then\(\(\) => \{ if \(!disposed\) planet\?\.grown\(cellId\); \}\);\s*else planet\?\.grown\(cellId\);/);
  });

  it('draws over the finish card from INSIDE it, so The Planet behind keeps drawing (ui/render-gate.ts)', () => {
    const flight = read('../src/readable/tile-flight.ts');
    expect(flight).toContain("closest<HTMLElement>('#gameover')");
    expect(flight).toMatch(/card\.append\(root\)/);
    expect(flight).toContain('interfaceMotionAllowed()');
  });
});

describe('3. who is who', () => {
  it('one call as an offline match opens and one after an online match\'s opening ceremony', () => {
    const main = mainSource();
    expect(main.match(/readable\?\.matchOpened\(\)/g) ?? []).toHaveLength(2);
    expect(main.match(/readable\?\.step\(/g) ?? []).toHaveLength(1);
    expect(main.match(/mountReadableMoves\(/g) ?? []).toHaveLength(1);
  });

  it('one ring on each home, mine and theirs, two finite pulses, then gone', async () => {
    const page = cuePage({ timeScale: 1 });
    page.cues!.matchOpened();
    const homes = page.rings('rm-home');
    expect(homes.map((r) => r.className)).toEqual(['rm-ring rm-home rm-me', 'rm-ring rm-home rm-them']);
    expect(homes.map((r) => r.tag)).toEqual(['circle', 'circle']);
    expect(homes[0]!.getAttribute('cy')).not.toBe(homes[1]!.getAttribute('cy'));
    for (const ring of homes) {
      expect(ring.getAttribute('aria-hidden')).toBe('true');
      expect(ring.played).toHaveLength(1);
      expect(ring.played[0]!.opts).toMatchObject({ duration: CUES.homePulse, iterations: CUES.homePulses });
      expect(ring.played[0]!.frames.at(-1)).toMatchObject({ opacity: 0, transform: `scale(${CUES.homeReach})` });
    }
    expect(Number.isFinite(CUES.homePulses)).toBe(true);
    // a second opening (a rematch) replaces the rings instead of stacking them
    page.cues!.matchOpened();
    expect(page.rings('rm-home')).toHaveLength(2);
    expect(page.rings('rm-home')[0]).not.toBe(homes[0]);
    // they leave when their animation ends
    for (const ring of page.rings('rm-home')) ring.played[0]!.end();
    await page.tick();
    expect(page.fx.children).toEqual([]);
  });

  it('never during a lesson or the tutorial: teaching has its own one highlight look', () => {
    const lesson = cuePage({ teaching: true });
    lesson.cues!.matchOpened();
    lesson.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    expect(lesson.fx.children).toEqual([]);
    // the same calls once the teaching is over do draw
    lesson.state.teaching = false;
    lesson.cues!.matchOpened();
    lesson.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    expect(lesson.rings('rm-home')).toHaveLength(2);
    expect(lesson.rings('rm-doom')).toHaveLength(1);
    expect(mainSource()).toMatch(/teaching: \(\) => !!coach\.tutorial \|\| lessonActive\(\)/);
  });
});

describe('the rules every effect in the game keeps (docs/VISUAL-CONVENTIONS.md, PERFORMANCE-RELIABILITY)', () => {
  const files = ['doomed.ts', 'flight.ts', 'board-cues.ts', 'tile-flight.ts', 'css.ts'].map((f) => read(`../src/readable/${f}`));
  const all = files.join('\n');

  it('nothing loops, nothing ticks, nothing asks for frames of its own', () => {
    expect(all).not.toMatch(/setInterval|requestAnimationFrame|iterations:\s*Infinity|infinite/);
  });

  it('no blur and no filter on anything that moves: painted shapes only', () => {
    const css = read('../src/readable/css.ts');
    expect(css).not.toMatch(/filter\s*:|backdrop-filter|drop-shadow|blur\(/);
  });

  it('nothing plays under Reduce motion or with Speed off', () => {
    const still = cuePage({ motion: 0 });
    still.cues!.matchOpened();
    still.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    expect(still.fx.children).toEqual([]);
    // switched off in the middle of a move: the warning already on the board lets go, and no new one comes
    const page = cuePage();
    page.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    const [ring] = page.rings('rm-doom');
    expect(ring!.played).toHaveLength(1);
    page.state.motion = 0;
    page.cues!.step(grow(THEM, '5,0'), [sever(THEM, ['6,0'])], 1);
    expect(page.rings('rm-doom')).toEqual([ring]);
    expect(ring!.played).toHaveLength(2);
    expect(ring!.played[1]!.frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
  });

  it('board cues live in the board\'s own effects layer, which a skipped turn empties', () => {
    const page = cuePage();
    page.cues!.matchOpened();
    page.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    // every ring is a direct child of the effects layer and nothing else was added to the page
    expect(page.fx.children.map((node) => node.className)).toEqual(['rm-ring rm-home rm-me', 'rm-ring rm-home rm-them', 'doom rm-doom']);
    expect(page.head.children.map((node) => node.id)).toEqual(['readable-style']);
    // a skipped turn empties the layer: the next step meets no ring and simply warns again
    for (const node of [...page.fx.children]) node.remove();
    page.cues!.step(grow(THEM, '2,0'), [sever(THEM, ['3,0'])], 1);
    expect(page.fx.children.map((node) => node.className)).toEqual(['doom rm-doom']);
    expect(read('../src/readable/board-cues.ts')).not.toMatch(/setTimeout/);
  });

  it('its styles are its own, under its own ids, injected once', () => {
    const rules = READABLE_CSS.replace(/\/\*.*?\*\//gs, '').split('}').map((r) => r.trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(4);
    for (const rule of rules) expect(rule, rule).toMatch(/^(#board \.rm-|#tile-flight)/);
    // One injector, shared by the board cues and the flight, that never adds a second sheet.
    const page = cuePage();
    expect(page.head.children.map((node) => [node.tag, node.id, node.textContent])).toEqual([['style', 'readable-style', READABLE_CSS]]);
    ensureReadableCss();
    ensureReadableCss();
    expect(page.head.children).toHaveLength(1);
    expect(read('../src/readable/tile-flight.ts')).toContain('ensureReadableCss()');
  });

  it('the Content Studio is not imported: the game never ships studio code (studio-route.test.ts)', () => {
    expect(all).not.toMatch(/from '[^']*\/studio\//);
  });
});
