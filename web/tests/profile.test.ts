// The player's profile (owner brief, 2026-10-21; redesigned 2026-11-01).
//
// Owner, 2026-11-01: "keep NAME but say NAME & TAG and remove sign in signed in - that's silly",
// "matches won should be summary of any matches ever - keep seeds and tiles", "3 on top become
// offline and 3 bottom online", "the sections changed to games / win rate / longest streak",
// "remove text from the bottom that now says 'against the computer on this device'", "add a flag of
// the country they're at", "add 1 tile with their chosen colour", "make sure futasaku logo is
// visible somewhere where it makes sense".
//
// These tests pin what a diff cannot show by eye:
//   1. four identity lines in the owner's order — name & tag, Seeds, tiles, matches won — and NO
//      sign-in line;
//   2. two record rows of the SAME three tiles, offline above online, each labelled down its edge;
//   3. an unknown value is an EM DASH; a real 0 is 0;
//   4. the flag and the colour tile are decoration: absent when unknown, never a placeholder;
//   5. the sheet stays a read-out in the pause panel's language, with the Futasaku mark in it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MENU, PROFILE } from '../../src/strings.js';
import { installProfileUI, profileColour, profileRows } from '../src/accounts/profile.js';
import { TILE_COLOURS, colourById, colourFor, colourIdFor } from '../../src/tile-colours.js';
import { SEEDS_WORD } from '../src/online/seed-icon.js';
import type { ProfileFacts } from '../src/accounts/profile.js';
import { readTerritoryWallet } from '../src/online/territory-cache.js';
import { lobbyUiSource } from './helpers/lobby-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../index.html');
const mountSource = read('../src/accounts/mount.ts');
const profilesSource = read('../src/accounts/profiles.ts');
const cacheSource = read('../src/online/territory-cache.ts');
const lobbySource = lobbyUiSource();
const styleCss = styleSource();

const menuSection = html.slice(html.indexOf('<section id="menu"'), html.indexOf('</section>', html.indexOf('<section id="menu"')));
const profileSection = html.slice(html.indexOf('<section id="sheet-profile"'), html.indexOf('</section>', html.indexOf('<section id="sheet-profile"')));

const facts = (over: Partial<ProfileFacts> = {}): ProfileFacts => ({
  name: 'Ann',
  country: 'PL',
  colour: { css: 'hsl(341 42% 53%)', name: 'Rose' },
  seeds: 128,
  tiles: 3,
  matchesWon: 9,
  offline: { games: 24, wins: 14, longestStreak: 7 },
  online: { games: 9, wins: 4, longestStreak: 3 },
  ...over,
});

describe('the identity block is four lines, in the owner’s order', () => {
  it('names the lines from the one strings module', () => {
    expect(PROFILE.nameTag).toBe('Name');
    // The currency's word lives with the wallet's own wording (web/src/online/seed-icon.ts): the
    // strings module and the page markup stay free of it (web/tests/seed-words.test.ts).
    expect(SEEDS_WORD).toBe('Seeds');
    expect(PROFILE.tiles).toBe('TOTAL TILES');
    expect(PROFILE.matchesWon).toBe('Matches won');
    expect(profileRows(facts()).map((r) => r.label)).toEqual(['Name', SEEDS_WORD, 'TOTAL TILES', 'Matches won', 'CONNECTED TILES']);
  });

  it('shows the name with its #TAG', () => {
    expect(profileRows(facts())[0]!.value).toBe('Ann');
  });

  it('has dropped the sign-in line completely (owner: "that’s silly")', () => {
    // Not hidden — gone: no label, no value node, no markup, no PROFILE string. (ACCOUNT keeps its
    // own "signed in" wording for Settings; that is a different surface saying a different thing.)
    expect(profileRows(facts()).map((r) => r.label)).not.toContain('Sign-in');
    expect(profileSection).not.toContain('profile-signin');
    expect(profileSection).not.toMatch(/Sign-in/i);
    const strings = read('../../src/strings.ts');
    const profileStrings = strings.slice(strings.indexOf('export const PROFILE'), strings.indexOf('export const PRIVACY'));
    expect(profileStrings).not.toMatch(/signIn:|signedIn:|guest:/);
  });

  it('adds only the connected count, no controls or sign-out in the sheet', () => {
    // OWNER RULE CHANGE (2026-11-18: "add to profiles x/x achievements unlocked"): a sixth line.
    // OWNER RULE CHANGE (2026-12-03: "somewhere after opening the profile Skin: Sakura"): a seventh,
    // own profile only and only where skins are on.
    expect(profileSection.match(/class="sp-row[ "]/g) ?? []).toHaveLength(7);
    expect(profileSection).toContain('id="profile-achievements"');
    expect(profileSection).toContain('<div class="sp-row sp-row-skin" hidden>');
    for (const id of ['profile-name', 'profile-seeds', 'profile-tiles', 'profile-wins']) {
      expect(profileSection).toContain(`id="${id}"`);
    }
    expect(profileSection).not.toMatch(/<input|<textarea|<select|contenteditable/i);
    expect(profileSection).not.toMatch(/sign out|delete|avatar|upload/i);
    // OWNER RULE CHANGE (2026-12-16, final-20 item 12: "a shareable player card"): the close key and
    // the one Share key that draws the player card. Still no editing, no sign-out, no other control.
    const buttons = profileSection.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons.filter((b) => b.includes('id="profile-share"'))).toHaveLength(1);
    expect(buttons.filter((b) => b.includes('data-profile-close'))).toHaveLength(1);
  });
});

