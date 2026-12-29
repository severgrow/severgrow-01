// THE GAME'S MUSIC: the one switch (owner, 2026-12-12: "Music engine expansion and implementing it
// in game as well as clips"). docs/look/MUSIC-ENGINE.md.
//
// The endless score plays in the game behind a "Music" fader in Settings, down (off) until the player
// raises it. Everything about the game's music lives in this folder and asks THIS function.
//
// THE MUSIC IS LIVE (owner, 2026-12-13, after the release that left it out: "No music tho on live
// .com", then "Yes put music live"). From 2026-12-12 until then it was offered on the /test route only (live and /test are the
// same build, so the route was the gate). This ONE constant takes it back to /test only if that is
// ever needed: set it to false and rewrite the tests that pin "live" (web/tests/test-only-route.test.ts,
// web/tests/music-player.test.ts, web/tests/music-mount.test.ts, section 1 of web/e2e/music.ts) with
// the owner's word.
// To remove it: delete this folder, the `mountMusic` lines in main.ts and the music lines in
// ui/sound.ts (they are no-ops without a player).
import { onTestRoute } from '../test-route.js';

export const MUSIC_LIVE = true;
export const musicOnRoute = (path?: string): boolean => MUSIC_LIVE || onTestRoute(path);

// THE BAND (src/music/band.ts: hand percussion, electric piano, bamboo flute; owner, 2026-12-22): on the
// /test route until the owner has heard it. While this is false the live game's music is what it was.
export const BAND_LIVE = false;
export const bandOnRoute = (path?: string): boolean => BAND_LIVE || onTestRoute(path);
