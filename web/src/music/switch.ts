// THE GAME'S MUSIC: the one switch (owner, 2026-12-12: "Music engine expansion and implementing it
// in game as well as clips"). docs/MUSIC-ENGINE.md.
//
// The endless score plays in the game behind a "Music" switch in Settings, off until the player
// turns it on. That switch is offered on the /test route only: live and /test are the same build, so
// a promote cannot bring it to futasaku.com before the owner has heard it and said so. Everything
// about the game's music lives in this folder and asks THIS function.
//
// To take it live: make this return true, and rewrite the tests that pin "/test only"
// (web/tests/music-player.test.ts, web/tests/music-mount.test.ts) with the owner's word.
// To remove it: delete this folder, the `mountMusic` lines in main.ts and the music lines in
// ui/sound.ts (they are no-ops without a player).
import { onTestRoute } from '../test-route.js';

export const musicOnRoute = (path?: string): boolean => onTestRoute(path);
