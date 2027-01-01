// /TEST-ONLY FEATURES. Live and /test are the same build; the ROUTE is the only thing that tells them
// apart, so it is the gate (owner, 2026-11-23: experimental modes and skins "only on /test").
//
// OWNER CHANGED THE RULE (2026-12-08, the 0.9 release: "promote /test (including skins but NOT the
// experiments)"): SKINS ARE LIVE. The skins no longer read the route; the experimental modes and the
// readable-moves trial still do. This file pinned "skins are /test only" until that day.
import { describe, expect, it } from 'vitest';
import * as switches from '../src/switches.js';
import {
  BAND_LIVE, BULB_LIVE, CALM_LIVE, CARD_OBJECTS_LIVE, DEPTH_LIVE, DESCENT_LIVE, FACE_DOWN_LIVE, GRADUAL_MODES_LIVE, HAND_WINDOW_LIVE,
  JUICE_PLUS_LIVE, MOMENTS_LIVE, MUSIC_LIVE, NEW_START_LIVE, RANKED_LIVE, SHORT_COURSE_LIVE, SKINS_LIVE, WIN_GLOBE_LIVE, WIN_SCENE_LIVE,
  bandOnRoute, bulbOnRoute, calmOnRoute, cardObjectsOnRoute, depthOnRoute, descentOnRoute, faceDownOnRoute, gradualModesOnRoute,
  handWindowOnRoute, juicePlusOn, momentsOn, musicOnRoute, newStartOnRoute, onTestRoute, rankedOnRoute, readableMoves, shortCourseOnRoute,
  skinsOnRoute, winGlobeOnRoute, winSceneOnRoute,
} from '../src/switches.js';
import { experimentalVisible } from '../src/experimental/mount.js';

describe('features kept to /test', () => {
  it('knows the /test route and nothing else', () => {
    expect(onTestRoute('/test/')).toBe(true);
    expect(onTestRoute('/test')).toBe(true);
    expect(onTestRoute('/test/index.html')).toBe(true);
    expect(onTestRoute('/')).toBe(false);
    expect(onTestRoute('/testing/')).toBe(false);
    expect(onTestRoute('/firststep/')).toBe(false);
  });

  it('never shows the experimental modes on live, whatever the address says', () => {
    expect(experimentalVisible('/test/', '')).toBe(true);
    expect(experimentalVisible('/', '')).toBe(false);
    expect(experimentalVisible('/', '?experimental')).toBe(false);
    expect(experimentalVisible('/', '?experimental=1&x=2')).toBe(false);
  });

  it('keeps the readable-moves trial off live too', () => {
    expect(readableMoves('/test/', '')).toBe(true);
    expect(readableMoves('/', '')).toBe(false);
    expect(readableMoves('/', '?readable')).toBe(false);
  });

});

// OWNER CHANGED THE RULE (2026-12-13, after the release that left it out: "No music tho on live
// .com"): THE GAME'S MUSIC IS LIVE. Until that day this file pinned "the game's music stays off live
// until the owner says so" (it read the route, like the trials above still do).
describe('the game\'s music is live (owner, 2026-12-13)', () => {
  it('is offered at the live address and on /test alike', () => {
    expect(MUSIC_LIVE, 'the one switch: false puts the music back on /test only').toBe(true);
    expect(musicOnRoute('/')).toBe(true);
    expect(musicOnRoute('/index.html')).toBe(true);
    expect(musicOnRoute('/test/')).toBe(true);
    expect(musicOnRoute('/test')).toBe(true);
  });
});

describe('skins are live (owner, 2026-12-08)', () => {
  it('are on at the live address and on /test alike', () => {
    expect(SKINS_LIVE, 'the one switch: false puts skins back on /test only').toBe(true);
    expect(skinsOnRoute('/')).toBe(true);
    expect(skinsOnRoute('/index.html')).toBe(true);
    expect(skinsOnRoute('/test/')).toBe(true);
  });
});

