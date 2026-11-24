// THE FOREST & ASH SKIN (owner, 2026-11-13): the supplied Forest and Ash ground, the fruit-tree and
// volcano homes, five rock clusters and two gold frames, cut from the original sheets by
// scripts/build-forest-ash.py. Shared by the live board (`DefaultArtBoardView`) and the replay's
// canvas painter, so both place every picture identically.
//
// Placement: each sprite is upright (flat-top hex, points left and right, exactly the board's own
// tiles) and keeps its overhang: grass tips, the tree, the smoke and rock bumps reach past the hex.
// The hex stays the only hit area; the art never takes a tap.
//
// Variation (owner, 2026-11-14: "never have 2 same exact tiles next to each other"): every cell of
// the board gets one variant index, picked from a hash of its key, then nudged so no neighbour shares
// it. It depends only on the board's cells, never on what is on them, so a tile's picture never
// changes between renders, strengths, undo or replay.
import { allNeighbors, coordKey, parseKey } from '../../../src/engine/index.js';
import { BACKGROUND_NAMES, FOREST_ASH_GEOMETRY, GOLD_ATLAS_SIZE, GOLD_FRAME_HEX_BOXES, GOLD_LOOK_COUNT, GOLD_LOOKS_PER_DESIGN, GOLD_LOOK_ROTATIONS } from './forestAshData.js';
import type { ForestAshName, ForestAshSprite, SpillDir } from './forestAshData.js';
import { S, SQ3, hash } from './geom.js';
import { onTestRoute } from '../test-route.js';
import forest1 from '../assets/forest-ash/forest-01.webp?url';
import forest2 from '../assets/forest-ash/forest-02.webp?url';
import forest3 from '../assets/forest-ash/forest-03.webp?url';
import forest4 from '../assets/forest-ash/forest-04.webp?url';
import forest5 from '../assets/forest-ash/forest-05.webp?url';
import forest6 from '../assets/forest-ash/forest-06.webp?url';
import forest7 from '../assets/forest-ash/forest-07.webp?url';
import forest8 from '../assets/forest-ash/forest-08.webp?url';
import forest9 from '../assets/forest-ash/forest-09.webp?url';
import ash1 from '../assets/forest-ash/ash-01.webp?url';
import ash2 from '../assets/forest-ash/ash-02.webp?url';
import ash3 from '../assets/forest-ash/ash-03.webp?url';
import ash4 from '../assets/forest-ash/ash-04.webp?url';
import ash5 from '../assets/forest-ash/ash-05.webp?url';
import ash6 from '../assets/forest-ash/ash-06.webp?url';
import ash7 from '../assets/forest-ash/ash-07.webp?url';
import ash8 from '../assets/forest-ash/ash-08.webp?url';
import ash9 from '../assets/forest-ash/ash-09.webp?url';
import tree from '../assets/forest-ash/home-tree.webp?url';
import volcano from '../assets/forest-ash/home-volcano.webp?url';
import rock1 from '../assets/forest-ash/rock-01.webp?url';
import rock2 from '../assets/forest-ash/rock-02.webp?url';
import rock3 from '../assets/forest-ash/rock-03.webp?url';
import rock4 from '../assets/forest-ash/rock-04.webp?url';
import rock5 from '../assets/forest-ash/rock-05.webp?url';
import goldAtlas from '../assets/forest-ash/gold-frames.webp?url';
import planetAll from '../assets/forest-ash/planet-all.webp?url';
import water1 from '../assets/forest-ash/water-01.webp?url';
import water2 from '../assets/forest-ash/water-02.webp?url';
import water3 from '../assets/forest-ash/water-03.webp?url';
import water4 from '../assets/forest-ash/water-04.webp?url';
import water5 from '../assets/forest-ash/water-05.webp?url';
import water6 from '../assets/forest-ash/water-06.webp?url';
import water7 from '../assets/forest-ash/water-07.webp?url';
import water8 from '../assets/forest-ash/water-08.webp?url';
import water9 from '../assets/forest-ash/water-09.webp?url';
import toxic1 from '../assets/forest-ash/toxic-01.webp?url';
import toxic2 from '../assets/forest-ash/toxic-02.webp?url';
import toxic3 from '../assets/forest-ash/toxic-03.webp?url';
import toxic4 from '../assets/forest-ash/toxic-04.webp?url';
import toxic5 from '../assets/forest-ash/toxic-05.webp?url';
import toxic6 from '../assets/forest-ash/toxic-06.webp?url';
import toxic7 from '../assets/forest-ash/toxic-07.webp?url';
import toxic8 from '../assets/forest-ash/toxic-08.webp?url';
import toxic9 from '../assets/forest-ash/toxic-09.webp?url';
import kingdom1 from '../assets/forest-ash/kingdom-01.webp?url';
import kingdom2 from '../assets/forest-ash/kingdom-02.webp?url';
import kingdom3 from '../assets/forest-ash/kingdom-03.webp?url';
import kingdom4 from '../assets/forest-ash/kingdom-04.webp?url';
import kingdom5 from '../assets/forest-ash/kingdom-05.webp?url';
import kingdom6 from '../assets/forest-ash/kingdom-06.webp?url';
import kingdom7 from '../assets/forest-ash/kingdom-07.webp?url';
import kingdom8 from '../assets/forest-ash/kingdom-08.webp?url';
import kingdom9 from '../assets/forest-ash/kingdom-09.webp?url';
import dungeon1 from '../assets/forest-ash/dungeon-01.webp?url';
import dungeon2 from '../assets/forest-ash/dungeon-02.webp?url';
import dungeon3 from '../assets/forest-ash/dungeon-03.webp?url';
import dungeon4 from '../assets/forest-ash/dungeon-04.webp?url';
import dungeon5 from '../assets/forest-ash/dungeon-05.webp?url';
import dungeon6 from '../assets/forest-ash/dungeon-06.webp?url';
import dungeon7 from '../assets/forest-ash/dungeon-07.webp?url';
import dungeon8 from '../assets/forest-ash/dungeon-08.webp?url';
import dungeon9 from '../assets/forest-ash/dungeon-09.webp?url';
import keep from '../assets/forest-ash/home-keep.webp?url';
import fort from '../assets/forest-ash/home-fort.webp?url';
import planetAll6 from '../assets/forest-ash/planet-all-6.webp?url';
import whirlpool from '../assets/forest-ash/home-whirlpool.webp?url';
import reactor from '../assets/forest-ash/home-reactor.webp?url';
import bg_cocoa from '../assets/forest-ash/bg-cocoa.webp?url';
import bg_lichen from '../assets/forest-ash/bg-lichen.webp?url';
import bg_cinder from '../assets/forest-ash/bg-cinder.webp?url';
import bg_clay from '../assets/forest-ash/bg-clay.webp?url';
import bg_slate from '../assets/forest-ash/bg-slate.webp?url';
// The board's ground copies: the same paintings with the board's 40% colour strength BAKED IN
// (scripts/build-forest-ash.py, `--grounds`). The board draws these; the originals above stay for
// the world colour chips and the skin chooser, which show the saturated painting.
import bg_cocoa_ground from '../assets/forest-ash/bg-cocoa-ground.webp?url';
import bg_lichen_ground from '../assets/forest-ash/bg-lichen-ground.webp?url';
import bg_cinder_ground from '../assets/forest-ash/bg-cinder-ground.webp?url';
import bg_clay_ground from '../assets/forest-ash/bg-clay-ground.webp?url';
import bg_slate_ground from '../assets/forest-ash/bg-slate-ground.webp?url';

