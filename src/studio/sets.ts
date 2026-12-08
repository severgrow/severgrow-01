// CONTENT STUDIO — THE SETS A CLIP SHOWS OFF (pure).
//
// Owner, 2026-12-06 (clip idea 4, "show off the new skins"). In a clip you were always Garden and
// only the opponent's set changed (owner, 2026-12-03). With "New sets" on, every third clip of a
// series has YOU wear a set a player earns by playing the campaign, in turn, and its end card's
// foot says at which level it is theirs. Only earned sets: a set that is sold has no price yet
// ("Coming soon" in the game), so a clip has nothing true to say about how to get it.
//
// The ids, names and levels are the game's own (web/src/ui/skin-ids.ts: EARNED_SKIN_LEVEL,
// SKIN_NAMES); this folder cannot import the game's page code, so web/tests/studio-route.test.ts
// holds this table to that one.

/** The sets a clip can dress you in, in the order a series shows them. */
export const EARNED_SETS = Object.freeze([
  Object.freeze({ id: 'dune', name: 'Dune', level: 30 }),
  Object.freeze({ id: 'water', name: 'Ocean', level: 60 }),
  Object.freeze({ id: 'void', name: 'Void', level: 100 }),
] as const);
export type ClipSet = (typeof EARNED_SETS)[number]['id'];

export const isClipSet = (value: unknown): value is ClipSet => EARNED_SETS.some((s) => s.id === value);

/**
 * ARE THE SETS LIVE IN THE GAME? The page's "New sets" box starts from this. YES since the 0.9
 * release (owner, 2026-12-08: skins go live at futasaku.com). It was `false` while the skins were on
 * futasaku.com/test/ only: a clip must not promise a new player something the game does not give.
 * If skins are ever taken back off live (web/src/test-route.ts SKINS_LIVE), set this back too.
 */
export const SETS_LIVE = true;

/** One clip in this many wears an earned set; the others stay Garden, the look of the game. */
export const SET_EVERY = 3;

/** The set you wear in clip `number` of its series (`null`: Garden). */
export const clipSet = (number: number): ClipSet | null =>
  number > 0 && number % SET_EVERY === 0 ? EARNED_SETS[(number / SET_EVERY - 1) % EARNED_SETS.length]!.id : null;

/**
 * The end card's foot for a clip that shows `set`, in place of "OPEN BETA · SIGN UP NOW": in the
 * menu's face (`name`, the menu's own middle dot) and in the display's dots (`led`) for the loop's
 * compact card. "Level 30" is how the game's own picker says it.
 */
export const setFoot = (set: ClipSet): { name: string; led: string } => {
  const s = EARNED_SETS.find((x) => x.id === set)!;
  const words = `UNLOCK ${s.name.toUpperCase()}`;
  return { name: `${words} · LEVEL ${s.level}`, led: `${words} • LEVEL ${s.level}` };
};
