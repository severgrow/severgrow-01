// The lesson's lit breath: which targets take it, and that it is transform-only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { breathOf, LESSON_BREATH, breathAt, breathFrom, breathesWithLesson, mountLessonBreath } from '../src/player/lesson-breath.js';

describe('the lesson breath', () => {
  it('breathes on a card, a pile or a control key', () => {
    // Owner, 2026-10-20: the lit thing must never stop breathing — "pills (Draw pile, Throw pile,
    // Bloom button, end-turn) and CARDS must breathe, not only hexes".
    expect(breathesWithLesson('card')).toBe(true);
    expect(breathesWithLesson('pill')).toBe(true);
  });

  it('never doubles a hex (it already breathes on the board) and never touches the display', () => {
    expect(breathesWithLesson('hex')).toBe(false);
    expect(breathesWithLesson('none')).toBe(false);
  });

  it('is one slow 3% scale: enough to see, never a bounce', () => {
    expect(LESSON_BREATH).toEqual({ ms: 1800, scale: 1.03 });
    expect(LESSON_BREATH.ms).toBeGreaterThan(1500);
    expect(LESSON_BREATH.ms).toBeLessThan(2500);
  });

  it('its size at any moment is known, so the light is drawn round the thing as it is without its breath', () => {
    expect(breathAt(0)).toBe(1);
    expect(breathAt(LESSON_BREATH.ms / 2)).toBeCloseTo(LESSON_BREATH.scale, 5);
    expect(breathAt(LESSON_BREATH.ms / 4)).toBeCloseTo(1.015, 4);
    expect(breathAt(LESSON_BREATH.ms * 7 + 300)).toBeCloseTo(breathAt(300), 6);
    for (const ms of [0, 120, 450, 800, 900]) expect(breathAt(breathFrom(breathAt(ms), true))).toBeCloseTo(breathAt(ms), 3);
    expect(breathFrom(1.015, true)).toBeCloseTo(LESSON_BREATH.ms / 4, 3);
    expect(breathFrom(1.015, false)).toBeCloseTo(LESSON_BREATH.ms * 3 / 4, 3);
    expect(breathFrom(1.035, false)).toBeCloseTo(LESSON_BREATH.ms / 2, 3); // (bigger than this breath ever is: its top)
    expect(breathFrom(1, false)).toBe(0);
  });
});

// ONE ANIMATION OF ONE SIZE (2027-01-01). Two on the same thing, or one that adds to another, are drawn by the page on every
// step instead of the graphics chip, for as long as a new player reads.
describe('the Draw pile breathes by one animation alone', () => {
  afterEach(() => vi.unstubAllGlobals());
  const pile = (names: string) => {
    const log: string[] = [], made: { frames: { scale: string }[]; composite: string; breath: { currentTime?: number } }[] = [];
    const own = { playState: 'running', animationName: 'futa04-draw-pile-breathe', currentTime: 640, effect: { getComputedTiming: () => ({ progress: 0.7 }) }, pause: () => log.push('pause'), cancel: () => log.push('cancel'), play: () => log.push(`play ${own.currentTime}`) };
    const el = { getAnimations: () => [own], contains: () => true, animate: (frames: { scale: string }[], o: { composite: string }) => { const breath = { playState: 'running', currentTime: 0, play() {}, pause() {}, cancel() {}, ready: Promise.resolve(), startTime: 0 }; made.push({ frames, composite: o.composite, breath }); return breath; } };
    vi.stubGlobal('document', { querySelector: () => el });
    vi.stubGlobal('getComputedStyle', () => ({ scale: '1.02', animationName: names }));
    return { own, log, made };
  };
  // GitHub, 2027-01-01 (rotation, three jobs): it used to STAND on the size it was caught at, so the same lesson showed the pile
  // up to 3.5% bigger or not, by chance.
  it('its own breath goes away, and the lesson goes on from the size it had, round its true size', () => {
    const { own, log, made } = pile('futa04-draw-pile-breathe'), breath = mountLessonBreath();
    breath.sync(['#deck'], 'pill', true);
    expect(log).toEqual(['pause', 'cancel']);
    expect(made).toHaveLength(1);
    expect(made[0]!.composite).toBe('replace');
    expect(Number(made[0]!.frames[0]!.scale)).toBe(1);
    expect(Math.max(...made[0]!.frames.map((f) => Number(f.scale)))).toBeCloseTo(LESSON_BREATH.scale, 4);
    expect(made[0]!.breath.currentTime).toBeGreaterThan(LESSON_BREATH.ms / 2); // (it was on its way down)
    expect(breathAt(made[0]!.breath.currentTime!)).toBeCloseTo(1.02, 3);
    own.currentTime = 0;
    breath.clear();
    expect(log.at(-1)).toBe('play 640'); // (back where it was)
  });
  // GitHub's machine, 2027-01-01: the clock said one size, the page still drew the one before it, and the light that divided
  // the clock's size out of the drawn box never found the pile standing still (108 frames asked for while nobody touched anything).
  it('its size right now is the one that is drawn, not the one its clock says', () => {
    const { made } = pile('futa04-draw-pile-breathe');
    const breath = mountLessonBreath();
    breath.sync(['#deck'], 'pill', true);
    made[0]!.breath.currentTime = 0;
    vi.stubGlobal('getComputedStyle', () => ({ scale: '1.004', animationName: '' }));
    expect(breathOf({} as Element)!.size).toBeCloseTo(1.004, 5); // (its clock: nothing at all)
    vi.stubGlobal('getComputedStyle', () => ({ scale: '1.09', animationName: '' })); // (it is changing size itself: the clock)
    expect(breathOf({} as Element)!.size).toBe(1);
    breath.clear();
  });
  it('a card on its way up is measured by the size it is going to', () => {
    const el = { getAnimations: () => [{ transitionProperty: 'scale', effect: { getKeyframes: () => [{ scale: '1' }, { scale: '1.06' }] } }], contains: () => true, animate: () => ({ playState: 'running', currentTime: 0, play() {}, pause() {}, cancel() {}, ready: Promise.resolve(), startTime: 0 }) };
    vi.stubGlobal('document', { querySelector: () => el });
    vi.stubGlobal('getComputedStyle', () => ({ scale: '1', animationName: '' }));
    const breath = mountLessonBreath();
    breath.sync(['#hand .card'], 'card', true);
    vi.stubGlobal('getComputedStyle', () => ({ scale: String(1.06 * 1.005), animationName: '' }));
    expect(breathOf({} as Element)!.size).toBeCloseTo(1.005, 5);
    breath.clear();
  });
  it('and stays away when its step is over', () => {
    const { log } = pile('none'), breath = mountLessonBreath();
    breath.sync(['#deck'], 'pill', true);
    breath.clear();
    expect(log).toEqual(['pause', 'cancel']);
  });
});