export type { SpillDir };
export type FaSprite = ForestAshSprite & { url: string; name: ForestAshName };

const sprite = (name: ForestAshName, url: string): FaSprite => ({ ...FOREST_ASH_GEOMETRY[name], url, name });

/** Nine Forest grounds (player 0's territory), nine Ash grounds (player 1's). */
export const FA_FOREST: readonly FaSprite[] = [forest1, forest2, forest3, forest4, forest5, forest6, forest7, forest8, forest9]
  .map((url, i) => sprite(`forest-0${i + 1}` as ForestAshName, url));
export const FA_ASH: readonly FaSprite[] = [ash1, ash2, ash3, ash4, ash5, ash6, ash7, ash8, ash9]
  .map((url, i) => sprite(`ash-0${i + 1}` as ForestAshName, url));
export const FA_HOMES: readonly [FaSprite, FaSprite] = [sprite('home-tree', tree), sprite('home-volcano', volcano)];
export const FA_ROCKS: readonly FaSprite[] = [rock1, rock2, rock3, rock4, rock5]
  .map((url, i) => sprite(`rock-0${i + 1}` as ForestAshName, url));
/** Both gold frames in one atlas, and the hex's exact box inside it for each. */
export const FA_GOLD_ATLAS = goldAtlas;
export const FA_GOLD_ATLAS_SIZE = GOLD_ATLAS_SIZE;
export const FA_GOLD_BOXES = GOLD_FRAME_HEX_BOXES;

