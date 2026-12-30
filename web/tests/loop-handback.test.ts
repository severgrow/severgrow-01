// HAND ENDLESS LOOPS BACK TO THE GRAPHICS LAYER (performance pass, 2026-12-13).
// A card's pulse that begins while the card is still sliding into the fan cannot start on the
// browser's graphics layer (two moving parts of one transform), and it then stays on the page for
// its whole life: after every deal the page redrew ~60 times a second for about four seconds
// (320-440 ms of style work per second at 4x CPU slowdown). When the slide ends, each endless loop
// on those cards is set to the time it already has, which makes the browser start it again in
// place, this time on the graphics layer. Nothing moves or restarts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { anim } from '../src/ui/effects.js';
import { handBackLoops, handBackLoopsAfter, handBackLoopsThatBegin, letGoWhenDone } from '../src/ui/loop-handback.js';

class Loop {
  writes: number[] = [];
  pending = false;
  finished?: Promise<unknown>;
  constructor(public playState: string, private iterations: number, private at: number | null) {}
  effect: { getTiming(): { iterations: number } } | null = { getTiming: () => ({ iterations: this.iterations }) };
  get currentTime() { return this.at; }
  set currentTime(value: number | null) { this.writes.push(value as number); this.at = value; }
}
const rootOf = (loops: Loop[]) => {
  const asked: unknown[] = [];
  return { asked, getAnimations: (options?: unknown) => { asked.push(options); return loops; } };
};

describe('handing loops back', () => {
  it('each endless running loop is set to the time it already has', () => {
    const breathe = new Loop('running', Infinity, 812.5);
    const root = rootOf([breathe]);
    expect(handBackLoops(root)).toBe(1);
    expect(breathe.writes).toEqual([812.5]);
    expect(root.asked).toEqual([{ subtree: true }]);
  });
  it('a one-shot, a paused or resting loop, one not started yet and one without an effect are left alone', () => {
    const oneShot = new Loop('running', 1, 100);
    const paused = new Loop('paused', Infinity, 100);
    const rested = new Loop('finished', Infinity, 100);
    const unstarted = new Loop('running', Infinity, null);
    const starting = new Loop('running', Infinity, 100); starting.pending = true;
    const gone = new Loop('running', Infinity, 100); gone.effect = null;
    expect(handBackLoops(rootOf([oneShot, paused, rested, unstarted, starting, gone]))).toBe(0);
    for (const loop of [oneShot, paused, rested, unstarted, starting, gone]) expect(loop.writes).toEqual([]);
  });
  it('reads every loop before it writes any (a write between two reads makes the browser restyle again)', () => {
    // Reading a CSS animation's time makes the browser bring styles up to date first; a write just
    // before it makes that a full restyle. Seven loops read and written one by one is seven of them.
    const order: string[] = [];
    const watched = (name: string) => {
      const loop = new Loop('running', Infinity, 10);
      return new Proxy(loop, {
        get: (target, key) => { if (key === 'playState' || key === 'currentTime') order.push(`read ${name}`); return Reflect.get(target, key); },
        set: (target, key, value) => { if (key === 'currentTime') order.push(`write ${name}`); return Reflect.set(target, key, value); },
      });
    };
    expect(handBackLoops(rootOf([watched('a'), watched('b'), watched('c')]))).toBe(3);
    const firstWrite = order.findIndex((step) => step.startsWith('write'));
    expect(firstWrite).toBeGreaterThan(0);
    expect(order.slice(firstWrite).every((step) => step.startsWith('write'))).toBe(true);
    expect(order.filter((step) => step.startsWith('write'))).toEqual(['write a', 'write b', 'write c']);
  });
  it('a browser that cannot list animations is left alone', () => {
    expect(handBackLoops({} as never)).toBe(0);
  });
});

