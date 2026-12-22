// /TEST-ONLY FEATURES. Live and /test are the same build; the ROUTE is the only thing that tells them
// apart, so it is the gate (owner, 2026-11-23: experimental modes and skins "only on /test").
//
// OWNER CHANGED THE RULE (2026-12-08, the 0.9 release: "promote /test (including skins but NOT the
// experiments)"): SKINS ARE LIVE. The skins no longer read the route; the experimental modes and the
// readable-moves trial still do. This file pinned "skins are /test only" until that day.
import { describe, expect, it } from 'vitest';
import { DEPTH_LIVE, SKINS_LIVE, WIN_SCENE_LIVE, depthOnRoute, onTestRoute, skinsOnRoute, winSceneOnRoute } from '../src/test-route.js';
import { experimentalVisible } from '../src/experimental/mount.js';
import { readableMoves } from '../src/readable/switch.js';
import { MUSIC_LIVE, musicOnRoute } from '../src/music/switch.js';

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

// THE JUICE PASS (owner, 2026-12-15: "Make sure everything what we have is locked in as 1.0 ... and
// work on those 15 on /test"). Fifteen game-feel improvements are built after the 1.0 lock, so they
// read the route: on /test, never on live, until the owner says otherwise.
import { JUICE_PLUS_LIVE, juicePlusOn } from '../src/juice-plus/switch.js';

describe('the juice pass stays on /test after the 1.0 lock', () => {
  it('is off on live and on for /test', () => {
    expect(JUICE_PLUS_LIVE).toBe(false);
    expect(juicePlusOn('/test/')).toBe(true);
    expect(juicePlusOn('/')).toBe(false);
    expect(juicePlusOn('/index.html')).toBe(false);
  });
});

// PACT (docs/PACT.md, Phase 3; owner's brief: "behind a test-only switch so a promote never shows
// it"). The PLAY key, the mode and its bots read this one switch.
import { PACT_LIVE, pactOnRoute } from '../src/test-route.js';

describe('PACT stays on /test until the owner says otherwise', () => {
  it('is off on live and on for /test', () => {
    expect(PACT_LIVE).toBe(false);
    expect(pactOnRoute('/test/')).toBe(true);
    expect(pactOnRoute('/test')).toBe(true);
    expect(pactOnRoute('/')).toBe(false);
    expect(pactOnRoute('/index.html')).toBe(false);
  });
});

// THE BIG MOMENTS (owner, 2026-12-20: "improve the generic moments into something special and unique
// to Futasaku"). Each rebuilt moment (the Bomb's break first) asks this one switch, so live keeps
// today's Bomb, Blast and finish until the owner has seen the new ones and says so.
import { MOMENTS_LIVE, momentsOn } from '../src/moments/switch.js';

describe('the rebuilt big moments stay on /test until the owner says otherwise', () => {
  it('is off on live and on for /test', () => {
    expect(MOMENTS_LIVE).toBe(false);
    expect(momentsOn('/test/')).toBe(true);
    expect(momentsOn('/test')).toBe(true);
    expect(momentsOn('/')).toBe(false);
    expect(momentsOn('/index.html')).toBe(false);
  });
});

// THE BOARD WITH DEPTH (owner, 2026-12-22: "you can do all on /test"): thick tiles, sculpted rocks,
// standing homes. A promote never shows it until the owner says so.
describe('the board with depth stays on /test', () => {
  it('draws the flat board at the live address', () => {
    expect(DEPTH_LIVE, 'the one switch').toBe(false);
    expect(depthOnRoute('/')).toBe(false);
    expect(depthOnRoute('/index.html')).toBe(false);
    expect(depthOnRoute('/test/')).toBe(true);
  });
});

// WINNING AS A SCENE (owner, 2026-12-22): the winner's land fills the screen before the card.
describe('the winning scene stays on /test', () => {
  it('a win on the live address goes to its card as it always did', () => {
    expect(WIN_SCENE_LIVE, 'the one switch').toBe(false);
    expect(winSceneOnRoute('/')).toBe(false);
    expect(winSceneOnRoute('/test/')).toBe(true);
  });
});