/**
 * THE TERRITORY SETS (owner, 2026-11-14: Water and Toxic join Forest and Ash). Each is nine plain
 * grounds and a home. The board shows one set per side: Forest (you) against Ash by default; on
 * /test/ the planet's colour menu can swap either side (ui/skinChoice.ts).
 */
// Kingdom and Dungeon (owner, 2026-11-24): two pixel-art sets, the castle as each home. /test only,
// like every skin (ui/skinChoice.ts); live keeps its four-set planet atlas (faPlanetAllUrl).
export const TERRITORY_IDS = ['forest', 'ash', 'water', 'toxic', 'kingdom', 'dungeon'] as const;
export type TerritoryId = (typeof TERRITORY_IDS)[number];
const set = (id: string, urls: string[], home: string, homeUrl: string) => ({
  tiles: urls.map((url, i) => sprite(`${id}-0${i + 1}` as ForestAshName, url)),
  home: sprite(home as ForestAshName, homeUrl),
});
export const TERRITORIES: Record<TerritoryId, { tiles: readonly FaSprite[]; home: FaSprite }> = {
  forest: { tiles: FA_FOREST, home: FA_HOMES[0] },
  ash: { tiles: FA_ASH, home: FA_HOMES[1] },
  water: set('water', [water1, water2, water3, water4, water5, water6, water7, water8, water9], 'home-whirlpool', whirlpool),
  toxic: set('toxic', [toxic1, toxic2, toxic3, toxic4, toxic5, toxic6, toxic7, toxic8, toxic9], 'home-reactor', reactor),
  kingdom: set('kingdom', [kingdom1, kingdom2, kingdom3, kingdom4, kingdom5, kingdom6, kingdom7, kingdom8, kingdom9], 'home-keep', keep),
  dungeon: set('dungeon', [dungeon1, dungeon2, dungeon3, dungeon4, dungeon5, dungeon6, dungeon7, dungeon8, dungeon9], 'home-fort', fort),
};

/** Every picture one territory set draws: the nine grounds and its home. */
export const faSetUrls = (id: TerritoryId): readonly string[] => [...TERRITORIES[id].tiles.map((s) => s.url), TERRITORIES[id].home.url];

/** The colour under each set's art (it shows only at a sprite's softened corners). */
export const TERRITORY_BASE_COLOUR: Record<TerritoryId, string> = { forest: '#315321', ash: '#302c2c', water: '#173a52', toxic: '#2b2a1c', kingdom: '#3b4f1d', dungeon: '#3a2219' };
export const faBaseColour = (owner: 0 | 1) => TERRITORY_BASE_COLOUR[sides[owner]];

