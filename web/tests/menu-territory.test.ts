// The Territory menu entry's two read-outs (owner brief, 2026-10-20).
//
// "work on TERRITORY button in menu and on side of it inside it show n seeds on one side and n
//  tiles on the other one - showing how much seeds and tiles on territory current player have"
//
// These tests pin THREE things a later edit could quietly break, without measuring a browser:
//   1. the NUMBERS are the server's wallet and the player's OWN cells (never every filled tile);
//   2. the PAIR is all-or-nothing, so the entry can never show one side, a made-up 0, or a number
//      that belongs to a previous identity;
//   3. the MARKUP/CSS keep the label centred with both read-outs hidden, and the menu-show read is
//      a single wallet + single map fetch (no poll, no per-render request).
// The live DOM was measured by the retired browser suite `menu-territory` (real values, failure states, symmetry).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorldMapPayload } from '../../server/src/protocol.js';
import type { SeedWallet } from '../../server/src/seeds/types.js';
import { MENU, ONLINE } from '../../src/strings.js';
import { seedBalanceLabel } from '../src/online/seed-icon.js';
import { installTerritoryCountUI, territoryCounts, type TerritoryCounts } from '../src/online/menu-territory.js';
import { cachedTerritory, rememberTerritory, settledTerritory } from '../src/online/territory-cache.js';
import { CHALLENGE } from '../src/online/challenge-copy.js';
import { EASE, MOTION } from '../src/logic/motion.js';
import { makeEl, type FakeEl } from './helpers/fake-dom.js';
import { mainSource as mainSourceText } from './helpers/main-source.js';
import { worldViewSource } from './helpers/world-source.js';
import { lobbyUiSource } from './helpers/lobby-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../index.html');
const mainSource = mainSourceText();
const lobbySource = lobbyUiSource();
const moduleSource = read('../src/online/menu-territory.ts');
const worldSource = worldViewSource();
const stringsSource = read('../../src/strings.ts');
const styleCss = styleSource();

/** A part of the entry that records each settle it is asked to play. */
type Part = FakeEl & { settles: { frames: unknown; opts: unknown }[] };
/**
 * The Territory entry as index.html ships it (both read-outs hidden), wired by the real module.
 * `reduce`: the game's own Reduce motion switch; `systemReduce`: the device's setting.
 */
const entry = (o: { reduce?: boolean; systemReduce?: boolean } = {}) => {
  const root = makeEl('html');
  if (o.reduce) root.classList.add('reduce-motion');
  const part = (tag: string, id: string): Part => {
    const el = makeEl(tag) as Part;
    el.id = id;
    el.settles = [];
    (el as unknown as { animate: unknown }).animate = (frames: unknown, opts: unknown) => { el.settles.push({ frames, opts }); return {}; };
    return el;
  };
  const parts = {
    button: part('button', 'menu-world'),
    seeds: part('span', 'menu-world-seeds'),
    tiles: part('span', 'menu-world-tiles'),
    seedsValue: part('span', 'menu-world-seeds-value'),
    tilesValue: part('span', 'menu-world-tiles-value'),
    seedsIcon: part('span', 'menu-world-seeds-icon'),
    waiting: part('span', 'menu-world-waiting'),
  };
  parts.seeds.hidden = parts.tiles.hidden = parts.waiting.hidden = true;
  const doc = {
    documentElement: root,
    createElementNS: (_ns: string, tag: string) => makeEl(tag),
    getElementById: (id: string) => Object.values(parts).find((el) => el.id === id) ?? null,
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: !!o.systemReduce && query === '(prefers-reduced-motion: reduce)' }));
  const ui = installTerritoryCountUI(doc as unknown as Document);
  const settled = () => Object.entries(parts).filter(([, el]) => el.settles.length > 0).map(([name]) => name);
  const forget = () => { for (const el of Object.values(parts)) el.settles.length = 0; };
  return { ...parts, ui, settled, forget };
};
const counts = (seeds: number, tiles: number, waiting = 0): TerritoryCounts => ({ seeds, tiles, cells: 183, waiting });
afterEach(() => { vi.unstubAllGlobals(); });

const menuSection = html.slice(html.indexOf('<section id="menu"'), html.indexOf('</section>', html.indexOf('<section id="menu"')));

const wallet = (balance: number): SeedWallet => ({
  balance,
  lifetimeEarned: Math.max(0, balance),
  lifetimeSpent: 0,
  worldInvitationSeen: true,
});

