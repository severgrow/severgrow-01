// /TEST-ONLY FEATURES. Live and /test are the same build; the ROUTE is the only thing that tells them
// apart, so it is the gate (owner, 2026-11-23: experimental modes and skins "only on /test").
//
// OWNER CHANGED THE RULE (2026-12-08, the 0.9 release: "promote /test (including skins but NOT the
// experiments)"): SKINS ARE LIVE. The skins no longer read the route; the experimental modes and the
// readable-moves trial still do. This file pinned "skins are /test only" until that day.
import { describe, expect, it } from 'vitest';
import { SKINS_LIVE, onTestRoute, skinsOnRoute } from '../src/test-route.js';
import { experimentalVisible } from '../src/experimental/mount.js';
import { readableMoves } from '../src/readable/switch.js';
import { musicOnRoute } from '../src/music/switch.js';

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

  // Owner, 2026-12-12: "Music engine expansion and implementing it in game as well as clips". The
  // game's music is built and plays behind a Music switch, on /test until the owner has heard it.
  it('keeps the game\'s music off live until the owner says so', () => {
    expect(musicOnRoute('/test/')).toBe(true);
    expect(musicOnRoute('/test')).toBe(true);
    expect(musicOnRoute('/')).toBe(false);
    expect(musicOnRoute('/testing/')).toBe(false);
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