/**
 * The planet's tile atlas, uploaded once when the shared Planet opens. Live: the four sets in one
 * 1024 px texture (2 x 2), unchanged. /test: all six in a 2048 x 1024 texture (4 x 2), so Kingdom and
 * Dungeon can be worn on the planet; sphere/renderer.ts reads the grid from the image's size.
 */
export const faPlanetAllUrl = (path?: string): string => (onTestRoute(path) ? planetAll6 : planetAll);

/** The two sides on the board: [player 0's set, player 1's set]. */
let sides: [TerritoryId, TerritoryId] = ['forest', 'ash'];
export const faSides = (): readonly [TerritoryId, TerritoryId] => sides;
export const setFaSides = (mine: TerritoryId, theirs: TerritoryId) => { sides = [mine, theirs]; };

/**
 * BOARD BACKGROUNDS (owner, 2026-11-14): painted boards whose hexes sit on the cells. 'classic' is
 * the ground the board had before (a tiled texture). Slate is the quiet default the owner chose
 * (there is no grey source picture); ui/defaultArtBoard.ts shows it at 85% opacity and 40% colour.
 *
 * TWO FILES PER BACKGROUND, and the difference matters (2026-11-15):
 *   url        the painting, fully saturated. The world colour chips and the skin chooser show it.
 *   groundUrl  the same painting with the board's 40% colour strength baked in. The BOARD draws
 *              this. It used to draw `url` through a per-cell `feColorMatrix`, which on WebKit cost
 *              37 full-board filter surfaces and the game its frame rate (see defaultArtBoard.ts).
 * 'classic' has neither: it is a tiled texture, drawn from its own picture.
 */
export type BackgroundId = 'classic' | (typeof BACKGROUND_NAMES)[number];
const BG_URLS: Record<(typeof BACKGROUND_NAMES)[number], string> = { cocoa: bg_cocoa, lichen: bg_lichen, cinder: bg_cinder, clay: bg_clay, slate: bg_slate };
const BG_GROUND_URLS: Record<(typeof BACKGROUND_NAMES)[number], string> = {
  cocoa: bg_cocoa_ground, lichen: bg_lichen_ground, cinder: bg_cinder_ground, clay: bg_clay_ground, slate: bg_slate_ground,
};
export const BACKGROUNDS: readonly { id: BackgroundId; url: string | null; groundUrl: string | null }[] = [
  { id: 'classic', url: null, groundUrl: null },
  ...BACKGROUND_NAMES.map((id) => ({ id, url: BG_URLS[id], groundUrl: BG_GROUND_URLS[id] })),
];
let background: BackgroundId = 'slate';
export const faBackground = () => background;
export const setFaBackground = (id: BackgroundId) => { background = id; };
export const faBackgroundUrl = (): string | null => BACKGROUNDS.find((b) => b.id === background)?.url ?? null;
/**
 * The picture the BOARD paints for the current background (its colour strength already in the
 * pixels). Null for 'classic', whose ground is the tiled texture in defaultArtBoard.ts.
 */
export const faGroundUrl = (): string | null => BACKGROUNDS.find((b) => b.id === background)?.groundUrl ?? null;

/** The pictures the default board draws (the preload list). Other sets load when chosen. */
export const FA_ALL_URLS: readonly string[] = [
  ...FA_FOREST.map((s) => s.url), ...FA_ASH.map((s) => s.url), ...FA_HOMES.map((s) => s.url),
  ...FA_ROCKS.map((s) => s.url), FA_GOLD_ATLAS,
];

const order = (keys: Iterable<string>) => [...keys].map((key) => ({ key, c: parseKey(key) }))
  .sort((a, b) => a.c.r - b.c.r || a.c.q - b.c.q);