describe('after the slide', () => {
  const settle = () => { let done!: () => void; let fail!: (e: unknown) => void; const finished = new Promise<void>((yes, no) => { done = yes; fail = no; }); finished.catch(() => undefined); return { finished, done, fail }; };
  const turn = () => new Promise((r) => setTimeout(r, 0));
  /** The browser's next frame, by hand. */
  const frames = () => { const queue: (() => void)[] = []; return { next: (f: () => void) => { queue.push(f); }, draw: () => { for (const f of queue.splice(0)) f(); }, waiting: () => queue.length }; };
  it('waits for every sliding card and then for the next frame, and hands the loops back once', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const root = rootOf([breathe]);
    const frame = frames();
    const a = settle(), b = settle();
    handBackLoopsAfter([a, null, b] as never, root as never, frame.next);
    a.done(); await turn();
    expect(frame.waiting()).toBe(0);
    b.done(); await turn();
    // In the frame a slide ends the browser still counts it as moving: a hand-back there is wasted
    // (measured 2026-12-13: the pulse stayed on the page until it was replaced four seconds later).
    expect(breathe.writes).toEqual([]);
    expect(frame.waiting()).toBe(1);
    frame.draw();
    expect(breathe.writes).toEqual([40]);
  });
  it('a slide that is cut short counts as ended', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const root = rootOf([breathe]);
    const frame = frames();
    const a = settle();
    handBackLoopsAfter([a] as never, root as never, frame.next);
    a.fail(new Error('AbortError')); await turn();
    frame.draw();
    expect(breathe.writes).toEqual([40]);
  });
  it('a newer slide on the same hand takes over: one hand-back, after the last one', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const root = rootOf([breathe]);
    const frame = frames();
    const first = settle(), second = settle();
    handBackLoopsAfter([first] as never, root as never, frame.next);
    handBackLoopsAfter([second] as never, root as never, frame.next);
    first.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([]);
    second.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([40]);
  });
  it('a slide that begins while the frame is awaited takes over too', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const root = rootOf([breathe]);
    const frame = frames();
    const first = settle(), second = settle();
    handBackLoopsAfter([first] as never, root as never, frame.next);
    first.done(); await turn();
    handBackLoopsAfter([second] as never, root as never, frame.next);
    frame.draw();
    expect(breathe.writes).toEqual([]);
    second.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([40]);
  });
  it('another one-shot still moving on a card (a flight from another module) is waited for too', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const flight = new Loop('running', 1, 10);
    const landing = settle();
    flight.finished = landing.finished;
    const loops = [breathe, flight];
    const root = rootOf(loops);
    const frame = frames();
    const slide = settle();
    handBackLoopsAfter([slide] as never, root as never, frame.next);
    slide.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([]);
    flight.playState = 'finished'; landing.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([40]);
  });
  it('it does not wait for ever on one-shots that keep coming', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const busy = new Loop('running', 1, 10);
    busy.finished = Promise.resolve();
    const root = rootOf([breathe, busy]);
    const frame = frames();
    const slide = settle();
    handBackLoopsAfter([slide] as never, root as never, frame.next);
    slide.done();
    for (let i = 0; i < 8; i++) { await turn(); frame.draw(); }
    expect(breathe.writes).toEqual([40]);
    expect(frame.waiting()).toBe(0);
  });
  it('asks the browser for the animations once per frame it looks (the question itself is not free)', async () => {
    const breathe = new Loop('running', Infinity, 40);
    const root = rootOf([breathe]);
    const frame = frames();
    const slide = settle();
    handBackLoopsAfter([slide] as never, root as never, frame.next);
    slide.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([40]);
    expect(root.asked.length).toBe(1);
  });
  it('no slide, no work', async () => {
    const root = rootOf([new Loop('running', Infinity, 40)]);
    const frame = frames();
    handBackLoopsAfter([null, null] as never, root as never, frame.next);
    await turn();
    expect(frame.waiting()).toBe(0);
    expect(root.asked).toEqual([]);
  });
});