type World = WorldMapPayload['world'];
const world = (owners: { cellId: string; ownerId: string }[]): World => ({
  version: 1,
  revision: 7,
  cost: 100,
  // A challenge is its own purchase (owner, 2026-10-24): 50, not a tile's 100.
  challengeStake: 50,
  cells: [
    { id: '0,0', q: 0, r: 0 },
    { id: '1,0', q: 1, r: 0 },
  ],
  claims: owners.map((claim, index) => ({
    cellId: claim.cellId,
    ownerId: claim.ownerId,
    ownerName: null,
    ownerLevel: null,
    ownerTag: String(index),
    colour: 'hsl(200 34% 49%)',
    claimedAt: 0,
  })),
});

describe('the two read-outs show the server wallet and the player’s OWN tiles', () => {
  it('reads Seeds from the wallet balance exactly (no rounding of a real balance)', () => {
    expect(territoryCounts(wallet(128), world([]), 'me')).toEqual({ seeds: 128, tiles: 0, cells: 2, waiting: 0 });
    expect(territoryCounts(wallet(0), world([]), 'me')).toEqual({ seeds: 0, tiles: 0, cells: 2, waiting: 0 });
  });

  it('counts only claims owned by this player, never every filled tile', () => {
    const map = world([
      { cellId: 'a', ownerId: 'me' },
      { cellId: 'b', ownerId: 'someone-else' },
      { cellId: 'c', ownerId: 'me' },
      { cellId: 'd', ownerId: 'someone-else' },
    ]);
    expect(territoryCounts(wallet(40), map, 'me')).toEqual({ seeds: 40, tiles: 2, cells: 2, waiting: 0 });
    // The same map seen by the other player is THEIR two tiles, not the world's four.
    expect(territoryCounts(wallet(10), map, 'someone-else')).toEqual({ seeds: 10, tiles: 2, cells: 2, waiting: 0 });
  });

  it('counts a cell once, matching the view’s `own` set (a repeated claim cannot inflate it)', () => {
    const map = world([
      { cellId: 'a', ownerId: 'me' },
      { cellId: 'a', ownerId: 'me' },
      { cellId: 'b', ownerId: 'me' },
    ]);
    expect(territoryCounts(wallet(1), map, 'me')?.tiles).toBe(2);
  });

  it('is all-or-nothing: either read missing or malformed means BOTH numbers are unknown', () => {
    expect(territoryCounts(null, world([]), 'me')).toBeNull();
    expect(territoryCounts(wallet(5), null, 'me')).toBeNull();
    expect(territoryCounts(wallet(5), world([]), null)).toBeNull();
    expect(territoryCounts(wallet(Number.NaN), world([]), 'me')).toBeNull();
    expect(territoryCounts(wallet(-1), world([]), 'me')).toBeNull();
    // A payload without a claims array is not an empty map: it must not be read as 0 tiles.
    const broken = { ...world([]), claims: undefined } as unknown as World;
    expect(territoryCounts(wallet(5), broken, 'me')).toBeNull();
  });

  it('speaks with the game’s existing words: the wallet’s SEEDS and the screen’s tiles grown', () => {
    // No new noun and no new sentence lives in strings.ts (owner decision, 2026-10-20): the label
    // is composed from `MENU.world`, the wallet's own balance wording and `ONLINE.worldHeld`.
    expect(MENU.world).toBe('Planet'); // owner, 2026-11-13: "the territory" is "the planet" everywhere
    expect(seedBalanceLabel(128)).toBe('128 SEEDS');
    expect(ONLINE.worldHeld(3, 183)).toBe('3 of 183 tiles grown');
    // The wording lives in the ONE place the Territory screen reads it from.
    expect(worldSource).toMatch(/seedBalanceLabel\((this|s)\.wallet\.balance\)/);
    // The entry's spoken line is made of exactly those words, and is the bare name when unknown.
    const e = entry();
    e.ui.paint(counts(128, 3));
    expect(e.button.getAttribute('aria-label')).toBe(`${MENU.world}. ${seedBalanceLabel(128)}. ${ONLINE.worldHeld(3, 183)}`);
    e.ui.paint(counts(128, 3, 2));
    expect(e.button.getAttribute('aria-label')).toBe(`${MENU.world}. 128 SEEDS. 3 of 183 tiles grown. ${CHALLENGE.actionsWaiting(2)}`);
    e.ui.paint(null);
    expect(e.button.getAttribute('aria-label')).toBe(MENU.world);
    // And the noun is never re-coined in the copy or the read-out module: the game says tiles.
    for (const file of [moduleSource, stringsSource]) {
      expect(file).not.toMatch(/\bpatches\b|\bplots\b/i);
    }
    expect(ONLINE.worldEmpty).toContain('tiles');
  });
});