/**
 * One variant per cell, `count` choices, no two neighbours alike (whenever `count` > 3, which the
 * scan order guarantees: at most three neighbours are placed before a cell). Each cell takes the
 * first variant in its own hash-shuffled preference list that no placed neighbour uses.
 */
export const variantOrder = (key: string, salt: string, count: number): number[] =>
  Array.from({ length: count }, (_, i) => i).sort((a, b) => hash(`${key}:${salt}:${a}`) - hash(`${key}:${salt}:${b}`));

/**
 * A SEEDED STREAM, NOT A SORT (the six skins' weighted Voxel family needs this; owner's design
 * proposal, docs/SKINS-PROPOSAL.md §02). `variantOrder` sorts by `hash(key:salt:slot)`, and each
 * comparison hashes strings that differ only in their LAST character. FNV-1a returns correlated
 * values for such strings, so with nine slots the first preference is up to 8x more likely to be
 * one index than another (measured: chi2 606 on 8 df). Nine equally valid grass arts do not care.
 * A 3 : 1 weighting cannot survive a skewed source of randomness, so the weighted pick takes its
 * order from a uniform stream instead: FNV-1a of the cell key once, then mulberry32.
 */
const fnv1a32 = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** mulberry32: 32-bit seeded PRNG. Pure, fast, no clock and no `Math.random`. */
const stream = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t ^= (t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * ONE WEIGHT PER VOXEL GROUND, in variant-id order. Plain ground (v0) first, then dune, scrub and
 * trail at 2, then the ten features at 1: a bag of 19. Plain ground therefore appears three times
 * as often as any single feature BY WEIGHT (and about 3.3x measured, because feature repulsion
 * occasionally hands a cell back to ground).
 */
export const VOXEL_GROUND_WEIGHT: readonly number[] = Object.freeze([3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);

/**
 * Weighted, neighbour-aware variant pick. Pure in (keys, salt, weights): the same board always
 * resolves to the same art, and two neighbouring cells never share a FEATURE.
 *
 * TWO DELIBERATE DEPARTURES FROM `assignVariants`, both needed for weighting to mean anything:
 *   1. the "no two neighbours alike" rule now covers FEATURES only. Applied to ground it would
 *      forbid exactly the repetition that makes ground read as ground, and would silently undo the
 *      weights. A weight equal to the smallest weight in `weights` marks a feature.
 *   2. the preference order is a shuffled bag from a seeded stream, never a hash sort (see above).
 * `assignVariants` itself is untouched, so Forest/Ash and every board already shipping is the same.
 */
export const assignWeightedVariants = (keys: Iterable<string>, salt: string, weights: readonly number[]): Map<string, number> => {
  const out = new Map<string, number>();
  const low = Math.min(...weights);
  const bag: number[] = [];
  weights.forEach((w, i) => { for (let n = 0; n < w; n++) bag.push(i); });
  for (const { key, c } of order(keys)) {
    const taken = new Set<number>();
    for (const n of allNeighbors(c)) {
      const v = out.get(coordKey(n));
      if (v !== undefined) taken.add(v);
    }
    // One stream per cell, seeded from the cell's own key: no shared state between cells.
    const rnd = stream(fnv1a32(`${key}:${salt}`));
    const order_ = [...bag];
    for (let i = order_.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = order_[i]!; order_[i] = order_[j]!; order_[j] = t;
    }
    out.set(key, order_.find((v) => !(weights[v] === low && taken.has(v))) ?? order_[0]!);
  }
  return out;
};

export const assignVariants = (keys: Iterable<string>, salt: string, count: number): Map<string, number> => {
  const out = new Map<string, number>();
  for (const { key, c } of order(keys)) {
    const taken = new Set<number>();
    for (const n of allNeighbors(c)) {
      const v = out.get(coordKey(n));
      if (v !== undefined) taken.add(v);
    }
    const prefs = variantOrder(key, salt, count);
    out.set(key, prefs.find((v) => !taken.has(v)) ?? prefs[0]!);
  }
  return out;
};

/**
 * KINGDOM AND DUNGEON WEIGHTS (owner, 2026-11-24: "the first 4 tiles on top of each are the empty one -
 * should be used more often then the detailed one at the bottom. no 2 tiles the same next to each
 * other"). The four plain grounds weigh 3, the five detailed tiles 1, and unlike
 * `assignWeightedVariants` NO neighbour may share ANY picture: nine choices, six neighbours, so one
 * is always free.
 */
export const PLAIN_FIRST_WEIGHT: readonly number[] = Object.freeze([3, 3, 3, 3, 1, 1, 1, 1, 1]);
export const assignWeightedDistinct = (keys: Iterable<string>, salt: string, weights: readonly number[]): Map<string, number> => {
  const out = new Map<string, number>();
  const bag: number[] = [];
  weights.forEach((w, i) => { for (let n = 0; n < w; n++) bag.push(i); });
  for (const { key, c } of order(keys)) {
    const taken = new Set<number>();
    for (const n of allNeighbors(c)) {
      const v = out.get(coordKey(n));
      if (v !== undefined) taken.add(v);
    }
    const rnd = stream(fnv1a32(`${key}:${salt}`));
    const prefs = [...bag];
    for (let i = prefs.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = prefs[i]!; prefs[i] = prefs[j]!; prefs[j] = t;
    }
    out.set(key, prefs.find((v) => !taken.has(v)) ?? weights.findIndex((_, v) => !taken.has(v)));
  }
  return out;
};
const PLAIN_FIRST_SETS: ReadonlySet<string> = new Set(['kingdom', 'dungeon']);

/** The variants for a board's cells: ground tiles (nine), the plain-first pick, and rocks (five). */
export type FaVariants = { tile: Map<string, number>; rock: Map<string, number>; plain?: Map<string, number> };
export const faVariants = (keys: Iterable<string>): FaVariants => {
  const all = [...keys];
  return {
    tile: assignVariants(all, 'fa-tile', 9),
    rock: assignVariants(all, 'fa-rock', FA_ROCKS.length),
    plain: assignWeightedDistinct(all, 'fa-plain', PLAIN_FIRST_WEIGHT),
  };
};

/** The picture for a tile: its home, or its owner's ground in the cell's variant. */
export const faTileSprite = (v: FaVariants, key: string, owner: 0 | 1, root: boolean): FaSprite => {
  const t = TERRITORIES[sides[owner]];
  if (root) return t.home;
  const pick = PLAIN_FIRST_SETS.has(sides[owner]) && v.plain ? v.plain.get(key) : v.tile.get(key);
  return t.tiles[pick ?? 0]!;
};
export const faRockSprite = (v: FaVariants, key: string): FaSprite => FA_ROCKS[v.rock.get(key) ?? 0]!;

/**
 * THE GOLD FRAME'S LOOK (owner, 2026-11-14: "make sure we use both gold tile frames - both design
 * randonly assign, when possible not 2 the same next to each other", and later the same day "cheaply
 * use rotation for the gold tiles - so they can be mirrored or upside down - for variety").
 *
 * A look is (design, rotation, mirror): one of the atlas's two frames, turned by a multiple of 60
 * degrees, and optionally reflected. A hexagon maps onto itself at every 60-degree turn and about
 * its own axis, so all 2 x 6 x 2 = 24 looks are the SAME crop shown a different way: no extra art,
 * no size change, one `transform`. The supplied frames are lit from one side, so a turned or
 * mirrored frame genuinely looks different.
 *
 * The look is chosen per BOARD, never per key: a look picked from one key alone would ignore the
 * hexes around it, and the live board, the replay canvas and the poster would then disagree about
 * the same hex. This is the ONE resolver all three build from the board's own gold keys.
 */
export type GoldLook = { design: number; rotation: number; mirror: 0 | 1 };
export { GOLD_LOOK_ROTATIONS, GOLD_LOOKS_PER_DESIGN, GOLD_LOOK_COUNT };
const GOLD_LOOK_SALT = 'fa-gold-look';

/** A look as one number, so the neighbour-aware pass compares the WHOLE look, not just the design. */
export const goldLookId = (look: GoldLook): number =>
  look.design + FA_GOLD_BOXES.length * (look.mirror + 2 * look.rotation);

export const goldLookOfId = (id: number): GoldLook => ({
  design: id % FA_GOLD_BOXES.length,
  mirror: (Math.floor(id / FA_GOLD_BOXES.length) % 2) as 0 | 1,
  rotation: Math.floor(id / (FA_GOLD_BOXES.length * 2)),
});

/**
 * One look per bonus hex, from the board's own gold keys, scanned in coordinate order (r, then q).
 * Each hex takes the first look in its own hash-shuffled list that no already-placed gold neighbour
 * wears. The order is a property of the KEYS, so the live board (which lists them in screen rows) and
 * the replay (which lists them in board order) still walk the same sequence and agree key for key.
 *
 * With 12 looks per design a hex has at most six neighbours, so a free look always exists: no two
 * touching gold hexes ever share a look, on any board (a triangle, impossible with two designs,
 * is trivial with 24). Rotation is what makes that possible without repeating a design.
 *
 * The only thing the greedy pass can still get wrong for the owner is a board that happens to wear
 * design 0 everywhere. Then one hex is moved to the other design, taking the first look of that
 * design its own list offers that no neighbour already wears — so the board still shows both
 * frames, and the move can only remove clashes (it never shares a look with a neighbour).
 */
export const faGoldLooks = (keys: Iterable<string>): Map<string, GoldLook> => {
  const ids = assignVariants(keys, GOLD_LOOK_SALT, GOLD_LOOK_COUNT);
  const values = [...ids.values()];
  const designOf = (id: number) => id % FA_GOLD_BOXES.length;
  if (values.length > 1 && values.every((id) => designOf(id) === designOf(values[0]!))) {
    for (const { key, c } of order(ids.keys())) {
      const taken = new Set<number>();
      for (const n of allNeighbors(c)) {
        const v = ids.get(coordKey(n));
        if (v !== undefined) taken.add(v);
      }
      const other = variantOrder(key, GOLD_LOOK_SALT, GOLD_LOOK_COUNT)
        .find((id) => designOf(id) !== designOf(values[0]!) && !taken.has(id));
      if (other !== undefined) { ids.set(key, other); break; }
    }
  }
  const out = new Map<string, GoldLook>();
  for (const [key, id] of ids) out.set(key, goldLookOfId(id));
  return out;
};

/**
 * The screen offset (in hex radii) from a cell's centre to the neighbour in each direction. The
 * board turns only in 60-degree steps of the flat family, so screen up stays a hex's top side.
 */
const DIR_OFFSET: Record<SpillDir, readonly [number, number]> = {
  n: [0, -SQ3], s: [0, SQ3], ne: [1.5, -SQ3 / 2], nw: [-1.5, -SQ3 / 2], se: [1.5, SQ3 / 2], sw: [-1.5, SQ3 / 2],
};

/** The neighbour of `key` lying in screen direction `dir`, or null (off the lattice's six). */
export const neighbourToward = (key: string, dir: SpillDir, centre: (key: string) => { x: number; y: number }): string | null => {
  const p = centre(key);
  const [dx, dy] = DIR_OFFSET[dir];
  let best: string | null = null;
  let bestD = Infinity;
  for (const n of allNeighbors(parseKey(key))) {
    const k = coordKey(n);
    const q = centre(k);
    const d = Math.hypot(q.x - p.x - dx * S, q.y - p.y - dy * S);
    if (d < bestD) { bestD = d; best = k; }
  }
  return bestD < S * 0.6 ? best : null;
};
