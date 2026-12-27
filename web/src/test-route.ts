// THE /TEST ROUTE, the one switch for features kept off live (owner, 2026-11-23: experimental modes
// stay on /test so a promote never brings them to futasaku.com). Live and /test are the same build,
// published at two paths; only the path tells them apart.
export const onTestRoute = (path: string = (globalThis as { location?: { pathname: string } }).location?.pathname ?? '/'): boolean =>
  /^\/test(\/|$)/.test(path);

// SKINS ARE LIVE (owner, 2026-12-08, the 0.9 release: "promote /test (including skins but NOT the
// experiments)"). From 2026-11-23 until then they read `onTestRoute` like the experiments do.
// Everything skin-related asks `skinsOnRoute`, so this ONE constant takes skins back to /test only
// (the picker, a stored choice, and the planet's eight-set atlas, overhang and homes) if it is ever
// needed: set it to false and rewrite web/tests/test-only-route.test.ts with the owner's word.
export const SKINS_LIVE = true;
export const skinsOnRoute = (path?: string): boolean => SKINS_LIVE || onTestRoute(path);


// THE BOARD WITH DEPTH (owner, 2026-12-22: "some thickness to the tiles ... the rock tiles done as
// well, and the home tiles should look more 3d (but static) ... you can do all on /test"): thick
// tiles, sculpted rocks and standing homes (ui/depth/). A promote never shows it while this is false.
export const DEPTH_LIVE = false;
export const depthOnRoute = (path?: string): boolean => DEPTH_LIVE || onTestRoute(path);

// WINNING AS A SCENE (owner, 2026-12-22: "Your land takes over the whole screen first, and the numbers
// come after"): win-scene/. A promote never shows it while this is false.
export const WIN_SCENE_LIVE = false;
export const winSceneOnRoute = (path?: string): boolean => WIN_SCENE_LIVE || onTestRoute(path);

// ONE UNBROKEN CAMERA (owner, 2026-12-22: "You fly from the Planet down into your tile, and it becomes
// the match board"): descent/. A promote never shows it while this is false.
export const DESCENT_LIVE = false;
export const descentOnRoute = (path?: string): boolean => DESCENT_LIVE || onTestRoute(path);

// CARDS AS REAL OBJECTS (owner, 2026-12-22: "They get thickness, bend and foil that catches the light as
// you tilt the phone"): solid, thick, bowed cards with foil ink (card-objects/). Test path only.
export const CARD_OBJECTS_LIVE = false;
export const cardObjectsOnRoute = (path?: string): boolean => CARD_OBJECTS_LIVE || onTestRoute(path);

// THE TABLE IS ALIVE, AND CALM (owner, 2026-12-22: "make the whole screen look organic natural alive but
// calm"): calm/. Test path only.
export const CALM_LIVE = false;
export const calmOnRoute = (path?: string): boolean => CALM_LIVE || onTestRoute(path);

// FACE DOWN (owner, 2026-12-25: "Yeah build it nicely so it's close to what it'd be in game finally"): the mode in which
// placed tiles lie face down (face-down/, docs/FACE-DOWN.md), against the computer. Test path only.
export const FACE_DOWN_LIVE = false;
export const faceDownOnRoute = (path?: string): boolean => FACE_DOWN_LIVE || onTestRoute(path);

// THE MATCH WINDOW ON A PHONE (owner, 2026-12-22: "On mobile - create equivalent, showing only in online
// games"): the chat key becomes the Planet key and opens the desktop's window over the cockpit
// (app/hand-window.ts). Test path only.
export const HAND_WINDOW_LIVE = false;
export const handWindowOnRoute = (path?: string): boolean => HAND_WINDOW_LIVE || onTestRoute(path);

// THREE GAMES INSTEAD OF TEN LESSONS (owner, 2026-12-27: "see if lessons from 1-10 levels could be contained in
// 3 games instead ... the tutorial feels long"): lessons/course.ts. Test path only.
export const SHORT_COURSE_LIVE = false;
export const shortCourseOnRoute = (path?: string): boolean => SHORT_COURSE_LIVE || onTestRoute(path);

// MODES OPEN AS YOU PLAY (owner, 2026-12-27: "plan how face down and ranked would be unlocked gradually ...
// Game should look very simple to start with"): logic/unlocks.ts. Test path only.
export const GRADUAL_MODES_LIVE = false;
export const gradualModesOnRoute = (path?: string): boolean => GRADUAL_MODES_LIVE || onTestRoute(path);

// RANKED (owner, 2026-12-27: "Yes, on test"): ranked/, docs/RANKED.md. Test path only; the server's half is
// live for both, because /test and the live page share one server.
export const RANKED_LIVE = false;
export const rankedOnRoute = (path?: string): boolean => RANKED_LIVE || onTestRoute(path);
