// WHAT IS LIVE, AND WHAT ONLY /TEST HAS. Live and /test are the same build, published at two paths; the path
// is the only thing that tells them apart (owner, 2026-11-23: experimental modes "only on /test").
//
// One switch a feature. `true`: the same at both addresses. `false`: in the build, but only /test shows it.
// A switch changes with the owner's word, together with its row in web/tests/test-only-route.test.ts. The
// juice pass, the big moments and the music keep theirs beside their code (juice-plus/, moments/, music/).
export const onTestRoute = (path: string = (globalThis as { location?: { pathname: string } }).location?.pathname ?? '/'): boolean =>
  /^\/test(\/|$)/.test(path);

// ---- live since 2026-12-08 (0.9) ----

/** The skins: the picker, a stored choice, the Planet's eight-set atlas and homes. */
export const SKINS_LIVE = true;
export const skinsOnRoute = (path?: string): boolean => SKINS_LIVE || onTestRoute(path);

// ---- live since 2026-12-29 (owner: "Include but hidden, do the rest") ----

/** The board with depth: thick tiles, sculpted rocks, standing homes (ui/depth/). */
export const DEPTH_LIVE = true;
export const depthOnRoute = (path?: string): boolean => DEPTH_LIVE || onTestRoute(path);

/** Winning as a scene: the winner's land fills the screen, the numbers come after (win-scene/). */
export const WIN_SCENE_LIVE = true;
export const winSceneOnRoute = (path?: string): boolean => WIN_SCENE_LIVE || onTestRoute(path);

/** One unbroken camera: the Planet flies down into your tile and becomes the board (descent/). */
export const DESCENT_LIVE = true;
export const descentOnRoute = (path?: string): boolean => DESCENT_LIVE || onTestRoute(path);

/** Cards as real objects: thickness, bend, foil that follows the phone's tilt (card-objects/). */
export const CARD_OBJECTS_LIVE = true;
export const cardObjectsOnRoute = (path?: string): boolean => CARD_OBJECTS_LIVE || onTestRoute(path);

/** The table is alive, and calm: a cloud, a gust, dust (calm/). */
export const CALM_LIVE = true;
export const calmOnRoute = (path?: string): boolean => CALM_LIVE || onTestRoute(path);

/** The match window on a phone, in online games (app/hand-window.ts). */
export const HAND_WINDOW_LIVE = true;
export const handWindowOnRoute = (path?: string): boolean => HAND_WINDOW_LIVE || onTestRoute(path);

/** Three games teach instead of ten lessons (lessons/course.ts, docs/game/SHORT-COURSE.md). */
export const SHORT_COURSE_LIVE = true;
export const shortCourseOnRoute = (path?: string): boolean => SHORT_COURSE_LIVE || onTestRoute(path);

/** Modes open as you play (logic/unlocks.ts, docs/game/SHORT-COURSE.md). */
export const GRADUAL_MODES_LIVE = true;
export const gradualModesOnRoute = (path?: string): boolean => GRADUAL_MODES_LIVE || onTestRoute(path);

// ---- hidden: in the build, on /test only ----

/** Face Down, against the computer (face-down/, docs/game/FACE-DOWN.md). */
export const FACE_DOWN_LIVE = false;
export const faceDownOnRoute = (path?: string): boolean => FACE_DOWN_LIVE || onTestRoute(path);

/** Ranked (ranked/, docs/game/RANKED.md). Its server half runs for both addresses; only /test asks it anything. */
export const RANKED_LIVE = false;
export const rankedOnRoute = (path?: string): boolean => RANKED_LIVE || onTestRoute(path);