describe('the entry ships the read-outs hidden, either side of a label that never moves', () => {
  it('is still the one top-level TERRITORY button, in the same place, as a quiet ghost', () => {
    expect(menuSection).toMatch(/<button id="menu-world" class="[^"]*ghost[^"]*"[^>]*hidden>/);
    expect(menuSection).not.toContain('id="menu-world" class="btn primary');
    // Its label is its own node, between the two read-outs in source order.
    const seeds = menuSection.indexOf('id="menu-world-seeds"');
    const label = menuSection.indexOf('id="menu-world-label"');
    const tiles = menuSection.indexOf('id="menu-world-tiles"');
    expect(seeds).toBeGreaterThan(-1);
    expect(label).toBeGreaterThan(seeds);
    expect(tiles).toBeGreaterThan(label);
  });

  it('starts with BOTH read-outs hidden and a value node each', () => {
    expect(menuSection).toMatch(/id="menu-world-seeds"[^>]*hidden/);
    expect(menuSection).toMatch(/id="menu-world-tiles"[^>]*hidden/);
    expect(menuSection).toContain('id="menu-world-seeds-value"');
    expect(menuSection).toContain('id="menu-world-tiles-value"');
  });

  it('reuses the game’s glyphs: the authored seed and the shared tile icon, not new art', () => {
    const e = entry();
    expect(e.seedsIcon.children.map((el) => [el.tag, el.className, el.getAttribute('width'), el.getAttribute('height'), el.getAttribute('aria-hidden')]))
      .toEqual([['svg', 'seed-icon', '16', '16', 'true']]);
    expect(menuSection).toMatch(/id="menu-world-tiles"[\s\S]*?data-icon="tile"/);
  });

  it('places the three cells explicitly, so hiding a side cannot pull the label off centre', () => {
    expect(styleCss).toMatch(/#menu \.menu-buttons \.btn\.menu-territory \{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
    expect(styleCss).toMatch(/\.menu-territory-label \{ grid-area: 1 \/ 2; \}/);
    expect(styleCss).toMatch(/\.menu-territory-seeds \{ grid-area: 1 \/ 1; justify-self: start; \}/);
    expect(styleCss).toMatch(/\.menu-territory-tiles \{ grid-area: 1 \/ 3; justify-self: end; \}/);
    // Equal outer inset for both halves is the grid's own doing: both end cells are 1fr.
    expect(styleCss).toMatch(/\.menu-territory-side \{[^}]*font-variant-numeric: lining-nums tabular-nums/);
  });

  it('has NO divider between a read-out and the label (removed outright, not hidden)', () => {
    // Owner, 2026-10-20: the small cream hairline went. It must be GONE — no pseudo-element, no
    // leftover rule, no dead markup — because the two halves are balanced by the equal grid cells
    // and the shared gaps alone. A hidden divider would still reserve width and drift the halves.
    const ink = /\/\* ---------- the Territory entry's instrument read-outs[\s\S]*?@media \(max-width: 340px\)/.exec(styleCss)?.[0] ?? '';
    expect(ink.length).toBeGreaterThan(0);
    expect(ink).not.toContain('menu-territory-seeds::after');
    expect(ink).not.toContain('menu-territory-tiles::before');
    expect(ink).not.toContain('--fu-cream-22');
    // Nothing in the entry's markup could have been the divider either.
    const button = menuSection.slice(menuSection.indexOf('id="menu-world"'), menuSection.indexOf('id="menu-login"'));
    expect(button).not.toMatch(/\bdivider\b|<hr\b/i);
    // And no other rule elsewhere in the sheet still paints one on these sides.
    expect(styleCss).not.toMatch(/\.menu-territory-(seeds|tiles)::?(?:after|before)/);
  });

  it('keeps the shared menu-key height and tap floor (the numbers add no height)', () => {
    // Owner brief (2026-10-21): every menu key is 50px, from ONE token. The Territory rule only
    // changes padding and layout; it must not carry a height of its own.
    const territory = /#menu \.menu-buttons \.btn\.menu-territory \{([^}]*)\}/.exec(styleCss)?.[1] ?? '';
    expect(territory).not.toMatch(/(^|;)\s*height\s*:/);
    expect(territory).not.toMatch(/(^|;)\s*min-height\s*:/);
    expect(styleCss).toMatch(/--menu-key-h: 50px/);
    expect(styleCss).toMatch(/#menu \.menu-buttons \.btn,\s*#menu \.menu-footer \.btn,\s*#play-menu \.menu-buttons \.btn,\s*#levels \.level-grid \.difficulty-tile \{\s*min-height: var\(--menu-key-h\);\s*height: var\(--menu-key-h\);/);
  });

  it('animates only a real change, on opacity, with the shared tokens and a static reduced mode', () => {
    const e = entry();
    const settle = { frames: [{ opacity: 0.55 }, { opacity: 1 }], opts: { duration: MOTION.ack, easing: EASE.standard } };
    // the pair arriving is a change: both halves settle once, on opacity, with the shared tokens
    e.ui.paint(counts(128, 3));
    expect([e.seeds.hidden, e.tiles.hidden, e.waiting.hidden]).toEqual([false, false, true]);
    expect([e.seedsValue.textContent, e.tilesValue.textContent]).toEqual(['128', '3']);
    expect(e.seeds.settles).toEqual([settle]);
    expect(e.tiles.settles).toEqual([settle]);
    expect(e.settled()).toEqual(['seeds', 'tiles']);
    // the same pair painted again (every menu show) moves nothing
    e.forget();
    e.ui.paint(counts(128, 3));
    expect(e.settled()).toEqual([]);
    // one number changing settles the pair again; the lamp settles when its count changes
    e.ui.paint(counts(228, 3));
    expect(e.settled()).toEqual(['seeds', 'tiles']);
    e.forget();
    e.ui.paint(counts(228, 3, 1));
    expect(e.waiting.hidden).toBe(false);
    expect(e.waiting.settles).toEqual([settle]);
    expect(e.settled()).toEqual(['waiting']);
    // the answer countdown: one settle on the switch, none on a tick, one on the way back
    e.forget();
    e.ui.answer('18h 42m', 'calm');
    expect(e.tilesValue.textContent).toBe('18h 42m');
    expect(e.tiles.settles).toEqual([settle]);
    expect(e.tilesValue.getAttribute('data-short'), 'a narrow phone has room for the hours alone').toBe('18h');
    e.ui.answer('18h 41m', 'calm');
    expect(e.tilesValue.textContent).toBe('18h 41m');
    expect(e.tiles.settles).toHaveLength(1);
    e.ui.answer('42m', 'hot');
    expect(e.tilesValue.getAttribute('data-short')).toBe(null);
    e.ui.answer('2 · 18h 41m', 'calm');
    expect(e.tilesValue.getAttribute('data-short')).toBe('2 · 18h');
    e.ui.answer(null);
    expect(e.tilesValue.textContent).toBe('3');
    expect(e.tilesValue.getAttribute('data-short')).toBe(null);
    expect(e.tiles.settles).toHaveLength(2);
    expect(e.settled()).toEqual(['tiles']);
    // unknown: both numbers and the lamp go together
    e.ui.paint(null);
    expect([e.seeds.hidden, e.tiles.hidden, e.waiting.hidden]).toEqual([true, true, true]);
    // Reduce motion, the game's switch or the device's: the numbers simply arrive
    for (const how of [{ reduce: true }, { systemReduce: true }]) {
      const still = entry(how); // a fresh page each: the last one made is the current page
      still.ui.paint(counts(128, 3, 1));
      still.ui.answer('18h 42m', 'hot');
      expect([still.seedsValue.textContent, still.tilesValue.textContent]).toEqual(['128', '18h 42m']);
      expect(still.settled()).toEqual([]);
    }
    // No hand-picked duration/easing anywhere in the read-out module.
    expect(moduleSource).not.toMatch(/\b\d+_?ms\b|cubic-bezier/);
  });
});

describe('the menu show pays ONE wallet read and ONE map read, never a poll', () => {
  it('writes the label into its own node, so a layout pass cannot wipe the numbers', () => {
    expect(mainSource).toContain("$('menu-world-label').textContent = MENU.world");
    expect(mainSource).not.toContain("$('menu-world').textContent = MENU.world");
  });

  it('runs the read from the menu event, single-flight, and only while the menu is on show', () => {
    expect(lobbySource).toContain("window.addEventListener('futasaku:menu', () => { void refreshMenu(); })");
    expect(lobbySource).toMatch(/if \(menuEl\?\.hidden !== false\) return Promise\.resolve\(\)/);
    expect(lobbySource).toMatch(/if \(menuPass\) return menuPass/);
    // The public map now starts before identity/settlement, so the living backdrop is never blocked.
    // The SAME promise joins the wallet/challenge read. Still ONE read of each, never a poll.
    expect(lobbySource).toMatch(/Promise\.all\(\[\s*readTerritoryWallet\(id\.playerId, async \(\) => \{[\s\S]*?\}, true\),\s*publicMap,\s*[\s\S]{0,220}?client\.worldChallenges\(id\.token\)/);
    // One source of the public map (a timed poll may say `poll`, which the server may cache).
    expect(lobbySource.match(/client\.worldMap\(null, poll\)/g)).toHaveLength(1);
    expect(lobbySource).toContain('mountWorldSource((poll) => client.worldMap(null, poll)');
    expect(lobbySource).toContain('await readMenuCounts(publicMap)');
    // And no timer/interval/rAF drives it.
    expect(moduleSource).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    expect(lobbySource.slice(lobbySource.indexOf('const refreshMenu ='), lobbySource.indexOf("window.addEventListener('futasaku:menu'"))).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
  });

  it('keeps the last known pair on a failed read, and hides BOTH numbers only when none was ever known', () => {
    // Failure nulls both reads (so `territoryCounts` answers null), but the paint must fall back
    // to the pair THIS identity already had (owner, 2026-11-20: returning from the Planet blanked
    // the key). It never paints null directly; `settledTerritory` decides.
    expect(lobbySource).toMatch(/catch \{\s*\/\/[^\n]*\n\s*wallet = null;\s*\n\s*world = null;/);
    expect(lobbySource).toMatch(/territoryUI\.paint\(settledTerritory\(id\.playerId, counts\)\)/);
    expect(lobbySource).not.toMatch(/territoryUI\.paint\(null\)/);
    // A missing identity cannot blank a known pair either; an unknown identity still paints the
    // honest blank because `settledTerritory` falls back to `cachedTerritory`, which is null then.
    expect(lobbySource).toMatch(/territoryUI\.paint\(settledTerritory\(identity\.peek\(\)\?\.playerId \?\? null, null\)\)/);
    // The cached pair carries the identity it was read for, and is only reused for that identity.
    // The one cache is shared with the profile (owner brief, 2026-10-21), so it lives in
    // territory-cache.ts and both surfaces read the same fact.
    rememberTerritory('menu-a', counts(128, 3));
    expect(cachedTerritory('menu-a')).toMatchObject({ seeds: 128, tiles: 3 });
    expect(cachedTerritory('menu-b')).toBeNull();
    expect(cachedTerritory(null)).toBeNull();
    // A failed read never erases what the identity already knew.
    rememberTerritory('menu-a', null);
    expect(cachedTerritory('menu-a')).toMatchObject({ seeds: 128, tiles: 3 });
    // The paint takes the fresh pair when there is one, else this identity's last, else the blank.
    expect(settledTerritory('menu-a', counts(5, 1))).toMatchObject({ seeds: 5, tiles: 1 });
    expect(settledTerritory('menu-a', null)).toMatchObject({ seeds: 128, tiles: 3 });
    expect(settledTerritory('menu-b', null)).toBeNull();
    expect(settledTerritory(null, null)).toBeNull();
    expect(lobbySource).toMatch(/rememberTerritory\(id\.playerId, counts\)/);
    expect(lobbySource).toContain("import { cachedTerritory, readTerritoryWallet, rememberTerritory, settledTerritory } from './territory-cache.js'");
    expect(lobbySource).toMatch(/territoryUI\.paint\(cachedTerritory\(identity\.peek\(\)\?\.playerId \?\? null\)\)/);
  });
});

describe('the menu key shows the Seeds and tiles first, then settles rewards (owner, 2026-11-08)', () => {
  // "I also don't see my seeds and tiles amount on the territory button - why?" The pass awaited the
  // Seeds settlement BEFORE reading the counts, so a slow or stuck settle left the key empty.
  it('reads the counts before settling, and reads again only when a settle paid something', () => {
    const pass = lobbySource.slice(lobbySource.indexOf('const refreshMenu ='), lobbySource.indexOf("window.addEventListener('futasaku:menu'"));
    const read = pass.indexOf('await readMenuCounts(publicMap)');
    const settle = pass.indexOf('syncSeedRewards()');
    expect(read).toBeGreaterThan(-1);
    expect(settle).toBeGreaterThan(read);
    expect(pass).toMatch(/\.awards\.length/);
    expect(pass).toMatch(/syncSeedRewards\(\)\.catch\(/);
  });
});