// OWNER CHANGED THE RULE (2026-12-29: "Include but hidden, do the rest"): the look and feel built on /test
// since December 15 goes live; Ranked and Face Down travel in the same build and stay hidden. Until that
// day each of these was pinned "on /test only", here and in its own file.
describe('live since 2026-12-29', () => {
  it.each([
    ['the juice pass', JUICE_PLUS_LIVE, juicePlusOn],
    ['the rebuilt big moments', MOMENTS_LIVE, momentsOn],
    ['the board with depth', DEPTH_LIVE, depthOnRoute],
    ['winning as a scene', WIN_SCENE_LIVE, winSceneOnRoute],
    ['the Planet that becomes the board', DESCENT_LIVE, descentOnRoute],
    ['cards as real objects', CARD_OBJECTS_LIVE, cardObjectsOnRoute],
    ['the calm table', CALM_LIVE, calmOnRoute],
    ['the match window on a phone', HAND_WINDOW_LIVE, handWindowOnRoute],
    ['three games instead of ten lessons', SHORT_COURSE_LIVE, shortCourseOnRoute],
    ['modes that open as you play', GRADUAL_MODES_LIVE, gradualModesOnRoute],
  ] as const)('%s: the same at both addresses', (_name, live, on) => {
    expect(live, 'the one switch: false takes it back to /test').toBe(true);
    expect(['/', '/index.html', '/test/'].map((p) => on(p))).toEqual([true, true, true]);
  });
});

// OWNER CHANGED THE RULE (2027-01-01: "double check everything again when done - if all good - promote to live .com";
// asked which of these to turn on: "All four on"). Until that day each was pinned "on /test only".
describe('live since 2027-01-01', () => {
  it.each([
    ['the guided first games', NEW_START_LIVE, newStartOnRoute],
    ['the bulb and two keys', BULB_LIVE, bulbOnRoute],
    ['the band', BAND_LIVE, bandOnRoute],
    ['the win that lands on the Planet', WIN_GLOBE_LIVE, winGlobeOnRoute],
  ] as const)('%s: the same at both addresses', (_name, live, on) => {
    expect(live, 'the one switch: false takes it back to /test').toBe(true);
    expect(['/', '/index.html', '/test/'].map((p) => on(p))).toEqual([true, true, true]);
  });
});

describe('in the build, and hidden on live', () => {
  it.each([
    ['Face Down', FACE_DOWN_LIVE, faceDownOnRoute],
    ['Ranked', RANKED_LIVE, rankedOnRoute],
  ] as const)('%s: /test only', (_name, live, on) => {
    expect(live, 'the one switch').toBe(false);
    expect(['/', '/index.html', '/testing/', '/test', '/test/'].map((p) => on(p))).toEqual([false, false, false, true, true]);
  });
});

// Every switch is a decision of the owner's: a new one is listed here, on the side it is on.
it('there is no switch this file does not know', () => {
  const on = Object.entries(switches).filter(([name]) => name.endsWith('_LIVE'));
  expect(on.filter(([, live]) => live).map(([name]) => name).sort()).toEqual([
    'BAND_LIVE', 'BULB_LIVE', 'CALM_LIVE', 'CARD_OBJECTS_LIVE', 'DEPTH_LIVE', 'DESCENT_LIVE', 'GRADUAL_MODES_LIVE', 'HAND_WINDOW_LIVE', 'JUICE_PLUS_LIVE',
    'MOMENTS_LIVE', 'MUSIC_LIVE', 'NEW_START_LIVE', 'SHORT_COURSE_LIVE', 'SKINS_LIVE', 'WIN_GLOBE_LIVE', 'WIN_SCENE_LIVE',
  ]);
  expect(on.filter(([, live]) => !live).map(([name]) => name).sort()).toEqual(['FACE_DOWN_LIVE', 'RANKED_LIVE']);
});
