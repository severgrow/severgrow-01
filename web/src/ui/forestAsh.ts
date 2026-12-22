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
import { skinsOnRoute } from '../test-route.js';
import { sharpOr } from './sharp-art.js';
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
import cap1 from '../assets/forest-ash/cap-01.webp?url';
import cap2 from '../assets/forest-ash/cap-02.webp?url';
import cap3 from '../assets/forest-ash/cap-03.webp?url';
import cap4 from '../assets/forest-ash/cap-04.webp?url';
import cap5 from '../assets/forest-ash/cap-05.webp?url';
import cap6 from '../assets/forest-ash/cap-06.webp?url';
import cap7 from '../assets/forest-ash/cap-07.webp?url';
import cap8 from '../assets/forest-ash/cap-08.webp?url';
import cap9 from '../assets/forest-ash/cap-09.webp?url';
import dune1 from '../assets/forest-ash/dune-01.webp?url';
import dune2 from '../assets/forest-ash/dune-02.webp?url';
import dune3 from '../assets/forest-ash/dune-03.webp?url';
import dune4 from '../assets/forest-ash/dune-04.webp?url';
import dune5 from '../assets/forest-ash/dune-05.webp?url';
import dune6 from '../assets/forest-ash/dune-06.webp?url';
import dune7 from '../assets/forest-ash/dune-07.webp?url';
import dune8 from '../assets/forest-ash/dune-08.webp?url';
import dune9 from '../assets/forest-ash/dune-09.webp?url';
import sakura1 from '../assets/forest-ash/sakura-01.webp?url';
import sakura2 from '../assets/forest-ash/sakura-02.webp?url';
import sakura3 from '../assets/forest-ash/sakura-03.webp?url';
import sakura4 from '../assets/forest-ash/sakura-04.webp?url';
import sakura5 from '../assets/forest-ash/sakura-05.webp?url';
import sakura6 from '../assets/forest-ash/sakura-06.webp?url';
import sakura7 from '../assets/forest-ash/sakura-07.webp?url';
import sakura8 from '../assets/forest-ash/sakura-08.webp?url';
import sakura9 from '../assets/forest-ash/sakura-09.webp?url';
import void1 from '../assets/forest-ash/void-01.webp?url';
import void2 from '../assets/forest-ash/void-02.webp?url';
import void3 from '../assets/forest-ash/void-03.webp?url';
import void4 from '../assets/forest-ash/void-04.webp?url';
import void5 from '../assets/forest-ash/void-05.webp?url';
import void6 from '../assets/forest-ash/void-06.webp?url';
import void7 from '../assets/forest-ash/void-07.webp?url';
import void8 from '../assets/forest-ash/void-08.webp?url';
import void9 from '../assets/forest-ash/void-09.webp?url';
import home_cap from '../assets/forest-ash/home-cap.webp?url';
import home_dune from '../assets/forest-ash/home-dune.webp?url';
import home_sakura from '../assets/forest-ash/home-sakura.webp?url';
import home_void from '../assets/forest-ash/home-void.webp?url';
import planetAll8 from '../assets/forest-ash/planet-all-8.webp?url';
import planetSpill8 from '../assets/forest-ash/planet-spill-8.webp?url';
import { PLANET_SPILL_BOX, PLANET_SPILL_GRID, PLANET_SPILL_SLOTS } from './planetSpillData.js';
import planetHomes8 from '../assets/forest-ash/planet-homes-8.webp?url';
import { PLANET_HOME_BOX, PLANET_HOME_GRID } from './planetHomeData.js';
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

import { DEPTH_ON } from './depth/pieces.js';
import { landPlace, landTiles } from './depth/land.js';

export type { SpillDir };
export type FaSprite = ForestAshSprite & { url: string; name: ForestAshName };

// On a big, dense screen each picture is its sharp twin (ui/sharp-art.ts): same placement, 1.5x pixels.
const sprite = (name: ForestAshName, url: string): FaSprite => ({ ...FOREST_ASH_GEOMETRY[name], url: sharpOr(name, url), name });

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
 * THE TERRITORY SETS. Each is nine plain grounds and a home. The board shows one set per side:
 * Forest ("Garden") against Ash ("Volcano") by default; the Skins pane can swap them
 * (ui/skinChoice.ts). Owner, 2026-11-14: Water ("Ocean") and Toxic. Owner, 2026-12-03: Cap, Dune,
 * Sakura and Void, painted on a dark ground, whose ordinary tiles may rise over the cell above (the
 * mushrooms, the sand plume, the blossoms, the nebula) and are traced like the homes; Kingdom and
 * Dungeon removed. Skins are live since 0.9 (owner, 2026-12-08; ui/skinChoice.ts).
 */
export const TERRITORY_IDS = ['forest', 'ash', 'water', 'toxic', 'cap', 'dune', 'sakura', 'void'] as const;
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
  cap: set('cap', [cap1, cap2, cap3, cap4, cap5, cap6, cap7, cap8, cap9], 'home-cap', home_cap),
  dune: set('dune', [dune1, dune2, dune3, dune4, dune5, dune6, dune7, dune8, dune9], 'home-dune', home_dune),
  sakura: set('sakura', [sakura1, sakura2, sakura3, sakura4, sakura5, sakura6, sakura7, sakura8, sakura9], 'home-sakura', home_sakura),
  void: set('void', [void1, void2, void3, void4, void5, void6, void7, void8, void9], 'home-void', home_void),
};

/**
 * With depth (/test only) a skin's grounds are one continuous painting, cut into the same nine tiles
 * (ui/depth/land.ts). What a tile reaches over its edge is what its painted original does.
 */