// THE PULSE THAT BEGINS LATER (2026-12-13, found before Music went live). The hand-back after the
// slide runs once. On a busy phone the cards' pulse often begins a moment AFTER it (recorded: the
// slides ended, the hand-back found no loop, the pulse began 60 to 125 ms later and was drawn by
// the page: 37 to 92 style passes in 2 s against a budget of 50, in 2 to 4 deals of 6; doing the
// hand-back by hand afterwards cured every one, 5 to 14). So a loop that begins under the hand is
// handed back when it begins, whenever that is.
describe('a loop that begins later', () => {
  const settle = () => { let done!: () => void; const finished = new Promise<void>((yes) => { done = yes; }); return { finished, done }; };
  const turn = () => new Promise((r) => setTimeout(r, 0));
  const frames = () => { const queue: (() => void)[] = []; return { next: (f: () => void) => { queue.push(f); }, draw: () => { for (const f of queue.splice(0)) f(); }, waiting: () => queue.length }; };
  const listening = (loops: Loop[]) => {
    const heard: { type: string; run: () => void; options: unknown }[] = [];
    return {
      ...rootOf(loops), heard,
      addEventListener: (type: string, run: () => void, options?: unknown) => { heard.push({ type, run, options }); },
      begins: () => { for (const h of heard) if (h.type === 'animationstart') h.run(); },
    };
  };
  it('is handed back in the frame after it begins', async () => {
    const loops: Loop[] = [];
    const root = listening(loops);
    const frame = frames();
    handBackLoopsThatBegin(root as never, frame.next);
    expect(root.heard.map((h) => h.type)).toEqual(['animationstart']);
    expect(root.asked).toEqual([]);
    const breathe = new Loop('running', Infinity, 0);
    loops.push(breathe);
    root.begins();
    expect(breathe.writes).toEqual([]);
    expect(frame.waiting()).toBe(1);
    frame.draw(); await turn();
    expect(breathe.writes).toEqual([0]);
    expect(frame.waiting()).toBe(0);
  });
  it('seven that begin together make one frame, one look and one hand-back each', async () => {
    const loops = Array.from({ length: 7 }, () => new Loop('running', Infinity, 0));
    const root = listening(loops);
    const frame = frames();
    handBackLoopsThatBegin(root as never, frame.next);
    for (let i = 0; i < 7; i++) root.begins();
    expect(frame.waiting()).toBe(1);
    frame.draw(); await turn();
    expect(root.asked.length).toBe(1);
    for (const loop of loops) expect(loop.writes).toEqual([0]);
  });
  it('one that begins while a card still slides waits for the slide, like the rest', async () => {
    const breathe = new Loop('running', Infinity, 20);
    const slide = new Loop('running', 1, 10);
    const landing = settle();
    slide.finished = landing.finished;
    const root = listening([breathe, slide]);
    const frame = frames();
    handBackLoopsThatBegin(root as never, frame.next);
    root.begins();
    frame.draw(); await turn();
    expect(breathe.writes).toEqual([]);
    slide.playState = 'finished'; landing.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([20]);
  });
  it('a slide that starts after it takes over, and the hand is still handed back once', async () => {
    const breathe = new Loop('running', Infinity, 20);
    const root = listening([breathe]);
    const frame = frames();
    handBackLoopsThatBegin(root as never, frame.next);
    root.begins();
    const slide = settle();
    handBackLoopsAfter([slide] as never, root as never, frame.next);
    frame.draw(); await turn();
    expect(breathe.writes).toEqual([]);
    slide.done(); await turn(); frame.draw();
    expect(breathe.writes).toEqual([20]);
    // and the next loop to begin is heard again
    root.begins();
    expect(frame.waiting()).toBe(1);
    frame.draw(); await turn();
    expect(breathe.writes).toEqual([20, 20]);
  });
  it('listens once however often it is asked, and only listens: no timer, nothing until a loop begins', async () => {
    const root = listening([new Loop('running', Infinity, 20)]);
    const frame = frames();
    handBackLoopsThatBegin(root as never, frame.next);
    handBackLoopsThatBegin(root as never, frame.next);
    handBackLoopsThatBegin(root as never, frame.next);
    expect(root.heard.length).toBe(1);
    expect(root.heard[0]!.options).toEqual({ passive: true });
    await turn();
    expect(frame.waiting()).toBe(0);
    expect(root.asked).toEqual([]);
    const source = readFileSync(join(__dirname, '../src/ui/loop-handback.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // (one listener however often it is asked: `root.heard` above; no timer of its own)
    expect(source).not.toMatch(/setInterval/);
  });
  it('a root that cannot listen is left alone', () => {
    expect(() => handBackLoopsThatBegin({} as never)).not.toThrow();
    expect(() => handBackLoopsThatBegin(rootOf([]) as never)).not.toThrow();
  });
});

describe('a finished one-shot lets go of its element', () => {
  const turn = () => new Promise((r) => setTimeout(r, 0));
  it('its effect is removed when it finishes, and nothing else about it changes', async () => {
    let done!: () => void;
    const animation = { finished: new Promise<void>((yes) => { done = yes; }), effect: {} as unknown, playState: 'running' };
    expect(letGoWhenDone(animation, 'backwards')).toBe(animation);
    await turn();
    expect(animation.effect).not.toBeNull();
    done(); await turn();
    expect(animation.effect).toBeNull();
    expect(animation.playState).toBe('running');
  });
  it('one that holds its last frame keeps its effect (it is still showing something)', async () => {
    for (const fill of ['forwards', 'both']) {
      const animation = { finished: Promise.resolve(), effect: {} as unknown };
      letGoWhenDone(animation, fill);
      await turn();
      expect(animation.effect).not.toBeNull();
    }
  });
  it('one that is cut short, a missing one and a stand-in without a promise are all fine', async () => {
    const cut = { finished: Promise.reject(new Error('AbortError')), effect: {} as unknown };
    letGoWhenDone(cut, 'backwards');
    await turn();
    expect(cut.effect).not.toBeNull();
    expect(letGoWhenDone(null, 'backwards')).toBeNull();
    const standIn = { effect: {} as unknown };
    expect(letGoWhenDone(standIn, undefined)).toBe(standIn);
  });
  it('older finished animations leave the clock, the newest stay readable', async () => {
    const make = (target?: { isConnected: boolean }, finished: Promise<unknown> = Promise.resolve()) => ({ finished, effect: { target } as unknown, timeline: {} as unknown });
    const shown = make({ isConnected: true }), gone = make({ isConnected: false }), cut = make({ isConnected: true }, Promise.reject(new Error('AbortError')));
    letGoWhenDone(shown, 'forwards'); letGoWhenDone(gone, 'forwards'); letGoWhenDone(cut, 'both');
    const many = Array.from({ length: 80 }, () => letGoWhenDone(make(), 'backwards'));
    await turn();
    expect(shown.timeline, 'still holding a frame on the page').not.toBeNull();
    expect(shown.effect).not.toBeNull();
    expect([gone.timeline, cut.timeline, many[0]!.timeline]).toEqual([null, null, null]);
    expect(many.at(-1)!.timeline, 'just finished: someone may still be reading it').not.toBeNull();
    expect(many.filter((a) => a.timeline).length).toBeLessThan(64);
  });
  it('every animation made with anim() does this, with the fill it was really given', async () => {
    // A piece of the board, as far as anim() touches it: it records what it was asked to play.
    const piece = () => {
      const played: { frames: Keyframe[]; options: KeyframeAnimationOptions; animation: { finished: Promise<void>; effect: unknown } }[] = [];
      const target = {
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
          const animation = { finished: Promise.resolve(), effect: {} as unknown };
          played.push({ frames, options, animation });
          return animation;
        },
      };
      return { target: target as unknown as Element, played };
    };
    const frames = [{ opacity: 0 }, { opacity: 1 }];
    // The ordinary one-shot: it holds its first frame until it starts (`backwards`), plays with the
    // options it was given, and gives up its element when it finishes.
    const shot = piece();
    const returned = anim(shot.target, frames, { duration: 120, easing: 'ease-out' });
    expect(shot.played).toHaveLength(1);
    expect(shot.played[0]!.frames).toBe(frames);
    expect(shot.played[0]!.options).toEqual({ fill: 'backwards', duration: 120, easing: 'ease-out' });
    expect(returned).toBe(shot.played[0]!.animation);
    await turn();
    expect(shot.played[0]!.animation.effect).toBeNull();
    // One that asks to hold its last frame is given that fill, and keeps its element.
    for (const fill of ['forwards', 'both'] as const) {
      const held = piece();
      anim(held.target, frames, { duration: 120, fill });
      expect(held.played[0]!.options.fill).toBe(fill);
      await turn();
      expect(held.played[0]!.animation.effect, fill).not.toBeNull();
    }
    // Nothing to animate, or an element that cannot: no throw, no animation.
    expect(anim(null, frames, { duration: 1 })).toBeNull();
    expect(anim({ animate: () => { throw new Error('unsupported'); } } as unknown as Element, frames, { duration: 1 })).toBeNull();
  });
});

describe('the hand uses it for its settle', () => {
  it('the cards that slide into the fan hand their loops back when they land', () => {
    const hand = readFileSync(join(__dirname, '../src/app/hand.ts'), 'utf8');
    expect(hand).toMatch(/import \{ handBackLoopsAfter, handBackLoopsThatBegin \} from '\.\.\/ui\/loop-handback\.js';/);
    expect(hand).toMatch(/handBackLoopsAfter\(slides, hand\)/);
    expect(hand.match(/slides\.push\(anim\(/g)?.length).toBe(2);
  });
  it('and a pulse that begins on a card at any other moment is handed back when it begins', () => {
    const hand = readFileSync(join(__dirname, '../src/app/hand.ts'), 'utf8');
    expect(hand).toMatch(/import \{ handBackLoopsAfter, handBackLoopsThatBegin \} from '\.\.\/ui\/loop-handback\.js';/);
    expect(hand).toMatch(/const hand = \$\('hand'\);\n(?:\s*\/\/.*\n)*\s*handBackLoopsThatBegin\(hand\);/);
  });
});