describe('two records: offline on top, online below, the same three tiles', () => {
  it('keeps one row of three for each half, each labelled down its edge', () => {
    const rows = profileSection.match(/class="sp-play-row"/g) ?? [];
    expect(rows).toHaveLength(2);
    const offlineAt = profileSection.indexOf('profile-play-offline');
    const onlineAt = profileSection.indexOf('profile-play-online');
    expect(offlineAt).toBeGreaterThan(-1);
    expect(onlineAt).toBeGreaterThan(offlineAt); // offline ABOVE online
    expect(profileSection).toContain('id="profile-play-offline-label"');
    expect(profileSection).toContain('id="profile-play-online-label"');
    // The row word is a label for the tiles, never a fourth tile.
    expect(profileSection).toMatch(/class="sp-play-side"/g);
  });

  it('uses the owner’s two rows of metrics, and no other section', () => {
    // OWNER, 2026-11-20: "ONLINE row GAMES WIN RATE BLITZ STREAK (drop 'best' from it) and then
    // below OFFLINE and we have GAMES HARD STREAK and BLITZ streak".
    expect(PROFILE.games).toBe('Games');
    expect(PROFILE.winRate).toBe('Win rate');
    expect(PROFILE.blitzStreak).toBe('Blitz streak');
    expect(PROFILE.hardStreak).toBe('Hard streak');
    expect([PROFILE.offline, PROFILE.online]).toEqual(['Offline', 'Online']);
    // The word "best" is gone from the label at the owner's direction, and the strings module has
    // no second spelling of it.
    const strings = read('../../src/strings.ts');
    expect(strings).not.toContain('Best Blitz');
    // The tiles the owner no longer shows are gone from the strings, not merely unrendered.
    expect(strings).not.toMatch(/bestScore|favourite|longestBloom|streakBest|tilesCount/);
  });

  it('fills the offline row with COUNTS ONLY: games, hard streak, blitz streak (never a win rate)', () => {
    const source = read('../src/accounts/profile.ts');
    // One builder per row, both three tiles, and the offline row never sees a record (which is the
    // only shape that carries a win rate).
    expect(source).toMatch(/const offlineRows = \(offline: OfflineFacts/);
    expect(source).toMatch(/const onlineRows = \(record: Record3/);
    expect(source.match(/PROFILE\.hardStreak/g) ?? []).toHaveLength(1);
    expect(source.match(/PROFILE\.blitzStreak/g) ?? []).toHaveLength(2);
    expect(source.match(/PROFILE\.winRate/g) ?? []).toHaveLength(0); // recordRows owns that word
    const offline = /const offlineRows = \(offline: OfflineFacts[\s\S]*?\];/.exec(source)?.[0] ?? '';
    expect(offline).toContain('PROFILE.games');
    expect(offline).toContain('PROFILE.hardStreak');
    expect(offline).toContain('PROFILE.blitzStreak');
    expect(offline).not.toContain('winRate');
  });

  it('has removed the old footer note and put nothing in its place', () => {
    expect(profileSection).not.toContain('profile-play-note');
    expect(profileSection).not.toMatch(/against the computer/i);
    expect(styleCss).not.toContain('.sp-play-note');
    expect(profileSection).not.toMatch(/sp-play-note/);
  });

  it('reads the two halves from the one row builder (so they cannot drift)', () => {
    const source = read('../src/accounts/profile.ts');
    expect(source).toContain("import { recordRows } from '../logic/match-record.js'");
    const calls = source.match(/recordRows\(/g) ?? [];
    expect(calls).toHaveLength(1); // one builder, used for BOTH grids
  });
});

describe('an unknown value is an em dash — never a made-up 0', () => {
  it('uses the em dash for a missing name or count', () => {
    expect(PROFILE.unknown).toBe('—');
    const rows = profileRows(facts({ name: null, seeds: null, tiles: null, matchesWon: null }));
    expect(rows.map((r) => r.value)).toEqual(['—', '—', '—', '—', '—']);
    expect(profileRows(facts({ name: '   ' }))[0]!.value).toBe('—');
  });

  it('rejects values that cannot be a count (NaN, negative, Infinity) instead of printing them', () => {
    const rows = profileRows(facts({ seeds: Number.NaN, tiles: -2, matchesWon: Number.POSITIVE_INFINITY }));
    expect(rows[1]!.value).toBe('—');
    expect(rows[2]!.value).toBe('—');
    expect(rows[3]!.value).toBe('—');
  });

  it('shows a REAL zero as 0: an empty wallet is a fact, not an unknown', () => {
    const rows = profileRows(facts({ seeds: 0, tiles: 0, matchesWon: 0 }));
    expect(rows[1]!.value).toBe('0');
    expect(rows[2]!.value).toBe('0');
    expect(rows[3]!.value).toBe('0');
  });
});

describe('the flag and the colour tile are decoration, never a placeholder', () => {
  it('has a place for both, inside the name line', () => {
    const nameRow = profileSection.slice(profileSection.indexOf('sp-row-name'), profileSection.indexOf('profile-seeds'));
    expect(nameRow).toContain('id="profile-flag"');
    expect(nameRow).toContain('id="profile-colour"');
    // Both start hidden: nothing is drawn until the client knows what to draw.
    expect(nameRow).toMatch(/id="profile-flag"[^>]*hidden/);
    expect(nameRow).toMatch(/id="profile-colour"[^>]*hidden/);
  });

  it('hides the flag when its fact is unknown, and drives the swatch by ATTRIBUTE', () => {
    const source = read('../src/accounts/profile.ts');
    expect(source).toMatch(/flag\.hidden = glyph === ''/);
    // The ATTRIBUTE, not `swatch.hidden`: an <svg> has no `hidden` IDL property, so the old
    // assignment wrote an expando and left the markup's `[hidden]` in place — the tile could never
    // appear (measured 0x0 with the attribute still set). See the 2026-11-02 note in profile.ts.
    expect(source).toMatch(/swatch\.removeAttribute\('hidden'\)/);
    expect(source).toMatch(/swatch\.setAttribute\('hidden', ''\)/);
    // Code, not the comment that explains the old bug.
    expect(source).not.toMatch(/^\s*swatch\.hidden\s*=/m);
    // One painter (`paintSwatch`) serves own AND visitor mode, so the two can never disagree.
    expect(source.match(/const paintSwatch/g) ?? []).toHaveLength(1);
    // The colour is painted through one custom property, so the swatch shares the map's colour.
    expect(source).toMatch(/swatch\.style\.setProperty\('--tile', colour\.css\)/);
    // A named swatch must not also be aria-hidden: it carries role="img" + the colour's name, so
    // hiding it would leave the player's only colour indicator unspoken.
    expect(source).toMatch(/swatch\.removeAttribute\('aria-hidden'\)/);
  });

  it('draws the Futasaku mark with the game’s own asset, not a new logo', () => {
    expect(profileSection).toContain('id="profile-brand"');
    const source = read('../src/accounts/profile.ts');
    // The WORDMARK (tree-less), the same mark the HUD badge carries.
    expect(source).toContain("import { createWordmarkMark } from '../player/branding.js'");
    expect(source).toMatch(/createWordmarkMark\('futasaku-profile-white'\)/);
    expect(source).not.toContain('createEmblemMark');
    // aria-hidden in the markup: the sheet already says Profile, a logo read aloud is noise.
    expect(profileSection).toMatch(/id="profile-brand"[^>]*aria-hidden="true"/);
  });

  it('draws the colour tile as a MAP HEX, not a rounded square', () => {
    // Owner, 2026-11-01: "change the color icon in profile to actual hex shape, in right direction
    // like game map - with 'flat' edges on sides".
    const nameRow = profileSection.slice(profileSection.indexOf('sp-row-name'), profileSection.indexOf('profile-seeds'));
    expect(nameRow).toMatch(/<svg id="profile-colour"[^>]*class="sp-swatch"/);
    expect(nameRow).toContain('<polygon class="sp-swatch-face"');
    const source = read('../src/accounts/profile.ts');
    // The silhouette is the board's own geometry, written once into the polygon.
    expect(source).toContain("import { HEX_TILE_POINTS } from '../player/hex-tile.js'");
    expect(source).toMatch(/swatchFace\.setAttribute\('points', HEX_TILE_POINTS\)/);
    // And the CSS no longer fakes a tile with a rounded box.
    const swatchCss = /\.sp-swatch \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(swatchCss).not.toContain('border-radius');
    expect(styleCss).toMatch(/\.sp-swatch-face \{\s*fill: var\(--tile/);
    // OWNER, 2026-11-02: read as a hexagon at a glance. 23 x 23 around a -12 -12 24 24 viewBox
    // draws the hex at ~19 x 22 CSS px (the old 13 x 15 was a stamp, and its 0 0 24 24 viewBox
    // clipped the centred points to a quadrant).
    expect(swatchCss).toContain('width: 20.5px');
    expect(swatchCss).toContain('height: 20.5px');
    expect(nameRow).toContain('viewBox="-12 -12 24 24"');
  });

  it('sizes the wordmark for the nameplate, not as a stamp (owner, 2026-11-02)', () => {
    // The wide mark is 2200 x 715, so it is sized by HEIGHT against the game's own brand mark
    // (#hud-brand / .online-brand are 22px) and takes its width from the ratio: 22px high renders
    // 67.69px wide, ~3.1x the old 22px stamp. The 44/46px nameplate row and its centred title are
    // untouched. The side cells carry a 68px FLOOR so the mark can never be squeezed toward the
    // corner arc (owner: "profile frame ... next to logo looking ugly").
    const brandCss = /#sheet-profile \.sp-brand svg \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(brandCss).toContain('height: 22px');
    expect(brandCss).toContain('width: auto');
    expect(brandCss).toContain('flex: none');
    const headCss = /#sheet-profile \.sp-head \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(headCss).toContain('grid-template-columns: minmax(68px, 1fr) max-content minmax(68px, 1fr)');
  });

  it('sizes the tile so the hexagon READS as one, and puts it on the name’s baseline', () => {
    // Owner, 2026-11-02: "i cant see the color hex in profile". Two causes: the silent `hidden`
    // attribute above, and a 13x15 box whose letterboxed ink was 10.79x12.46 — smaller than the
    // name's lowercase. The chosen box is 20.5px square around the map's own -12 -12 24 24 viewBox:
    // 17.02 x 19.65 of ink at the hex's 1.1547 aspect (2/√3), taller than the name's 19px line box.
    const swatchCss = /\.sp-swatch \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(swatchCss).toMatch(/width: 20\.5px/);
    expect(swatchCss).toMatch(/height: 20\.5px/);
    expect(swatchCss).toMatch(/flex: none/);
    // The box is square; the INK is the hex's own taller-than-wide shape.
    const inkW = (20.5 * (2 * 11.5 * Math.cos(Math.PI / 6))) / 24;
    const inkH = (20.5 * 23) / 24;
    expect(inkW).toBeCloseTo(17.02, 1);
    expect(inkH).toBeCloseTo(19.65, 1);
    expect(inkH / inkW).toBeCloseTo(2 / Math.sqrt(3), 3);
    // Flag, tile and name share one BASELINE (owner: the hex sits beside the name, not floating).
    const lineCss = /dd\.sp-name-line \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    // OWNER, 2026-11-02: "the color hex is aligned by bottom edge - make it centered vertically to
    // name and flag instead". The name line CENTRES its marks, so the hex sits on the name's optical
    // centre rather than hanging off its descender line.
    expect(lineCss).toMatch(/align-items: center/);
    expect(lineCss).not.toMatch(/align-items: baseline/);
  });
});

describe('a signed-in player ALWAYS has a colour, so the tile is never absent', () => {
  it('derives one from the player id when nothing was ever chosen', () => {
    // Owner, 2026-11-02: "i cant see the color hex in profile". A player who never picked a colour
    // still HAS one — the game assigns it deterministically (colourIdFor). The old sheet rendered
    // nothing whenever the endpoint had no answer, which is exactly that player.
    for (const id of ['fixture-player', 'a', 'player-1234', '']) {
      const colour = profileColour(id);
      expect(colour).not.toBeNull();
      expect(colour.css).toBe(colourFor(id));
      expect(colour.name).toBe(colourById(colourIdFor(id)).name);
    }
  });

  it('prefers the stored choice, and stays derived when there is none', () => {
    const chosen = profileColour('fixture-player', 12);
    expect(chosen).toEqual({ css: TILE_COLOURS[12]!.css, name: 'Glacier' });
    // A stale id this build does not know is treated as no choice, never as a blank tile.
    expect(profileColour('fixture-player', 999)).toEqual(profileColour('fixture-player'));
    expect(profileColour('fixture-player').css).not.toBe('');
  });

  it('is what the profile is opened with, before any request can fail', () => {
    // `profileFacts` starts from the derived colour; the public profile aggregate can only REPLACE it.
    expect(profilesSource).toMatch(/colour: profileColour\(identity\.playerId\)/);
    expect(profilesSource).not.toMatch(/colour: null/);
  });

  it('sizes the tile so the hexagon READS as one, and puts it on the name’s baseline', () => {
    // Owner, 2026-11-02: "i cant see the color hex in profile". Two causes: the silent `hidden`
    // attribute above, and a 13x15 box whose letterboxed ink was 10.79x12.46 — smaller than the
    // name's lowercase. The chosen box is 20.5px square: 17.02 x 19.65 of ink at the map hex's own
    // 1.1547 aspect (2/√3), which is taller than the name's 19px line box.
    const swatchCss = /\.sp-swatch \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(swatchCss).toMatch(/width: 20\.5px/);
    expect(swatchCss).toMatch(/height: 20\.5px/);
    expect(swatchCss).toMatch(/flex: none/);
    // The box is square because the viewBox is; the INK is the hex's own taller-than-wide shape.
    const inkW = (20.5 * (2 * 11.5 * Math.cos(Math.PI / 6))) / 24;
    const inkH = (20.5 * 23) / 24;
    expect(inkW).toBeCloseTo(17.02, 1);
    expect(inkH).toBeCloseTo(19.65, 1);
    expect(inkH / inkW).toBeCloseTo(2 / Math.sqrt(3), 3);
    // Flag, tile and name share one BASELINE (owner: the hex sits beside the name, not floating).
    const lineCss = /dd\.sp-name-line \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    // OWNER, 2026-11-02: "the color hex is aligned by bottom edge - make it centered vertically to
    // name and flag instead". The name line CENTRES its marks, so the hex sits on the name's optical
    // centre rather than hanging off its descender line.
    expect(lineCss).toMatch(/align-items: center/);
    expect(lineCss).not.toMatch(/align-items: baseline/);
  });
});

describe('a signed-in player ALWAYS has a colour, so the tile is never absent', () => {
  it('derives one from the player id when nothing was ever chosen', () => {
    // Owner, 2026-11-02: "i cant see the color hex in profile". A player who never picked a colour
    // still HAS one — the game assigns it deterministically (colourIdFor). The old sheet rendered
    // nothing whenever the endpoint had no answer, which is exactly that player.
    for (const id of ['fixture-player', 'a', 'player-1234', '']) {
      const colour = profileColour(id);
      expect(colour).not.toBeNull();
      expect(colour.css).toBe(colourFor(id));
      expect(colour.name).toBe(colourById(colourIdFor(id)).name);
    }
  });

  it('prefers the stored choice, and stays derived when there is none', () => {
    const chosen = profileColour('fixture-player', 12);
    expect(chosen).toEqual({ css: TILE_COLOURS[12]!.css, name: 'Glacier' });
    // A stale id this build does not know is treated as no choice, never as a blank tile.
    expect(profileColour('fixture-player', 999)).toEqual(profileColour('fixture-player'));
    expect(profileColour('fixture-player').css).not.toBe('');
  });

  it('is what the profile is opened with, before any request can fail', () => {
    // `profileFacts` starts from the derived colour; the public profile aggregate can only REPLACE it.
    expect(profilesSource).toMatch(/colour: profileColour\(identity\.playerId\)/);
    expect(profilesSource).not.toMatch(/colour: null/);
  });
});

describe('the numbers are the Territory entry’s own reads, reused', () => {
  it('shares an in-flight wallet between Profile and the menu, independently of the map', async () => {
    const wallet = { balance: 128, lifetimeEarned: 128, lifetimeSpent: 0, worldInvitationSeen: true };
    let complete!: (value: typeof wallet) => void;
    const profile = readTerritoryWallet('shared-wallet-player', () => new Promise(resolve => { complete = resolve; }));
    const menu = readTerritoryWallet('shared-wallet-player', async () => { throw new Error('duplicate read'); }, true);
    expect(menu).toBe(profile);
    complete(wallet);
    await expect(menu).resolves.toEqual(wallet);
    await expect(readTerritoryWallet('other-player', async () => null)).resolves.toBeNull();
  });

  it('is fed by the shared Territory cache, not a second request in the account module', () => {
    expect(profilesSource).toContain("import { cachedTerritory, readTerritoryWallet } from '../online/territory-cache.js'");
    expect(profilesSource).toMatch(/const pair = cachedTerritory\(identity\.playerId\)/);
    expect(profilesSource).toMatch(/seeds: pair\?\.seeds \?\? null/);
    expect(profilesSource).toMatch(/tiles: pair\?\.tiles \?\? null/);
    // The account and menu share the same pending wallet read even before the lobby mounts.
    expect(profilesSource).toMatch(/void readTerritoryWallet\(identity\.playerId,/);
    expect(profilesSource).not.toMatch(/worldMap/);
  });

  it('keeps the cached pair tied to the identity it was read for', () => {
    expect(cacheSource).toMatch(/remembered\?\.playerId === playerId/);
    expect(lobbySource).toMatch(/rememberTerritory\(id\.playerId, counts\)/);
    expect(lobbySource).toContain('readTerritoryWallet');
  });

  it('builds the all-time win total from both halves, and says unknown when one is missing', () => {
    expect(profilesSource).toContain('matchesWonEver(facts.offline, facts.online)');
    expect(profilesSource).not.toMatch(/matchesWon: null\s*,\s*\n\s*offline/); // no longer hard-coded
  });

  it('asks the account for its offline record once per open, and never polls', () => {
    expect(profilesSource).toContain("apiPost('/v1/players/me/offline'");
    expect(profilesSource).toContain("apiGet('/v1/players/me/offline'");
    // The offline push happens on a finished game and on open — never on a timer.
    expect(profilesSource).not.toMatch(/setInterval\([^)]*offline/i);
    expect(profilesSource).toContain("addEventListener('futasaku:offline-game'");
  });
});

describe('the sheet speaks the pause panel’s language', () => {
  it('is a non-modal dialog labelled by its own title', () => {
    // Read the ATTRIBUTES, never one literal string (2026-10-22). The contract is "a sheet, a
    // dialog, labelled by profile-title, not modal" — the byte order of those attributes is not
    // part of it.
    const tag = /<section\b[^>]*\bid="sheet-profile"[^>]*>/.exec(profileSection)?.[0] ?? '';
    expect(tag, 'the profile is a <section> with its own id').not.toBe('');
    const attr = (name: string): string | null =>
      new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
    expect(attr('class')?.split(/\s+/)).toContain('sheet');
    expect(attr('role')).toBe('dialog');
    expect(attr('aria-labelledby')).toBe('profile-title');
    // It traps nothing: no aria-modal on the profile.
    expect(attr('aria-modal')).toBeNull();
    expect(profileSection).not.toContain('aria-modal');
    expect(profileSection).toContain('id="profile-title"');
  });

  it('separates rows with air, small tracked caps and neutral digits, never a rule, and coins no new colour', () => {
    const block = /\/\* ---------- the player's profile[\s\S]*?\/\* Short screens/.exec(styleCss)?.[0] ?? '';
    expect(block.length).toBeGreaterThan(0);
    // Owner, 2026-11-02: "i also dont like the hairline divisions in profile ... id remove and not
    // add in new widnows iin future". The one row token carries the whole rhythm, and the 1px the
    // separator used to occupy is now the neighbour's top padding, not a line.
    expect(block).toContain('--sp-row-pad: 12px');
    expect(block).toContain('padding: var(--sp-row-pad) 0');
    expect(block).toMatch(/\.sp-row \+ \.sp-row \{\s*padding-top: calc\(var\(--sp-row-pad\) \+ 1px\)/);
    expect(block).not.toContain('--sp-hair');
    expect(block).not.toMatch(/\.sp-row \+ \.sp-row \{\s*border-top/);
    expect(block).toContain('font-variant-numeric: lining-nums tabular-nums');
    // No new colour is coined: every colour is an existing token (the swatch reads --tile).
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
  });

  it('is a three-track nameplate: a real mark, the centred word, the close key', () => {
    // Owner, 2026-11-02: "profile frame ... next to logo looking ugly", "this or any similar should
    // never happen". The rendered geometry (the mark's width, its air from the corner arc, the
    // title's centre) is measured in the browser by web/e2e/menu-profile.ts; these are the source
    // facts that make it possible, pinned so a small edit cannot quietly undo it.
    const head = /#sheet-profile \.sp-head \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    // Equal `1fr` side cells keep the title on the panel's own centre line; the middle is the
    // title's own width. minmax(68px, …) is the wordmark's 67.69px, so the mark's cell can never
    // shrink under it (which is what letterboxed the mark before).
    expect(head).toContain('grid-template-columns: minmax(68px, 1fr) max-content minmax(68px, 1fr)');
    // The mark is sized by WIDTH through the game's 22px height (2200:715 -> 67.69px), never by a
    // small `width:` (the old width:22px rendered 22 x 7.14 — the smudge the owner photographed).
    const mark = /#sheet-profile \.sp-brand svg \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(mark).toMatch(/height: 22px/);
    expect(mark).toMatch(/flex: none/);
    expect(mark).not.toMatch(/width: 22px/);
    // The mark starts past the panel's gutter, not in it: that inset is what keeps its top-left
    // corner out of the corner band instead of under the curve (the band is the glass family's
    // 15px corner since the 2026-11-02 material pass; 20px of inset clears it either way).
    const brand = /#sheet-profile \.sp-brand \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(brand).toContain('padding-inline-start: var(--sp-edge)');
    expect(brand).toMatch(/justify-content: flex-start/);
    expect(/#sheet-profile \{[\s\S]*?--sp-edge: 20px/.test(styleCss)).toBe(true);
    // And the short-screen budget makes the same statement with less room.
    expect(styleCss).toMatch(/@media \(max-height: 700px\) \{[\s\S]{0,700}--sp-edge: 14px/);
  });

  it('wears the family\'s dark glass, and proves its ground even without an opaque plate', () => {
    // OWNER, 2026-11-02 (the rule CHANGED): "territory and profile windows dont match really - we
    // should never use frame contour like in territory challenge, it should be more like the profile
    // window - but BOTH (and any other similar) should be using our classic dark glass window
    // style". So the 0.982 plate is gone and the sheet wears --dark-glass, the pause plate's own
    // recipe. The band it was built to stop (the MATCHES WON wash) is now measured on the RENDERED
    // pixels by web/e2e/menu-profile.ts: the ground across that row must vary by <= 8/255. A token
    // can no longer stand in for that measurement, and an opaque plate can no longer hide behind it.
    const block = /#sheet-profile \{[\s\S]*?\}/.exec(styleCss)?.[0] ?? '';
    expect(block).toContain('background: var(--dark-glass);');
    expect(block).not.toContain('color-mix(in srgb, var(--c-bg) 97%');
  });
});

describe('the footer row is two keys: the account key left, Settings right', () => {
  it('keeps SIGN IN out of the column and puts the pair in one group at the end', () => {
    expect(menuSection).toContain('id="menu-foot"');
    expect(MENU.footerLabel).toBe('Account and settings');
    expect(menuSection).toMatch(/id="menu-foot"[^>]*role="group"/);
    const foot = menuSection.slice(menuSection.indexOf('id="menu-foot"'));
    expect(foot).toContain('id="menu-login"');
    expect(foot).toContain('id="menu-settings"');
    expect(foot.indexOf('id="menu-login"')).toBeLessThan(foot.indexOf('id="menu-settings"'));
    // The footer is the column's last child, so its keys share the column's gap (owner, 2026-10-21:
    // equal spacing between every key). It still comes after TERRITORY in the DOM and in tab order.
    expect(menuSection.indexOf('menu-footer')).toBeGreaterThan(menuSection.indexOf('id="menu-world"'));
    const columnOpen = menuSection.indexOf('<div class="menu-buttons">');
    expect(columnOpen).toBeGreaterThan(-1);
    expect(menuSection.indexOf('menu-footer')).toBeGreaterThan(columnOpen);
  });

  it('is the last thing in tab order (DOM order is tab order)', () => {
    const ids = [...menuSection.matchAll(/<button id="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids.slice(-2)).toEqual(['menu-login', 'menu-settings']);
    expect(ids.at(-1)).toBe('menu-settings');
  });

  it('the account key’s label carries the name and the key is the only sign-in path', () => {
    expect(PROFILE.open('Ann #7QK2')).toBe('Ann #7QK2. Your profile');
    // Painted by the one shared function (accounts/menu-key.ts), which the accounts module calls.
    const keySource = readFileSync(fileURLToPath(new URL('../src/accounts/menu-key.ts', import.meta.url)), 'utf8');
    expect(keySource).toMatch(/btn\.setAttribute\('aria-label', name \? PROFILE\.open\(name\) : MENU\.login\)/);
    expect(mountSource).toContain('paintAccountKey(menuLogin, name)');
    // one start, back to the menu unless a Planet screen pressed the key (accounts/ask-sign-in.ts)
    expect(mountSource).toContain('const back = asReturnTo(menuLogin.dataset.returnTo)');
    expect(mountSource.match(/start\(back, menuLogin, null\)/g) ?? []).toHaveLength(1);
  });
});

describe('the profile UI opens, updates and closes without trapping focus', () => {
  it('is inert when its markup is absent (never throws on another build)', () => {
    const ui = installProfileUI({ getElementById: () => null } as unknown as Document);
    expect(ui.isOpen()).toBe(false);
    ui.open(facts());
    ui.close();
    expect(ui.isOpen()).toBe(false);
  });
});

// SEVEN LINES FIT THE SMALLEST SCREENS AGAIN (2026-12-13). The Skin line (owner, 2026-12-03) made
// the profile seven lines; on the three smallest screens it then ran over its plate and scrolled
// (measured: 12px at 320x568, 31px there with Large text, 28px on a phone held sideways). The lines
// are text, not keys: nothing in them is pressed. So on those screens each line gives up 4px, and
// the close key, the only control, keeps its 44px.
describe('seven lines on the smallest screens', () => {
  const css = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (media: string): string => {
    const at = css.lastIndexOf(`@media ${media} {\n  #sheet-profile {\n    --sp-row: 40px;`);
    expect(at, media).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('\n}\n', at));
  };
  it('a short upright phone: 40px lines with 8px of air, and the record sits a little closer', () => {
    const short = rule('(max-height: 600px) and (max-width: 559px)');
    expect(short).toContain('--sp-row-pad: 8px;');
    expect(short).toMatch(/#sheet-profile \.sp-play \{ margin-top: 4px; padding-top: 5px; \}/);
  });
  it('a phone held sideways: 40px lines', () => {
    rule('(max-height: 520px) and (min-width: 560px)');
  });
  it('the taller phones keep the lines they had (46px, and 44px under 700px)', () => {
    expect(css).toMatch(/#sheet-profile \{\s*--sp-pad: 16px;\s*--sp-row: 46px;/);
    expect(css).toMatch(/@media \(max-height: 700px\) \{\s*#sheet-profile \{\s*--sp-pad: 14px;\s*--sp-row: 44px;/);
  });
  it('no page-wide :has() rule was added for it, and nothing pressable shrinks', () => {
    for (const media of ['(max-height: 600px) and (max-width: 559px)', '(max-height: 520px) and (min-width: 560px)']) {
      const block = rule(media).slice(`@media ${media} {`.length);
      expect(block).not.toContain(':has(');
      expect(block).not.toMatch(/sp-close|min-width|button/);
    }
  });
});

// THE MENU'S GLOBE STEPS BACK BEHIND THE OPEN PROFILE (2026-12-13). The owner's rule (2026-11-02)
// is that no brighter band may cross the MATCHES WON line; the menu's ink is dimmed for it. The
// globe behind the menu is not part of that ink, and through the glass its dark disc and lit rim
// made the line's ground uneven again (web/e2e/menu-profile.ts measured 11.4/255 against a limit
// of 8). It now dims with the menu while the profile is open; over the Planet window (a visitor's
// profile) nothing changes.
describe('the menu globe behind the profile', () => {
  const planetCss = read('../src/online/world-planet.ts');
  it('dims behind the profile on the menu only, with no new layer or filter', () => {
    // On the canvas's PARENT: the planet writes its own light on the canvas itself (an inline
    // opacity, sphere/planet.ts paintFrame), which a rule on the canvas would lose to.
    const rule = /html\.has-sheet-profile #online-world-screen\[data-living-territory="menu"\] \.world-grid \{ opacity: \.3; \}/;
    expect(planetCss).toMatch(rule);
    const block = planetCss.slice(planetCss.search(rule), planetCss.search(rule) + 160);
    expect(block.split('}')[0]).not.toMatch(/filter|backdrop|:has\(/);
  });
});
