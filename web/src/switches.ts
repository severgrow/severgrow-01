// WHAT IS LIVE, AND WHAT ONLY /TEST HAS: every switch of the game, in one file. Live and /test are the same
// build, published at two paths; the path is the only thing that tells them apart (owner, 2026-11-23:
// experimental modes "only on /test").
//
// One line a feature. `true`: the same at both addresses. `false`: in the build, but only /test shows it.
// A line changes with the owner's word, together with its row in web/tests/switches.test.ts.
type Here = { pathname: string; search: string };
const here = (): Here => (globalThis as { location?: Here }).location ?? { pathname: '/', search: '' };

export const onTestRoute = (path: string = here().pathname): boolean => /^\/test(\/|$)/.test(path);
const gate = (live: boolean) => (path?: string): boolean => live || onTestRoute(path);

// ---- live since 0.9 (2026-12-08) and 2026-12-13 ----

/** The skins: the picker, a stored choice, the Planet's eight-set atlas and homes. */
export const SKINS_LIVE = true;
export const skinsOnRoute = gate(SKINS_LIVE);

/** The game's music and its fader (music/, docs/look/MUSIC-ENGINE.md; owner: "Yes put music live"). */
export const MUSIC_LIVE = true;
export const musicOnRoute = gate(MUSIC_LIVE);

// ---- live since 2026-12-29 (owner: "Include but hidden, do the rest") ----

/** The juice pass: fifteen small touches of feel (juice-plus/, docs/look/JUICE-PLUS.md). */
export const JUICE_PLUS_LIVE = true;
export const juicePlusOn = gate(JUICE_PLUS_LIVE);

/** The big moments: Bomb, Blast, the winning finish (moments/, docs/look/MOMENTS.md). */
export const MOMENTS_LIVE = true;
export const momentsOn = gate(MOMENTS_LIVE);

/** The board with depth: thick tiles, sculpted rocks, standing homes (ui/depth/). */
export const DEPTH_LIVE = true;
export const depthOnRoute = gate(DEPTH_LIVE);

/** Winning as a scene: the winner's land fills the screen, the numbers come after (win-scene/). */
export const WIN_SCENE_LIVE = true;
export const winSceneOnRoute = gate(WIN_SCENE_LIVE);

/** ...and that land then curls up into the planet, with my real tiles on it (win-scene/globe.ts; owner, 2026-12-31). */
export const WIN_GLOBE_LIVE = true;
export const winGlobeOnRoute = gate(WIN_GLOBE_LIVE);

/** One unbroken camera: the Planet flies down into your tile and becomes the board (descent/). */
export const DESCENT_LIVE = true;
export const descentOnRoute = gate(DESCENT_LIVE);

/** Cards as real objects: thickness, bend, foil that follows the phone's tilt (card-objects/). */
export const CARD_OBJECTS_LIVE = true;
export const cardObjectsOnRoute = gate(CARD_OBJECTS_LIVE);

/** The table is alive, and calm: a cloud, a gust, dust (calm/). */
export const CALM_LIVE = true;
export const calmOnRoute = gate(CALM_LIVE);

/** The match window on a phone, in online games (app/hand-window.ts). */
export const HAND_WINDOW_LIVE = true;
export const handWindowOnRoute = gate(HAND_WINDOW_LIVE);

/** Three games teach instead of ten lessons (lessons/course.ts, docs/game/SHORT-COURSE.md). */
export const SHORT_COURSE_LIVE = true;
export const shortCourseOnRoute = gate(SHORT_COURSE_LIVE);

/** Modes open as you play (logic/unlocks.ts, docs/game/SHORT-COURSE.md). */
export const GRADUAL_MODES_LIVE = true;
export const gradualModesOnRoute = gate(GRADUAL_MODES_LIVE);

// ---- live since 2027-01-01 (owner: "if all good - promote to live", and "All four on" when asked about these) ----

/**
 * The new start (owner, 2026-12-31; docs/game/FIRST-GAMES.md): levels 1-3 staged and without words, hints that
 * keep the player's pace in levels 4-10, and Practice / Play online shown but shut until levels 3 and 10.
 */
export const NEW_START_LIVE = true;
export const newStartOnRoute = gate(NEW_START_LIVE);

/** The bulb that answers on the board, and the cockpit's two keys (bulb/, docs/game/BULB.md; owner, 2026-12-31: "Build bulb and two keys"). */
export const BULB_LIVE = true;
export const bulbOnRoute = gate(BULB_LIVE);

/** The band (src/music/band.ts): new players every chapter, a theme, no percussion, and music that follows the game. */
export const BAND_LIVE = true;
export const bandOnRoute = gate(BAND_LIVE);

// ---- hidden: in the build, on /test only ----

/** Face Down, against the computer (face-down/, docs/game/FACE-DOWN.md). */
export const FACE_DOWN_LIVE = false;
export const faceDownOnRoute = gate(FACE_DOWN_LIVE);

/** Ranked (ranked/, docs/game/RANKED.md). Its server half runs for both addresses; only /test asks it anything. */
export const RANKED_LIVE = false;
export const rankedOnRoute = gate(RANKED_LIVE);

// ---- trials: never live, so they have no constant to turn ----

/**
 * Readable moves (readable/; owner, 2026-12-04: "on test, easily reversible"). `?plain` in the address
 * shows /test without them, for comparing the two on one phone. The Experimental modes (experimental/)
 * ask onTestRoute() themselves.
 */
export const readableMoves = (path: string = here().pathname, search: string = here().search): boolean =>
  onTestRoute(path) && !/[?&]plain(?:[=&]|$)/.test(search);