const LAND: Record<TerritoryId, readonly FaSprite[]> | null = DEPTH_ON
  ? Object.fromEntries(TERRITORY_IDS.map((id) => [id, landTiles(id).map(({ of, ...at }) => ({ ...TERRITORIES[id].tiles[of - 1]!, ...at }))])) as unknown as Record<TerritoryId, readonly FaSprite[]>
  : null;
const groundsOf = (id: TerritoryId): readonly FaSprite[] => LAND?.[id] ?? TERRITORIES[id].tiles;

/** Every picture one territory set draws: the nine grounds and its home. */
export const faSetUrls = (id: TerritoryId): readonly string[] => [...groundsOf(id).map((s) => s.url), TERRITORIES[id].home.url];

/**
 * The colour under each set's art: it shows at a sprite's softened corners, under a picture still
 * loading, and (the dark sets) where the cut left a pixel of an edge see-through rather than black.
 * The dark sets' values are each set's own mean edge colour.
 */
export const TERRITORY_BASE_COLOUR: Record<TerritoryId, string> = {
  forest: '#315321', ash: '#302c2c', water: '#173a52', toxic: '#2b2a1c',
  cap: '#1e4a43', dune: '#c47a35', sakura: '#9a3a52', void: '#2a1650',
};
/** A board passes the pair it was set up with (ui/defaultArtBoard.ts), so it never mixes two choices. */
export const faBaseColour = (owner: 0 | 1, pair: readonly [TerritoryId, TerritoryId] = sides) => TERRITORY_BASE_COLOUR[pair[owner]];

/**
 * The planet's tile atlas, uploaded once when the shared Planet opens: all eight sets in a
 * 2048 x 1024 texture (4 x 2), on the live address and /test alike since skins went live (owner,
 * 2026-12-08). Where skins are off (web/src/test-route.ts) it is the four first sets in one 1024 px
 * texture (2 x 2); sphere/renderer.ts reads the grid from the image's size.
 */
export const faPlanetAllUrl = (path?: string): string => (skinsOnRoute(path) ? planetAll8 : planetAll);

/**
 * THE PLANET'S OVERHANG (owner, 2026-12-03: "try to respect the tiles spills even on the planet"),
 * wherever skins are on: the atlas of each overhanging ground tile's art outside its hex, and which
 * slot each set's picture wears (`table[set * 9 + picture]`, -1 for none, in TERRITORY_IDS order,
 * which is the planet's set order). Null where skins are off (web/src/test-route.ts).
 */
export const faPlanetSpill = (path?: string) => {
  if (!skinsOnRoute(path)) return null;
  const table = TERRITORY_IDS.flatMap((set) => Array.from({ length: 9 }, (_, i) => PLANET_SPILL_SLOTS[`${set}-0${i + 1}`] ?? -1));
  return { url: planetSpill8, table, box: PLANET_SPILL_BOX, grid: PLANET_SPILL_GRID };
};

/**
 * THE PLANET'S HOMES (owner, 2026-12-03), wherever skins are on: each set's home picture, one slot
 * per set in TERRITORY_IDS order, laid on each skinned player's home tile. Null where skins are off.
 */
export const faPlanetHomes = (path?: string) =>
  skinsOnRoute(path) ? { url: planetHomes8, box: PLANET_HOME_BOX, grid: PLANET_HOME_GRID } : null;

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
  ...BACKGROUND_NAMES.map((id) => ({ id, url: BG_URLS[id], groundUrl: sharpOr(`bg-${id}-ground`, BG_GROUND_URLS[id]) })),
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
  ...groundsOf('forest').map((s) => s.url), ...groundsOf('ash').map((s) => s.url), ...FA_HOMES.map((s) => s.url),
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

/** The variants for a board's cells: ground tiles (nine, no two neighbours alike) and rocks (five). */
export type FaVariants = { tile: Map<string, number>; rock: Map<string, number> };
export const faVariants = (keys: Iterable<string>): FaVariants => {
  const all = [...keys];
  return {
    tile: assignVariants(all, 'fa-tile', 9),
    rock: assignVariants(all, 'fa-rock', FA_ROCKS.length),
  };
};

/**
 * How much of the hex a rock's own picture may use.
 *
 * A rock is cut with its bumps reaching past its hex: its pictures are ~62 x 59 board units where a
 * hex is 60 x 51.96. Drawn at the cell's own scale (0.95 before this) a rock therefore hung over the
 * cells above and below it — a grass-coloured lump sitting on a neighbour's number stone, and a hard
 * edge across a neighbour's gold rim (owner, 2026-11-14: "there is random thing above the 9 stone on
 * grass tile"). 0.88 is the largest uniform scale that puts the tallest rock picture inside the hex
 * box (51.96 / 59.06 = 0.88): the cluster still reads as one piece lying on its own tile, with the
 * slight overhang a physical object has, and never reaches a neighbour. The gold rim's box is the
 * same hex (`S * 2.02`), so the two cannot drift apart.
 */
export const ROCK_ART_SCALE = 0.88;

/** The picture for a tile: its home, or its owner's ground in the cell's variant. */
export const faTileSprite = (v: FaVariants, key: string, owner: 0 | 1, root: boolean, pair: readonly [TerritoryId, TerritoryId] = sides): FaSprite => {
  const t = TERRITORIES[pair[owner]];
  if (root) return t.home;
  if (LAND) return LAND[pair[owner]][landPlace(key)]!;
  return t.tiles[v.tile.get(key) ?? 0]!;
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
