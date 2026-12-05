// THE GAME'S OWN SPEED RECORDER (performance pass, 2026-12-05). The browser already times every tap
// (Event Timing) and every slow frame (Long Animation Frames); this keeps a small summary of them so
// a problem report, the `?debug=timing` readout and the anonymous speed reports can say how the game
// felt on that phone: how many taps, the typical worst tap (the same "p98" the web's INP uses), the
// slow ones and what was tapped, and the longest freeze with the script that caused it.
import { describe, expect, it } from 'vitest';
import { createSpeedLog, labelFromParts, scriptLabel, type InteractionSample } from '../src/logic/speed.js';

const tap = (id: number, duration: number, over: Partial<InteractionSample> = {}): InteractionSample => ({
  id, name: 'pointerup', start: id * 1000, duration,
  processingStart: id * 1000 + 4, processingEnd: id * 1000 + 4 + Math.max(0, duration - 20), target: '#menu-play',
  ...over,
});

describe('taps', () => {
  it('counts each tap once, however many events the browser reports for it', () => {
    const log = createSpeedLog();
    log.interaction(tap(1, 40, { name: 'pointerdown' }));
    log.interaction(tap(1, 56, { name: 'pointerup' }));
    log.interaction(tap(1, 56, { name: 'click' }));
    log.interaction(tap(2, 24));
    const s = log.summary();
    expect(s.inputs).toBe(2);
    expect(s.worst?.ms).toBe(56);
  });

  it('a tap counts as slow once, even when a later event of it is the slow one', () => {
    const log = createSpeedLog();
    log.interaction(tap(1, 120, { name: 'pointerdown' }));
    log.interaction(tap(1, 260, { name: 'click' }));
    log.interaction(tap(1, 264, { name: 'click' }));
    expect(log.summary().slowInputs).toBe(1);
  });

  it('the typical worst tap is the p98, as INP defines it: the worst under 50 taps', () => {
    const log = createSpeedLog();
    for (let i = 1; i <= 40; i++) log.interaction(tap(i, i === 7 ? 300 : 30 + i));
    expect(log.summary().inp).toBe(300);
  });

  it('and skips one outlier per 50 taps above that', () => {
    const log = createSpeedLog();
    for (let i = 1; i <= 120; i++) log.interaction(tap(i, i === 7 ? 900 : i === 9 ? 500 : 40));
    // 120 taps: two outliers may be ignored, so the third-worst counts.
    expect(log.summary().inp).toBe(40);
    expect(log.summary().worst?.ms).toBe(900);
  });

  it('splits the worst tap into waiting, the game\'s own work and drawing the result', () => {
    const log = createSpeedLog();
    log.interaction(tap(3, 200, { start: 1000, processingStart: 1030, processingEnd: 1150, target: 'card' }));
    expect(log.summary().worst).toEqual({ ms: 200, name: 'pointerup', target: 'card', delay: 30, work: 120, paint: 50 });
  });

  it('names what the slow taps were on, most frequent first, at most three', () => {
    const log = createSpeedLog();
    const targets = ['card', '#menu-play', 'card', '.target', 'card', '#menu-play', '#settings'];
    targets.forEach((target, i) => log.interaction(tap(i + 1, 250, { target })));
    log.interaction(tap(99, 30, { target: '#fast-only' }));
    expect(log.summary().slowTargets).toEqual(['card', '#menu-play', '.target']);
  });

  it('keeps a bounded memory however long the session is', () => {
    const log = createSpeedLog();
    for (let i = 1; i <= 20_000; i++) log.interaction(tap(i, 20 + (i % 97)));
    const s = log.summary();
    expect(s.inputs).toBe(20_000);
    expect(log.size()).toBeLessThanOrEqual(64);
  });
});

describe('freezes', () => {
  it('reports nothing about frames until the browser has measured any (Safari has no frame timing)', () => {
    const log = createSpeedLog();
    expect(log.summary().freezes).toBeNull();
    expect(log.summary().worstFreeze).toBeNull();
  });

  it('counts frames held over 200 ms and keeps the longest with its script', () => {
    const log = createSpeedLog();
    log.frame({ start: 10, duration: 80, blocking: 20, script: null });
    log.frame({ start: 20, duration: 240, blocking: 180, script: 'main-AB12.js render' });
    log.frame({ start: 30, duration: 610, blocking: 540, script: 'world-view-CD34.js buildSphere' });
    const s = log.summary();
    expect(s.freezes).toBe(2);
    expect(s.worstFreeze).toEqual({ ms: 610, blocking: 540, script: 'world-view-CD34.js buildSphere' });
  });
});

describe('start-up', () => {
  it('keeps the first time of each start-up moment, rounded', () => {
    const log = createSpeedLog();
    log.startup('ready', 812.44);
    log.startup('ready', 2000);
    log.startup('visible', 1400.6);
    expect(log.summary().startup).toEqual({ ready: 812, visible: 1401 });
  });
});

describe('stretches for the speed reports', () => {
  it('each stretch covers only what happened since the last one; the whole session keeps everything', () => {
    const log = createSpeedLog();
    log.startup('visible', 900);
    log.interaction(tap(1, 300));
    const first = log.takeStretch();
    expect(first.inputs).toBe(1);
    expect(first.startup).toEqual({ visible: 900 });
    log.interaction(tap(2, 40));
    const second = log.takeStretch();
    expect(second.inputs).toBe(1);
    expect(second.worst?.ms).toBe(40);
    expect(second.startup, 'start-up belongs to the first stretch only').toEqual({});
    expect(log.summary().inputs).toBe(2);
    expect(log.summary().worst?.ms).toBe(300);
  });

  it('a tap split over two stretches is not counted twice in the second', () => {
    const log = createSpeedLog();
    log.interaction(tap(1, 100, { name: 'pointerdown' }));
    log.takeStretch();
    log.interaction(tap(1, 110, { name: 'click' }));
    expect(log.takeStretch().inputs).toBe(0);
  });
});

describe('labels say what was tapped, never who', () => {
  it('prefers an id, then a card, then the element and its first class', () => {
    expect(labelFromParts([{ id: 'menu-play', tag: 'button', cls: 'menu-btn big', card: false }])).toBe('#menu-play');
    expect(labelFromParts([{ id: '', tag: 'img', cls: '', card: false }, { id: '', tag: 'div', cls: 'card face', card: true }])).toBe('card');
    expect(labelFromParts([{ id: '', tag: 'span', cls: 'target hot', card: false }])).toBe('span.target');
  });

  it('never carries numbers that could be an id, and stays short', () => {
    expect(labelFromParts([{ id: 'player-7f3a9c21-55', tag: 'div', cls: '', card: false }])).toBe('#player-N-55');
    expect(labelFromParts([{ id: 'x'.repeat(80), tag: 'div', cls: '', card: false }]).length).toBeLessThanOrEqual(40);
    expect(labelFromParts([{ id: 'Héllo wörld<script>', tag: 'div', cls: '', card: false }])).toBe('#Hllo-wrldscript');
    expect(labelFromParts([])).toBe('?');
  });

  it('a script is named by its file and function only, never its address', () => {
    expect(scriptLabel('https://www.futasaku.com/test/assets/world-view-CD34.js?v=2#x', 'buildSphere', 'event-listener'))
      .toBe('world-view-CD34.js buildSphere');
    expect(scriptLabel('', '', 'user-callback')).toBe('user-callback');
    expect(scriptLabel(null, null, null)).toBeNull();
  });
});
