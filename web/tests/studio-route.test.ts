// CONTENT STUDIO — the page is its own route and its own build; the game never carries it.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GLYPH_CHARS } from '../src/player/led-cells.js';
import { RIVAL_POOLS } from '../src/player/led-flavour.js';
import { VOICE } from '../../src/studio/voice.js';
import { PALETTE } from '../src/ui/recorded.js';
import { buildScript, COLUMN, FORMATS, FRAME, TEXT_COLUMN, hooksFor } from '../../src/studio/script.js';
import { momentsFor } from '../../src/studio/planner.js';
import type { Moment } from '../../src/studio/moments.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(resolve(here, path), 'utf8');
const library = JSON.parse(read('../studio-data/moments.json')) as { moments: Moment[] };

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = resolve(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|css|html)$/.test(name) ? [path] : [];
  });

describe('the Content Studio route', () => {
  it("the game's offline worker steps aside for /content/ before it answers a navigation", () => {
    const worker = read('../public/futa04-sw.js');
    const at = worker.indexOf('(?:content|clip)(');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(worker.indexOf('if (req.mode'));
    const guard = /\/(?:content|clip)(\/|$)/;
    for (const path of ['/content/', '/content', '/test/content/', '/test/content/assets/x.js', '/clip/']) expect(guard.test(path), path).toBe(true);
    for (const path of ['/', '/test/', '/index.html', '/assets/contents-1.js', '/test/assets/clipboard.js']) expect(guard.test(path), path).toBe(false);
  });

  it('is its own build: the game build has no studio entry, and the game never imports the studio', () => {
    expect(read('../vite.studio.config.ts')).toContain("'./dist/content'");
    const game = read('../vite.config.ts');
    expect(game).not.toContain('content/index.html');
    expect(game).not.toContain('studio');
    const studio = resolve(here, '../src/studio');
    for (const file of sources(resolve(here, '../src'))) {
      if (file.startsWith(studio)) continue;
      const text = readFileSync(file, 'utf8');
      expect(/from '[^']*\/studio\//.test(text) || /import\('[^']*\/studio\//.test(text), `${file} imports the studio`).toBe(false);
      expect(text.includes('mp4-muxer'), `${file} uses the muxer`).toBe(false);
      expect(text.includes('studio-data'), `${file} reads the moment library`).toBe(false);
    }
    expect(read('../index.html')).not.toMatch(/content\/|Content Studio/);
  });

  it('is hidden from search engines and carries no install manifest', () => {
    const page = read('../content/index.html');
    expect(page).toMatch(/<meta name="robots" content="noindex, nofollow/);
    expect(page).not.toContain('manifest');
    expect(page).not.toContain('serviceWorker');
  });

  it('opens for everyone: no sign-in and no question to a server before the studio loads', () => {
    // owner, 2026-12-02: "make it everyone can access it, no admin needed"
    const entry = read('../content/entry.ts');
    expect(entry).toContain("import('../src/studio/main.js')");
    expect(entry).not.toMatch(/ownerGate|refused|session\(|Sign in/);
    expect(read('../content/index.html')).not.toMatch(/who you are|sign in/i);
    // the page itself never says who is signed in, because nobody has to be
    expect(read('../src/studio/main.ts')).not.toMatch(/Signed in as|hooks\.owner/);
  });

  it('keeps one optional extra for a device that holds an admin sign-in: visits per clip, on request', () => {
    const visits = read('../content/visits.ts');
    // finding out whether the button can be offered asks the server nothing
    const offer = visits.slice(visits.indexOf('export const adminVisits'), visits.indexOf('return async'));
    expect(offer).not.toMatch(/fetch|\.get\(|\.session\(/);
    expect(offer).toContain('if (!base || !found) return null;');
    // and the only route it ever reads is the week's sources
    expect(visits.match(/\/v1\/admin\/[a-z]+/g)).toEqual(['/v1/admin/today']);
    // an address in the link can never stand in for the build's own server
    expect(visits).not.toContain('?api=');
    expect(visits).not.toMatch(/searchParams|location\.search/);
  });

  it('carries its own copy of the game sounds, because the game beside it at the root may be older', () => {
    const build = readFileSync(resolve(here, '../../scripts/build-studio.mjs'), 'utf8');
    expect(build).toContain("cpSync('web/public/audio/fx', 'web/dist/content/audio/fx', { recursive: true });");
    // the game's player looks for its takes beside the page it runs on
    expect(read('../src/ui/recorded.ts')).toContain("new URL(SFX_FOLDER, document.baseURI)");
    expect(readFileSync(resolve(here, '../../scripts/check-channel-assets.mjs'), 'utf8')).toContain('content/audio/fx/glass.mp3');
  });

  it('is published at the site root, never under /test/', () => {
    const composer = readFileSync(resolve(here, '../../scripts/compose-test-route.mjs'), 'utf8');
    expect(composer).toContain("const published = join(site, 'content');");
    expect(composer).toContain('renameSync(studio, published);');
  });
});

describe('the Content Studio shows only the released game', () => {
  it('you wear Garden, the opponent a random set per clip, and it never reads a skin choice or an experimental mode', () => {
    const capture = read('../src/studio/capture.ts');
    // OWNER CHANGED THE RULE (2026-12-03: "make it have random skins for the opponent, all clips --
    // player's always garden, opp always any random one"): this pinned Garden against Volcano.
    // OWNER CHANGED THE RULE AGAIN (2026-12-06, clip idea 4, "do all 1-4"): you are still Garden,
    // except in a clip that shows off an earned set; the script names it, never the viewer's choice.
    expect(capture).toContain('setFaSides(mine, theirs);');
    // (2026-12-10: the same line with one more argument, `urgent`, for the queue the photographs now
    // wait in; who wears what is unchanged)
    expect(capture).toContain("export const captureBoard = (states: readonly State[], pxWidth: number, theirs: TerritoryId = 'ash', mine: TerritoryId = 'forest', o: { urgent?: boolean } = {}): Promise<BoardShots> =>");
    expect(capture).toContain("export const clipOpponentSkin = (seed: number, mine: TerritoryId = 'forest'): TerritoryId => practiceOpponentSkin(mine, seed);");
    const painter = read('../src/studio/render.ts');
    expect(painter).toContain("const mine = script.set ?? 'forest';");
    expect(painter).toContain('const theirs = clipOpponentSkin(script.scenes[0]?.states[0]?.seed ?? 0, mine);');
    expect(painter).toContain('captureBoard(scene.states, boardPx, theirs, mine, o)');
    expect(capture).not.toMatch(/skinChoice|localStorage|browserStorage/);
    // OWNER CHANGED THE RULE (2026-12-03): the recipe painter (ui/tileSkins.ts) is removed, so there is
    // nothing left to switch off; every skin is a picture set and the line above pins the released one.
    expect(capture).not.toContain('tileSkins');
    for (const file of sources(resolve(here, '../src/studio'))) {
      const text = readFileSync(file, 'utf8');
      for (const banned of ['skinChoice', 'skin-switch', '/experimental/', '/poker/', '/spores/', 'lab-mode', 'art-lab']) expect(text.includes(banned), `${file} reaches ${banned}`).toBe(false);
    }
  });
});

describe('the background of a clip', () => {
  it('is one picture, edge to edge, with a glow behind the board that nothing can cut', () => {
    // owner, 2026-12-02: "I miss the glow behind the board. But it was cut to square rather than
    // smooth. Bring it back but blur it nicely into whatever's around."
    const painter = read('../src/studio/render.ts');
    // the board is drawn on its own clear layer and laid over the background
    expect(painter).toContain('const layer = boardLayer(');
    expect(painter).toContain('g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);');
    // the spotlight shades board pixels only; a close-up's edges fade by transparency, not colour
    expect(painter).toContain("g.globalCompositeOperation = 'source-atop';");
    expect(painter).toContain("lg.globalCompositeOperation = 'destination-out';");
    // the glow is worked out for every pixel of the whole frame from its distance to the board's
    // outline, in fractions of a level, and dithered: no gradient object, no clip, no band
    const backdrop = painter.slice(painter.indexOf('const drawBackdrop'), painter.indexOf('const drawFlare'));
    // (`dy`: the same picture is built once more for a cover, where the board stands lower)
    expect(backdrop).toContain('const glow = glowAt(x + 0.5, y + 0.5, dy);');
    expect(backdrop).toContain('const grain = noise() - noise();');
    expect(backdrop).toContain('for (let y = 0, i = 0; y < FRAME.h; y++)');
    expect(backdrop).not.toMatch(/Gradient|\.clip\(|\.rect\(/);
    // (the distance rule moved to src/studio/cover.ts, shared with the cover: tests/studio/cover.test.ts)
    expect(painter).toContain('const d = boardDistance(x, y, dy);');
  });

  it('feels an impact in the light behind the board, never as a flash over the whole picture', () => {
    const painter = read('../src/studio/render.ts');
    const frame = painter.slice(painter.indexOf('export const drawFrame'));
    // the flare is drawn straight after the background and before the board's layer
    expect(frame.indexOf('drawFlare(')).toBeGreaterThan(frame.indexOf('drawBackdrop(g);'));
    expect(frame.indexOf('drawFlare(')).toBeLessThan(frame.indexOf('const layer = boardLayer('));
    // nothing fills the whole frame with light after the board is down
    const after = frame.slice(frame.indexOf('g.drawImage(layer, 0, band.top'));
    expect(after).not.toContain('fillRect(0, 0, FRAME.w, FRAME.h)');
    // an impact presses the board; it does not jitter it sideways
    const view = painter.slice(painter.indexOf('const viewAt'), painter.indexOf('const drawHexOf'));
    expect(view).toContain('AN IMPACT IS A PRESS, NOT A SHAKE');
    expect(view).not.toMatch(/Math\.sin\(dt/);
  });
});

describe('the count over a cut', () => {
  // OWNER CHANGED THE RULE (2026-12-03): "no underscore under the -2 or -10 points and different
  // color green for players benefit points and red for opponent". (Before: the board's ivory, a muted
  // warm red for a loss, and a hairline rule under a count of three or more.)
  const painter = read('../src/studio/render.ts');
  const counts = painter.slice(painter.indexOf('  // THE COUNT, in the game\'s own form'), painter.indexOf('// ---- the hand'));
  const hue = (hex: string): { h: number; l: number } => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min || 1;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, l: (max + min) / 2 };
  };

  it('is green when it is good for the player and red when it is good for the opponent', () => {
    const ink = /export const COUNT_INK = Object\.freeze\(\{ good: '(#[0-9a-f]{6})', bad: '(#[0-9a-f]{6})' \}\);/.exec(painter)!;
    const good = hue(ink[1]!);
    const bad = hue(ink[2]!);
    expect(good.h).toBeGreaterThanOrEqual(85);
    expect(good.h).toBeLessThanOrEqual(140);
    expect(bad.h <= 15 || bad.h >= 350).toBe(true);
    // light enough to read on the board's grass and on its stone
    expect(good.l).toBeGreaterThanOrEqual(0.6);
    expect(bad.l).toBeGreaterThanOrEqual(0.6);
    expect(counts).toContain('g.fillStyle = COUNT_INK[c.tone];');
    // which is which is the script's: good is the player's gain or the opponent's loss
    expect(read('../../src/studio/script.ts')).toContain("tone: (side === 0) === n > 0 ? 'good' : 'bad',");
    // and nothing else borrows the count's ink
    expect(painter.split('COUNT_INK').length - 1).toBe(2);
  });

  it('has nothing drawn under the figures', () => {
    expect(counts).toContain('g.fillText(text, x, y + dy);');
    expect(counts).not.toMatch(/fillRect|lineTo|stroke\(|ruled/);
  });
});

describe('the site name on a clip', () => {
  const painter = read('../src/studio/render.ts');

  it('is set in the game menu’s own title face, everywhere it appears', () => {
    const fonts = read('../src/fonts-futa04.css');
    // the menu: Besley 800, upper case, tight
    expect(fonts).toMatch(/#menu \.title \{[^}]*font-weight: 800;[^}]*text-transform: uppercase;[^}]*letter-spacing: -\.03em;/);
    expect(painter).toContain("const NAME_FACE = \"'Besley', Georgia, serif\";");
    expect(painter).toMatch(/g\.font = `800 \$\{[^`]+\}px \$\{NAME_FACE\}`/);
    expect(painter).toContain("letterSpacing = '-0.03em'");
    expect(painter).toContain("site: 'FUTASAKU.COM'");
    // owner, 2026-12-02: the address at the end of a clip was still in the display's dots
    expect(painter).not.toMatch(/drawLedLines\(g, \[END_LINES\.site\]/);
    // (under the board by drawSiteName; on the end card by drawNameLine, the same face set to a width)
    expect(painter).toContain('drawSiteName(g, box.x + box.w / 2,');
    expect(painter).toContain('drawNameLine(lg, END_LINES.site, -0.03, box.w / 2, 30 + site.cap, W);');
  });

  it('is bigger on the end card than under the board, and as wide as words may safely be', () => {
    const card = painter.slice(painter.indexOf('const drawEndWords'), painter.indexOf('const drawEndCard'));
    // its ink is the block's width, and the block is as wide as words may be beside the button rail
    expect(painter).toContain('export const END_BLOCK = Object.freeze({ width: TEXT_COLUMN.width, gap: 48, centre: PLANET_DISC.cy });');
    expect(card).toContain('const site = nameSize(g, END_LINES.site, -0.03, W);');
    // (under the board the name is 30 px tall; at this width its capitals are about twice that)
    expect(TEXT_COLUMN.width).toBeGreaterThanOrEqual(700);
    // and no display plate behind it any more
    expect(card).not.toContain('drawPlate(');
  });
});

describe('the words of the end card', () => {
  // OWNER CHANGED THE RULE (2026-12-02): "Delete free no download and put Futasaku.com under the kanji
  // logo. No em dash. No hairline divider." (Before: mark, line, address, FREE. NO DOWNLOAD., and a
  // hairline over "OPEN BETA — SIGN UP NOW". A second foot line, "Android and iOS soon", was asked
  // for and taken out again the same day.)
  // OWNER CHANGED THE RULE (2026-12-03): "make sure the end screen is always nicely spaced out and
  // aligned and look very designed", and then: "group kanji logo, futasaku.com and small board big
  // decisions, have it centered in the planet, and then make the planet be in the centre of the
  // screen vertically too, and then open beta sign up now is centered vertically too in the space
  // that's left under the planet". (Before: fixed heights for the mark, the address and the line,
  // each its own width, the planet above the middle of the frame, and the foot just above where the
  // platforms write the caption. The foot now stands lower than that line: the owner's choice.)
  // What the picture really measures is checked in the browser (web/e2e/content-studio.ts).
  const painter = read('../src/studio/render.ts');
  const planet = read('../src/studio/planet.ts');
  const foot = painter.slice(painter.indexOf('const drawEndFoot'), painter.indexOf('/** How much of the frame the end card covers'));
  const words = painter.slice(painter.indexOf('const drawEndWords'), painter.indexOf('const drawEndCard'));
  const disc = /PLANET_DISC = Object\.freeze\(\{ cx: (\d+), cy: (\d+), radius: (\d+) \}\)/.exec(planet)!.slice(1).map(Number) as [number, number, number];

  it('reads mark, FUTASAKU.COM straight under it, the line, and the foot, in that order', () => {
    const order = ['art.wordmark', 'drawNameLine(lg, END_LINES.site', 'END_LINES.tagline) {', 'drawEndFoot('].map((x) => words.indexOf(x));
    expect(order.every((x) => x > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('has no "free, no download", no em dash and no hairline', () => {
    expect(painter).not.toMatch(/NO DOWNLOAD|free:/);
    const lines = painter.slice(painter.indexOf('export const END_LINES'), painter.indexOf('export const END_BLOCK'));
    // Launch 1.0 (owner, 2026-12-15): the beta foot is retired; the game is out.
    expect(lines).toContain("foot: 'OUT NOW · PLAY TODAY',");
    expect(lines.replace(/\/\*\*?[^]*?\*\//g, '')).not.toMatch(/BETA|SIGN UP/);
    expect(lines.replace(/\/\*\*[^]*?\*\//g, '')).not.toMatch(/[—–]/);
    expect(foot).not.toMatch(/fillRect|lineTo|stroke\(/);
    expect(words).not.toMatch(/fillRect\(cx|lineTo|stroke\(/);
    // the line that was taken out stays out
    expect(painter).not.toMatch(/soon:|drawMark|@android|@apple/);
  });

  it('sets the foot in the menu\'s own face, never in the display\'s dots', () => {
    // (owner, 2026-12-06, clip idea 4: the foot is "OPEN BETA · SIGN UP NOW", or how an earned set
    // is yours in a clip that shows one off; one line either way, the same face, the same width)
    expect(foot).toContain('drawNameLine(g, text, 0.035, COLUMN.centre,');
    expect(painter).toContain('const footOf = (script: ClipScript): string => (script.set ? setFoot(script.set).name : END_LINES.foot);');
    expect(painter.match(/drawEndWords\(g, art, [^;]*, footOf\(script\)\);/g)).toHaveLength(2);
    expect(painter).toMatch(/const drawNameLine = [^]*?g\.font = `800 \$\{at\.size\.toFixed\(2\)\}px \$\{NAME_FACE\}`;/);
    expect(foot).not.toMatch(/drawLedLines|ledSprite/);
  });

  it('is one column: every row the same width, the same air between rows, all on the centre line', () => {
    // ONE WIDTH: the mark, the address, the line's longer row and the foot are set to the block's width
    expect(words).toContain('const W = END_BLOCK.width;');
    expect(words).toContain('const k = W / ink.w;');
    expect(words).toContain('const site = nameSize(g, END_LINES.site, -0.03, W);');
    expect(words).toContain('const led = Math.round((W / Math.max(...END_LINES.tagline.map((line) => ledInk(line).w))) * 100) / 100;');
    expect(foot).toContain('END_BLOCK.width);');
    // measured from the ink, never from a box around it
    expect(painter).toContain('m = { left: box.actualBoundingBoxLeft, ink: box.actualBoundingBoxLeft + box.actualBoundingBoxRight || 1 };');
    expect(painter).toContain('const markInk = (img: HTMLImageElement): InkBox => {');
    // ONE GAP: after the mark, after the address, and between the rows of the line
    expect(words).toContain('y += markH + gap;');
    expect(words).toContain('y += site.cap + gap;');
    expect(words).toContain('y += row + gap;');
    expect(words.split('END_BLOCK.gap').length - 1).toBe(1);
    // ON THE CENTRE LINE
    expect(words).toContain('const cx = COLUMN.centre;');
    expect(COLUMN.centre).toBe(FRAME.w / 2);
  });

  it('stands in the middle of the planet, the planet in the middle of the frame, the foot in the middle of the space under it', () => {
    expect(disc[0]).toBe(FRAME.w / 2);
    expect(disc[1]).toBe(FRAME.h / 2);
    expect(painter).toContain('centre: PLANET_DISC.cy });');
    expect(words).toContain('const total = (ink ? markH + gap : 0) + site.cap + rows * (gap + row);');
    expect(words).toContain('let y = END_BLOCK.centre - total / 2;');
    expect(painter).toContain('export const END_FOOT = Object.freeze({ middle: (PLANET_DISC.cy + PLANET_DISC.radius + FRAME.h) / 2 });');
    expect(foot).toContain('END_FOOT.middle + cap / 2 + 14 * (1 - arrive), END_BLOCK.width);');
    // the block fits inside the disc, with the foot clear below it
    expect(TEXT_COLUMN.width / 2).toBeLessThan(disc[2] * 0.8);
    expect((disc[1] + disc[2] + FRAME.h) / 2 - 40).toBeGreaterThan(disc[1] + disc[2]);
  });
});

describe('the planet behind the end card', () => {
  // owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
  // simulated taken around 65% of the planet by 40 players total ... Similar style as main menu in game."
  const planet = read('../src/studio/planet.ts');
  const game = read('../src/sphere/planet.ts');
  const painter = read('../src/studio/render.ts');

  it('is drawn by the game\'s own planet renderer, from the simulated world', () => {
    expect(planet).toContain("import { EYE, PlanetRenderer, discRadius, projection } from '../sphere/renderer.js';");
    expect(planet).toContain("import { groundOf } from '../sphere/ground.js';");
    // (2026-12-10: `let`, because it is built again, the same way, when a phone gives the graphics
    // context back; see "one stage, one photograph at a time" below)
    expect(planet).toContain('let renderer = new PlanetRenderer(canvas, sphere, north);');
    expect(planet.match(/new PlanetRenderer\(canvas, sphere, north\)/g)).toHaveLength(2);
    expect(planet).toContain('const claims = simulateWorld({ sphere, map });');
    expect(planet).toContain('const before = groundOf(sphere, map, { cells: [], claims, me: null, growAnywhere: true });');
    // nothing of the planet is painted by hand: no 2D drawing of tiles, no shader of its own
    expect(planet).not.toMatch(/gl\.|createProgram|beginPath|fillRect/);
  });

  it('stands the way it stands behind the menu (zoom and pose), only quieter', () => {
    const num = (source: string, name: string): number => Number(new RegExp(`const ${name} = ([.\\d]+);`).exec(source)![1]);
    expect(num(planet, 'MENU_ZOOM')).toBe(num(game, 'MENU_ZOOM'));
    // OWNER CHANGED THE RULE (2026-12-02): "the planet becomes the background but with lower opacity
    // than your screenshots, so it's a bit quieter". (It was the menu's own light, .9.)
    const light = num(planet, 'PLANET_LIGHT');
    expect(light).toBeLessThanOrEqual(num(game, 'MENU_LIGHT') * 0.65);
    expect(light).toBeGreaterThanOrEqual(0.4);
    // the menu's own tilt (sphere/planet.ts menuPose)
    expect(game).toContain('const tilt = Math.sin(.55), roll: Quat = [tilt * .6, tilt * .8, 0, Math.cos(.55)];');
    expect(planet).toContain('const pose = multiply([tilt * 0.6, tilt * 0.8, 0, Math.cos(0.55)], homeQuat(sphere, map, \'0,0\') as Quat);');
    expect(planet).toContain('const tilt = Math.sin(0.55);');
  });

  it('wears colours only: no tile pictures are loaded or given to the renderer', () => {
    // OWNER CHANGED THE RULE (2026-12-03): "on the planet, don't show skins, just do the colours,
    // it'll look cleaner." (Before: the game's four-set atlas of Forest, Ash, Water and Toxic; before
    // that the six-set one with Kingdom and Dungeon.) Without an atlas the game's renderer draws
    // every land in its plain colour.
    expect(planet).not.toMatch(/faPlanetAllUrl|forestAsh|setTiles|new Image\(/);
    const world = read('../../src/studio/world.ts');
    expect(world).not.toMatch(/SIM_SETS|skinned/);
    expect(world).toContain("colour: TILE_COLOURS[colourOf.get(p)!]!.css, skin: null });");
    expect(read('../src/sphere/renderer.ts')).toContain('gl.uniform1f(this.u.uTilesOn!, this.tileTexture ? 1 : 0);');
  });

  it('is made once and shared, lies under the words, and is never the reason a clip cannot be made', () => {
    expect(planet).toContain('export const loadEndPlanet = (): Promise<EndPlanet | null> => (made ??= build());');
    expect(planet).toMatch(/\} catch \{\s+return null;/);
    const card = painter.slice(painter.indexOf('const drawEndCard'), painter.indexOf('// ---- a won game\'s ending'));
    const at = card.indexOf('art.planet.paint(');
    expect(at).toBeGreaterThan(-1);
    expect(card).toContain('if (art.planet) {');
    expect(card).toContain('alpha: a.full * PLANET_LIGHT');
    // under the mark, the address, the line and the foot
    expect(card.indexOf('drawEndWords(')).toBeGreaterThan(at);
  });
});

describe('a won game\'s tile goes to the planet', () => {
  // owner, 2026-12-02: "the board slowly transforms into a tile and flies to the planet being placed
  // there. And then the planet becomes the background ... No extra words."
  const planet = read('../src/studio/planet.ts');
  const painter = read('../src/studio/render.ts');
  const ending = painter.slice(painter.indexOf('const drawWinEnding'), painter.indexOf('const drawSafeZones'));

  it('lands on the simulated world\'s free tile, which then wears the game\'s own ring for a chosen tile', () => {
    expect(planet).toContain('const landing = landingTile(claims, { sphere, map });');
    expect(planet).toContain('const after = groundOf(sphere, map, { cells: [], claims: [...claims, { cellId: landing, ...SIM_YOU }], me: SIM_YOU.ownerId, growAnywhere: true });');
    // (the ring is the won tile's alone: a tile lost to the land beside it wears none)
    expect(planet).toContain('renderer.setGround(lost ? taken : mine ? after : before, mine && !lost ? landingCell : null, []);');
    expect(planet).toContain('const landQ = homeQuat(sphere, map, landing) as Quat;');
  });

  it('flies the planet\'s own picture of that tile, so what lands is what is then there', () => {
    expect(planet).toContain('renderer.render(landQ, zoomFor(SHOT_PX), 0, [0, 0], frame);');
    expect(ending).toContain('g.drawImage(planet.tile,');
    // the view is close enough at the landing for the tile to be seen: at least a seventh of the frame's width
    const px = Number(/export const LANDING_TILE_PX = (\d+);/.exec(painter)![1]);
    expect(px).toBeGreaterThanOrEqual(150);
    expect(ending).toContain('const near = planet.zoomFor(LANDING_TILE_PX);');
  });

  it('ends on the same quiet planet and the same words as every other clip, and writes nothing else', () => {
    expect(ending).toContain('drawEndWords(');
    expect(ending).toContain('PLANET_LIGHT');
    expect(ending).not.toMatch(/drawLedLines|fillText|drawPlate\(/);
    // it is its own branch of the frame: the plain card is not drawn over it
    expect(painter).toContain('if (ending >= 0) drawWinEnding(g, script, art, t, layer, space, view);\n  else drawEndCard(g, script, art, t, end);');
  });

  it('melts the board\'s own jagged edge into the tile\'s six straight ones, the picture drawn in with it', () => {
    // owner, 2026-12-03: "make the transition from hex edges edge of the board into a smooth edges
    // of the tile during the flight look great too"
    // the outline is found from the board's own hexes: the edges only one hex has
    expect(painter).toContain('const boardOutline = (shots: BoardShots): Outline | null => {');
    expect(painter).toContain('edges.set(id, edges.has(id) ? null : [u, v]);');
    // every point of it moves from the jagged edge to the straight one
    expect(ending).toContain('const out = lerp((pt.r / outline.reach) * r, hexEdge(pt.a) * r, melt);');
    // and the picture goes with the edge (slices carried by it), never just cut by a straight clip
    expect(ending).toContain('g.transform(ma, mb, mc, md, me, mf);');
    expect(ending).toContain('g.drawImage(layer, 0, band.top, FRAME.w, band.bottom - band.top);');
    // a hexagon standing on a point: straight edges, the corners 60 degrees apart
    expect(painter).toContain('const hexEdge = (a: number): number => {');
  });

  it('keeps the player\'s tile in sight once the view has pulled back', () => {
    // the planet rests turned so the tile is in the open part of the disc under the words
    expect(planet).toContain('restQ: (since) => {');
    expect(planet).toContain('spot: (q, zoom) => {');
    expect(ending).toContain('planet.mix(planet.landQ, planet.restQ(u - w.pullFrom), pull)');
    expect(ending).toContain('const spot = planet.spot(q, zoom);');
    // (a won game's light; a lost game has none left to keep in sight)
    expect(ending).toContain('if (!lost && rest && pull > 0) beacon(rest,');
  });

  it('turns the same ending over for a lost game: the lit tile is there first, and is taken', () => {
    // owner, 2026-12-03: "when clip is lost ... make it loose a tile rather than grow ... reusing
    // what we have, but make it loosing the tile on the planet"
    expect(planet).toContain('claims: [...claims, { cellId: landing, ...takerOf(claims, landing, { sphere, map }) }], me: null');
    expect(ending).toContain('const lost = !!w.lost;');
    expect(ending).toContain('mine: !landed, taken: landed');
    expect(ending).toContain('if (lost) g.drawImage(planet.takenTile,');
    expect(ending).toContain('if (lost && seen && !landed) beacon(seen,');
  });

  it('still makes a clip where the planet cannot be drawn', () => {
    expect(ending).toContain('if (planet) {');
    expect(ending).toContain('if (!planet || alpha <= 0.004) return;');
  });
});

describe('the display on a clip', () => {
  it('speaks in the game\'s own voice: every line is one of the game\'s, word for word', () => {
    // owner, 2026-12-02: "borrow some of the personality of the dot (the character inside display)"
    expect(Object.keys(VOICE).sort()).toEqual(Object.keys(RIVAL_POOLS).sort());
    for (const kind of Object.keys(VOICE) as (keyof typeof VOICE)[]) {
      expect([...VOICE[kind].lines], kind).toEqual([...RIVAL_POOLS[kind].lines]);
      expect(VOICE[kind].tone, kind).toBe(RIVAL_POOLS[kind].tone);
      // and every line can be written in the display's alphabet
      for (const line of VOICE[kind].lines) for (const ch of line.toUpperCase()) expect(ch === ' ' || GLYPH_CHARS.has(ch), `${kind}: "${line}" (${ch})`).toBe(true);
    }
  });

  it('lights its neutral words in a warm amber, a little smaller and softer than before', () => {
    // owner, 2026-12-02: "the dots are a bit too bright, a bit yellowish rather than so bright white"
    const painter = read('../src/studio/render.ts');
    const ink = /const NEUTRAL_INK = \{ fill: '#([0-9a-f]{6})'/.exec(painter)?.[1] ?? '';
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(ink.slice(i, i + 2), 16));
    // yellowish: clearly more red and green than blue, and never near white
    expect(r! - b!).toBeGreaterThanOrEqual(90);
    expect(g! - b!).toBeGreaterThanOrEqual(60);
    expect(Math.max(r!, g!, b!)).toBeLessThan(245);
    expect(painter).toContain("const ink = tone === 'ivory' || tone === 'amber' ? NEUTRAL_INK : LED_INK[dot.tone];");
    const dot = /const DOT = \{ radius: ([0-9.]+), glow: ([0-9.]+) \}/.exec(painter)!;
    expect(Number(dot[1])).toBeLessThan(1.3);
    expect(Number(dot[2])).toBeLessThan(3.6);
  });
});

describe('the film grain on a clip', () => {
  it('is the game\'s one grain, painted last, over everything', () => {
    // owner, 2026-12-02: "on top of everything we put the same grain we put everywhere in game"
    const painter = read('../src/studio/render.ts');
    // the very function the game's replay videos use, which paints the game's own tile at its own strength
    expect(painter).toContain("import { paintReplayFilm, warmReplayFilm } from '../replay/poster.js';");
    const film = read('../src/replay/poster.ts');
    expect(film).toContain("import { FILM_GRAIN_OPACITY, FILM_GRAIN_URL } from '../player/atmosphere.js';");
    expect(film).toContain('g.globalAlpha = FILM_GRAIN_OPACITY * gain;');
    expect(read('../src/player/atmosphere.ts')).toMatch(/#futa04-film-grain \{[^}]*opacity: \.085;/);
    // it is the last thing painted in a frame: after the end card, before only the preview's safe-zone guide
    const frame = painter.slice(painter.indexOf('export const drawFrame'));
    const grain = frame.indexOf('paintReplayFilm(g, FRAME.w, FRAME.h, o.film ?? 1);');
    expect(grain).toBeGreaterThan(frame.indexOf('drawEndCard(g, script, art, t, end);'));
    expect(grain).toBeGreaterThan(frame.indexOf('drawHand('));
    expect(grain).toBeGreaterThan(frame.indexOf('drawTexts('));
    const after = frame.slice(grain + 10);
    expect(after.match(/\bdraw[A-Z]\w+\(/g)).toEqual(['drawSafeZones(']);
    // and it is ready before the first frame is painted
    expect(painter).toContain('await warmReplayFilm();');
  });

  it('survives the video encoder the way the game\'s own replay videos do', () => {
    const exporter = read('../src/studio/export.ts');
    expect(exporter).toContain("import { matchReplayFilm } from '../replay/film-calibration.js';");
    expect(exporter).toContain('drawFrame(g, script, art, frameTime(script, speed, fps, i), { film: keyFrame ? film.key : film.frame });');
    // the cover picture and the preview carry the game's own strength, never a lifted one
    // (owner, 2026-12-06: the cover is a picture of its own now, no longer the clip's first frame)
    expect(exporter.slice(exporter.indexOf('const paintCover'), exporter.indexOf('const gridCut'))).toContain('drawCover(g, script, art);');
  });
});

describe('the cover picture', () => {
  // owner, 2026-12-06 (clip idea 1): "covers that survive the profile grid". The layout and its
  // reasons are held by tests/studio/cover.test.ts; these hold the painter, the exporter and the page to it.
  const painter = read('../src/studio/render.ts');
  const cover = painter.slice(painter.indexOf('export const drawCover'), painter.indexOf('export const drawFrame'));
  const exporter = read('../src/studio/export.ts');
  const page = read('../src/studio/main.ts');

  it('is painted from the clip\'s own parts, at the cover\'s layout', () => {
    // the background's glow follows the board to where it stands on a cover
    expect(cover).toContain('drawBackdrop(g, COVER.shift);');
    // the whole board, at the clip's biggest moment, standing lower by the cover's shift
    expect(cover).toContain('const t = coverMoment(script);');
    expect(cover).toContain('drawBoard(lg, script, art, shot, t, true);');
    expect(cover).toContain('g.drawImage(layer, 0, band.top + COVER.shift, FRAME.w, band.bottom - band.top);');
    // the hook, on the same plate in the same dots, only bigger
    expect(cover).toContain('drawPlate(g, COVER.hook, 3.2, 1);');
    expect(cover).toContain('drawLedLines(g, hook.lines, hook.tone, COVER.hook, COVER.ledMax, 1, 1, 17, hook.tones);');
    // nothing of a clip's page that a grid would cut: no top mark, no cards, no site name at the foot
    expect(cover).not.toMatch(/drawTopMark|drawHand|drawWatermark|drawBars/);
    // and the game's film grain last, like every frame
    const grain = cover.indexOf('paintReplayFilm(g, FRAME.w, FRAME.h, o.film ?? 1);');
    expect(grain).toBeGreaterThan(cover.indexOf('drawCoverMark(g, art);'));
    expect(grain).toBeGreaterThan(cover.indexOf('drawCoverSeries(g, script);'));
  });

  it('has one rule for where the board\'s light falls, in a clip and on its cover', () => {
    expect(painter).not.toContain('outsideBoard');
    expect(painter).toContain('const d = boardDistance(x, y, dy);');
  });

  it('leaves the video alone: frame 0 of the clip is still the clip', () => {
    const clip = exporter.slice(exporter.indexOf('export const exportClip'));
    expect(clip).toContain('const coverCanvas = paintCover(script, art);');
    expect(clip).toContain('drawFrame(g, script, art, frameTime(script, speed, fps, i)');
    expect(clip).not.toContain('drawCover(');
  });

  it('goes out with every clip, whole and as the 3:4 a grid keeps', () => {
    expect(exporter).toContain('const win = GRID_WINDOW.threeFour;');
    expect(exporter).toContain('const coverGrid = await jpeg(gridCut(coverCanvas));');
    expect(page).toContain('{ name: `covers/${item.clip.id}.jpg`, data: out.cover }, { name: `covers/${item.clip.id}-3x4.jpg`, data: out.coverGrid }');
    expect(page).toContain('files.set(`${name}-3x4.jpg`, out.coverGrid);');
    expect(read('../../scripts/studio-export.ts')).toContain('for (const cover of [`${made.name}.jpg`, `${made.name}-3x4.jpg`])');
  });

  it('can be seen and saved from the clip\'s panel, the share sheet straight from the tap', () => {
    expect(page).toContain("button(showCover ? 'Show the clip' : 'Show the cover'");
    expect(page).toContain("button('Save cover picture', () => saveCover(item), 'st-cover-save')");
    // a still picture is painted once, not on every frame of the preview's loop
    expect(page).toContain('if (coverPainted?.script === item.script && coverPainted.art === art && coverPainted.lines === safeZones) return;');
    // the picture is made when the panel opens, so the tap itself can open the share sheet
    const save = page.slice(page.indexOf('const saveCover = (item: Item): void => {'), page.indexOf('const rebuild = async'));
    const ask = save.indexOf('navigator.share({ files: [have] })');
    expect(ask).toBeGreaterThan(-1);
    expect(save.slice(save.indexOf('if (!canSharePicture()) {'), ask)).not.toMatch(/await |coverOf\(/);
    expect(page).toContain('warmCover(item);');
  });
});

describe('sharing a clip', () => {
  // owner, 2026-12-06: "taping export mp4 or share to TikTok doesn't do anything. We also need an
  // instagram button please" — one video per clip, a button per app, every step shown in the panel.
  const page = read('../src/studio/main.ts');
  const share = page.slice(page.indexOf('const share = (item: Item, target: ShareTarget): void => {'), page.indexOf('const saveVideo'));

  it('opens the share sheet straight from the tap, before anything else uses the tap', () => {
    // the share sheet is asked for before anything is awaited, and before the clipboard: a browser
    // only opens it from a tap, and may refuse it once something else has used the tap
    const ask = share.indexOf('navigator.share({ files: [have.file] })');
    expect(ask).toBeGreaterThan(-1);
    const before = share.slice(share.indexOf('const plan = sharePlan(canShareVideo(), have.sound);'), ask);
    expect(before).not.toMatch(/await |copyQuietly|copyWords|clipboard/);
    expect(share.indexOf('copyWords(item, target)')).toBeGreaterThan(ask);
  });

  it('copies the caption on the first tap, while the tap still counts', () => {
    const makeVideo = page.slice(page.indexOf('const makeVideo = '), page.indexOf('const share = (item: Item'));
    expect(makeVideo.indexOf('copyWords(item, target)')).toBeGreaterThan(-1);
    expect(makeVideo.indexOf('copyWords(item, target)')).toBeLessThan(makeVideo.indexOf('exportOne('));
  });

  it('copies the words of the app that was tapped (owner, 2026-12-06: each app gets its own words)', () => {
    // the two tests above were written for one caption for every app (`copyQuietly(item.kit.full)`);
    // the owner's change of 2026-12-06 gives each app its own, so the copy goes through `copyWords`
    const copyWords = page.slice(page.indexOf('const copyWords = '), page.indexOf('const holdsWordsFor'));
    expect(copyWords).toContain('copyQuietly(wordsToCopy(item.kit, target))');
    expect(page).not.toContain('copyQuietly(item.kit.full)');
    expect(share).toContain('makeVideo(item, target, ');
    expect(page.slice(page.indexOf('const saveVideo'), page.indexOf('const exportBatch'))).toContain('makeVideo(item, null, save)');
  });

  it('on a computer saves the file and opens the app\'s own page', () => {
    expect(share).toContain("window.open(UPLOAD_URL[target], '_blank', 'noopener');");
  });

  it('logs a shared clip as posted once per app, never over numbers already typed in', () => {
    expect(page).toContain('if (state.posts.some((p) => p.clipId === item.clip.id && p.platform === platform)) return false;');
    expect(share).toContain('markPosted(item, target)');
  });

  it('shows every message of an open clip in the clip\'s own panel, not behind it', () => {
    const note = page.slice(page.indexOf('const note = (text: string): void => {'), page.indexOf('const tabMake'));
    expect(note).toContain('panelLine.textContent = text;');
    expect(page).toContain('noteTarget = item;');
    expect(page).toContain('noteTarget = null;');
  });
});

describe('the Content Studio speaks only the game’s own language', () => {
  const scripts = FORMATS.flatMap((format) => {
    const moments = momentsFor(format, library.moments, new Set())!;
    return hooksFor(format, moments).map((_, v) => buildScript(format, moments, { number: 14, hookVariant: v }));
  });

  it('every sound is one of the game’s recorded sounds', () => {
    for (const s of scripts) for (const cue of s.sounds) expect(cue.name in PALETTE, `${s.id}: ${cue.name}`).toBe(true);
  });

  it('every word can be drawn by the game’s LED alphabet', () => {
    const drawable = (text: string): boolean => [...text].every((ch) => ch === ' ' || GLYPH_CHARS.has(ch));
    for (const s of scripts) for (const cue of s.texts) for (const line of cue.lines) expect(drawable(line), `${s.id}: "${line}"`).toBe(true);
    for (const line of ['SMALL BOARD.', 'BIG DECISIONS.', 'SMALL BOARD. BIG DECISIONS.', 'FUTASAKU.COM', 'FREE • NO DOWNLOAD', '0:30', '0:04', '3', '2', '1']) expect(drawable(line), line).toBe(true);
  });

  it('layers the drama from the game’s takes: a riser, rising notes, a heavier Blast, a soft tick', () => {
    const spot = scripts.find((s) => s.format === 'spot')!;
    expect(spot.sounds.some((c) => c.name === 'rise')).toBe(true);
    expect(spot.sounds.filter((c) => c.name === 'timer').length).toBe(3);
    const blast = library.moments.find((m) => m.kinds.includes('blast'))!;
    const flip = buildScript('flip', [blast], {});
    const hit = flip.sounds.filter((c) => c.name === 'blast' || (c.name === 'bomb' && c.bus === 'b'));
    expect(hit.map((c) => c.name).sort()).toEqual(['blast', 'bomb']);
    const notes = flip.sounds.filter((c) => c.name === 'paint').map((c) => c.step!);
    expect(notes.length).toBeGreaterThan(1);
    for (let i = 1; i < notes.length; i++) expect(notes[i]).toBeGreaterThanOrEqual(notes[i - 1]!);
  });
});

describe('the turn rim and the bloom light, as the game shows them', () => {
  // Owner, 2026-12-03: "the rim of the board during clips - follow behavior from game - so the rim is
  // highlighted only during player's turn"; "make available blooms on hand be visible as bloom ...
  // highlighted like in the game".
  const capture = read('../src/studio/capture.ts');
  const painter = read('../src/studio/render.ts');
  const css = read('../src/polish-075.css');

  it('photographs the rim apart from the board, so a clip can light it by turn', () => {
    // a shot of the board carries no rim
    expect(capture).toContain("'#studio-capture.shoot-board .planet-turn-rim, #studio-capture.shoot-board .planet-turn-glow { visibility: hidden !important; }'");
    expect(capture).toContain("stage().className = 'shoot-board';");
    // the rim is the game's own, styled as on the player's turn
    expect(capture).toContain("document.body.dataset.turn = 'you';");
    // and it is cut by what the game draws over it: the glow by the cells, the hairline by the homes
    expect(capture).toContain('under.drawImage(homes, 0, 0);');
    expect(capture).toMatch(/cut\.globalCompositeOperation = 'destination-out';/);
  });

  it("uses the game's own two strengths: the lamp on the player's turn, the quiet trace otherwise", () => {
    expect(css).toContain('html.v075 #board .planet-turn-rim { opacity: .1; }');
    expect(css).toContain("html.v075 body[data-turn='you'] #board .planet-turn-rim { opacity: 1; }");
    expect(css).toMatch(/\.planet-turn-glow \{[^}]*opacity: \.0286; \}/);
    expect(css).toContain("html.v075 body[data-turn='you'] #board .planet-turn-glow { opacity: .18; }");
    expect(css).toMatch(/stroke-width: 1\.15; opacity: \.88;/);
    expect(css).toContain("html.v075 body[data-turn='you'] #board .planet-turn-line { opacity: .95; }");
    // REWRITTEN (2026-12-20; the owner's standing ask that /content always shows the latest game look). This
    // pinned a copy of those numbers in the painter (`RIM_REST = { line: (0.1 * 0.88) / 0.95, glow:
    // 0.0286 / 0.18 }`). The share is now read off the game's own styles on the photographed board
    // (capture.ts `rimRest`), so the painter holds no number that could stay behind.
    expect(capture).toContain('rim = { glow, line, rest: rimRest(svg) };');
    expect(painter).toContain('g.globalAlpha = alpha * lerp(shots.rim.rest.line, 1, light);');
    expect(painter).not.toContain('RIM_REST');
  });

  it("lights a Bloom card in the Bloom's own aqua, with no contour line", () => {
    // the game's colour for a card picked toward a Bloom (player/information.css)
    expect(read('../src/player/information.css')).toContain('rgba(143, 211, 201,');
    expect(painter).toContain("const BLOOM_LIGHT = 'rgb(143,211,201)';");
    const glow = painter.slice(painter.indexOf('} else if (!lit && move.light > 0 && move.blooms.includes(card.id)'), painter.indexOf('} else if (lit) {'));
    expect(glow).toContain('g.fill();');
    expect(glow).not.toMatch(/stroke\(/);
  });

  it('melts a close-up away with no hard edge, and puts the mark above the display by its ink', () => {
    const frame = painter.slice(painter.indexOf('export const drawFrame'));
    expect(frame).toContain('for (const [gone, whole] of [[band.top, BOARD_HEAD + 6], [band.bottom, BOARD_FOOT + 6]] as const) {');
    expect(frame).toContain('drawTopMark(g, art, 1 - end.full);');
    const mark = painter.slice(painter.indexOf('const drawTopMark'), painter.indexOf('export const END_LINES'));
    expect(mark).toContain('const ink = markInk(img);');
    expect(mark).toContain('box.x + box.w / 2 - (ink.x + ink.w / 2) * k, box.y + box.h / 2 - (ink.y + ink.h / 2) * k');
  });
});

describe('the clip\'s opponent set', () => {
  it('is never Garden or Void, fixed per clip, and varies across clips', async () => {
    const { practiceOpponentSkin } = await import('../src/ui/practice-skin.js');
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) {
      const theirs = practiceOpponentSkin('forest', seed);
      expect(theirs).not.toBe('forest');
      expect(theirs).not.toBe('void');
      expect(practiceOpponentSkin('forest', seed)).toBe(theirs);
      seen.add(theirs);
    }
    expect(seen.size).toBe(6);
  });
});

describe('clips that show off an earned set', () => {
  // owner, 2026-12-06 (clip idea 4). The rule itself is held by tests/studio/clip-sets.test.ts.
  it('use the game\'s own sets, names and levels', async () => {
    const { EARNED_SKIN_LEVEL, SKIN_NAMES, SKINS_FOR_SALE, FREE_SKINS } = await import('../src/ui/skin-ids.js');
    const { EARNED_SETS, setFoot } = await import('../../src/studio/sets.js');
    expect(Object.fromEntries(EARNED_SETS.map((s) => [s.id, s.level]))).toEqual({ ...EARNED_SKIN_LEVEL });
    for (const s of EARNED_SETS) {
      expect(s.name).toBe(SKIN_NAMES[s.id]);
      expect([...SKINS_FOR_SALE, ...FREE_SKINS] as string[]).not.toContain(s.id);
      // "Level 30": the picker's own words for an earned set (src/strings.ts worldSkinAtLevel)
      expect(setFoot(s.id).name).toContain(`LEVEL ${s.level}`);
    }
    expect(read('../../src/strings.ts')).toContain('worldSkinAtLevel: (level: number) => `Level ${level}`,');
  });

  it('are off until the sets are live: the page\'s box starts from the one switch', () => {
    const page = read('../src/studio/main.ts');
    // the page remembers its settings (owner, 2026-12-09: "more flexible and more customisable"): the
    // box starts from what was last chosen, and a first visit from the one switch
    // (tests/studio/prefs.test.ts pins `defaultPrefs(setsLive).sets === setsLive`)
    expect(page).toContain('loadPrefs(SETS_LIVE)');
    expect(page).toContain("toggle('New sets', 'Every third clip wears Dune, Ocean or Void.', start.sets);");
    expect(page).toContain('sets: setsBox.checked');
    // a kept clip is rebuilt with the set its plan gave it, never by the box's state today
    expect(page).toContain('set: clip.set ?? null });');
    expect(page).toContain('set: item.clip.set ?? null });');
  });

  it('name the set on the loop\'s compact card too', () => {
    const painter = read('../src/studio/render.ts');
    expect(painter).toContain("drawLedLines(g, [script.set ? setFoot(script.set).led : END_LINES.footLed], 'green',");
  });
});

describe('one stage, one photograph at a time', () => {
  // owner, 2026-12-10: "not all the skin tile actually load - sometimes the board is empty and only the
  // tiles that grew show up on clips - fix this and see if there's any similar issues". Every clip's
  // board is photographed on ONE hidden stage; two photographs at once took it from each other. What
  // the pictures look like is checked in the browser suite (content-studio.ts, "EVERY TILE IN EVERY
  // PICTURE"); these lines pin that no door goes round the queue or the check.
  const capture = read('../src/studio/capture.ts');
  const page = read('../src/studio/main.ts');

  it('every photograph waits its turn, is looked at, and is taken once more before it is refused', () => {
    expect(capture).toContain('const lane = makeLane(STALL_MS);');
    expect(capture).toContain('lane.run(async (turn) => {');
    // the stage is touched by `photograph` alone, and `photograph` is called from inside the queue alone
    expect(capture.match(/photograph\(/g)).toHaveLength(1);
    expect(capture).toContain('const got = await photograph(states, pxWidth, theirs, mine, turn);');
    expect(capture).toContain('for (let attempt = 0; attempt < 2; attempt++) {');
    expect(capture).toContain('const verdict = shotsVerdict(');
    expect(capture).toContain("throw new Error(`the board's pictures did not come out whole (${why})`);");
  });

  it('a photograph never waits for a frame a hidden tab will not give', () => {
    expect(capture).toContain('if (document.hidden) {');
    expect(capture).toContain('const late = setTimeout(resolve, FRAME_WAIT_MS);');
    // the two bare waits this replaced must not come back
    expect(capture).not.toMatch(/new Promise(<void>)?\(\(r\) => requestAnimationFrame/);
  });

  it('the clip you opened goes first, and the gallery and the grid preview share one request', () => {
    expect(page).toContain('const art = await loadArt(item.script, 1300, { urgent: true });');
    expect(page).toContain('const art = await smallArt(item);');
    expect(page).toContain('art: () => smallArt(i) })));');
    // nobody else on the page asks for the small pictures on their own
    expect(page.match(/loadArt\([^)]*, 640\)/g)).toHaveLength(1);
  });

  it('a clip that did not load says so and offers another try; it is never shown as ready', () => {
    expect(page).toContain("detail.classList.add('failed');");
    expect(page).toContain('clipRetry.hidden = false;');
    expect(page).toContain("class: 'btn ghost st-btn small st-clip-retry'");
  });

  it('a picture that failed to download is asked for again and never remembered as broken', () => {
    const raster = read('../src/studio/raster.ts');
    expect(raster).toContain('if (!res.ok) throw new Error(`a board picture did not download (${res.status})`);');
    expect(raster).toContain('const mine = fetchPicture(key).catch(() => fetchPicture(key));');
    expect(raster).toContain('if (dataUrls.get(key) === mine) dataUrls.delete(key);');
    const painter = read('../src/studio/render.ts');
    expect(painter).toContain('(await loadImageOnce(url)) ?? (await loadImageOnce(url));');
    expect(painter).toContain('if (shared === mine) shared = null;');
    const reel = read('../src/studio/reel.ts');
    expect(reel).toContain('if (arts.get(script) === mine) arts.delete(script);');
  });

  it('a photograph is copied into a clip only once every picture in it was painted', () => {
    const raster = read('../src/studio/raster.ts');
    expect(raster).toContain('const unpainted = picturesUnpainted(sg.getImageData(0, pxHeight, pxWidth, strip).data, pxWidth, PROBE_PX, inks);');
    expect(raster).toContain("if (wait === undefined) throw new Error(`${unpainted} of the board's ${inks.length} pictures were not painted`);");
    // the board is copied from the checked sheet, after the loop, and from nowhere else
    expect(raster.match(/g\.drawImage\(sheet, 0, 0\);/g)).toHaveLength(1);
    // a browser that cannot paint the cells at all is not held to them
    expect(raster).toContain('if (pictures.length === 0 || !(await cellsWork())) return');
  });

  it('the pre-flight check says how many tiles were looked for', () => {
    expect(read('../src/studio/preflight.ts')).toContain("label: 'Every tile is in the picture'");
  });
});
