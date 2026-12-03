// CONTENT STUDIO — the page is its own route and its own build; the game never carries it.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GLYPH_CHARS } from '../src/player/led-cells.js';
import { RIVAL_POOLS } from '../src/player/led-flavour.js';
import { VOICE } from '../../src/studio/voice.js';
import { PALETTE } from '../src/ui/recorded.js';
import { buildScript, FORMATS, SAFE, hooksFor } from '../../src/studio/script.js';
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
  it('pins the released board look and never reads a skin choice or an experimental mode', () => {
    const capture = read('../src/studio/capture.ts');
    expect(capture).toContain("setFaSides('forest', 'ash')");
    expect(capture).toContain('setTileSkins(null, null)');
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
    expect(backdrop).toContain('const glow = glowAt(x + 0.5, y + 0.5);');
    expect(backdrop).toContain('const grain = noise() - noise();');
    expect(backdrop).toContain('for (let y = 0, i = 0; y < FRAME.h; y++)');
    expect(backdrop).not.toMatch(/Gradient|\.clip\(|\.rect\(/);
    expect(painter).toContain('const d = outsideBoard(x, y);');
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
    expect(painter.match(/drawSiteName\(l?g, /g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('is bigger on the end card than under the board, and as wide as words may safely be', () => {
    const card = painter.slice(painter.indexOf('const drawEndWords'), painter.indexOf('const drawEndCard'));
    // (it is drawn on a small layer of its own, so the light that crosses it touches only the letters)
    const cap = Number(/drawSiteName\(lg, box\.w \/ 2, \d+, (\d+), 1, TEXT_COLUMN\.width\)/.exec(card)?.[1]);
    expect(cap).toBeGreaterThanOrEqual(60);
    // and no display plate behind it any more
    expect(card).not.toContain('drawPlate(');
  });
});

describe('the words of the end card', () => {
  // OWNER CHANGED THE RULE (2026-12-02): "Delete free no download and put Futasaku.com under the kanji
  // logo. No em dash. No hairline divider." (Before: mark, line, address, FREE. NO DOWNLOAD., and a
  // hairline over "OPEN BETA — SIGN UP NOW". A second foot line, "Android and iOS soon", was asked
  // for and taken out again the same day.)
  const painter = read('../src/studio/render.ts');
  const foot = painter.slice(painter.indexOf('const drawEndFoot'), painter.indexOf('/** How much of the frame the end card covers'));
  const words = painter.slice(painter.indexOf('const drawEndWords'), painter.indexOf('const drawEndCard'));
  const top = /END_TOP = Object\.freeze\(\{ mark: (\d+), site: (\d+), tagline: (\d+) \}\)/.exec(painter)!.slice(1).map(Number) as [number, number, number];
  const at = Number(/END_FOOT = Object\.freeze\(\{ beta: \{ foot: (\d+), cap: \d+ \} \}\)/.exec(painter)![1]);

  it('reads mark, FUTASAKU.COM straight under it, the line, and the foot, in that order', () => {
    expect(top[0]).toBeLessThan(top[1]);
    expect(top[1]).toBeLessThan(top[2]);
    expect(top[2] + 210).toBeLessThan(at);
    const order = ['art.wordmark', 'drawSiteName(', 'END_LINES.tagline', 'drawEndFoot('].map((x) => words.indexOf(x));
    expect(order.every((x) => x > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // the address is the next thing under the mark, close to it (its capitals end at `site`)
    expect(top[1] - top[0]).toBeLessThanOrEqual(240);
  });

  it('has no "free, no download", no em dash and no hairline', () => {
    expect(painter).not.toMatch(/NO DOWNLOAD|free:/);
    const lines = painter.slice(painter.indexOf('export const END_LINES'), painter.indexOf('export const END_TOP'));
    expect(lines).toContain("beta: 'OPEN BETA · SIGN UP NOW',");
    expect(lines.replace(/\/\*\*[^]*?\*\//g, '')).not.toMatch(/[—–]/);
    expect(painter).not.toContain('END_FOOT.rule');
    expect(painter.slice(painter.indexOf('export const END_FOOT'), painter.indexOf('const drawEndFoot'))).not.toContain('rule');
    expect(foot).not.toMatch(/fillRect|lineTo|stroke\(/);
    // the line that was taken out stays out
    expect(painter).not.toMatch(/soon:|drawMark|@android|@apple/);
  });

  it('sets the foot in the menu\'s own face, never in the display\'s dots', () => {
    expect(foot).toMatch(/g\.font = `800 \$\{[^`]+\}px \$\{NAME_FACE\}`/);
    expect(foot).not.toContain('drawLedLines');
  });

  it('stands the foot at the bottom of what can be read, on the centre line, inside the words\' column', () => {
    // the lowest thing on the card, just above where the platforms draw the caption
    expect(at).toBeLessThanOrEqual(SAFE.bottom - 24);
    expect(at).toBeGreaterThanOrEqual(SAFE.bottom - 70);
    // under the planet's disc, clear of everything above it
    const disc = /PLANET_DISC = Object\.freeze\(\{ cx: (\d+), cy: (\d+), radius: (\d+) \}\)/.exec(read('../src/studio/planet.ts'))!.slice(1).map(Number);
    expect(at - 33).toBeGreaterThan(disc[1]! + disc[2]!);
    // centred, and never wider than the words may be beside the button rail
    expect(foot).toContain('const cx = COLUMN.centre;');
    expect(foot).toContain('if (wide > TEXT_COLUMN.width) {');
    expect(foot).toContain("g.textAlign = 'center';");
  });
});

describe('the planet behind the end card', () => {
  // owner, 2026-12-02: "in the background of that screen place the planet from the planet view, with
  // simulated taken around 65% of the planet by 40 players total ... Similar style as main menu in game."
  const planet = read('../src/studio/planet.ts');
  const game = read('../src/sphere/planet.ts');
  const painter = read('../src/studio/render.ts');

  it('is drawn by the game\'s own planet renderer, from the simulated world', () => {
    expect(planet).toContain("import { EYE, PlanetRenderer, discRadius } from '../sphere/renderer.js';");
    expect(planet).toContain("import { groundOf } from '../sphere/ground.js';");
    expect(planet).toContain('const renderer = new PlanetRenderer(canvas, sphere, north);');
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

  it('never wears the two pixel-art castle sets, wherever the page is opened from', () => {
    // OWNER CHANGED THE RULE (2026-12-03): "Don't use the pixel art skins with castles, I don't like
    // those 2" (Kingdom and Dungeon; they were on the planet for one version). The planet loads the
    // game's four-set atlas (Forest, Ash, Water, Toxic), never the six-set one.
    expect(planet).toContain("tiles.src = faPlanetAllUrl('/content/');");
    expect(planet).not.toContain("faPlanetAllUrl('/test/')");
    expect(read('../../src/studio/world.ts')).toContain("export const SIM_SETS = ['forest', 'ash', 'water', 'toxic'] as const;");
    // (the game's own note on which two those are)
    expect(read('../src/ui/forestAsh.ts')).toContain('// Kingdom and Dungeon (owner, 2026-11-24): two pixel-art sets, the castle as each home.');
    expect(read('../src/ui/forestAsh.ts')).toContain('export const faPlanetAllUrl = (path?: string): string => (onTestRoute(path) ? planetAll6 : planetAll);');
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
    expect(planet).toContain('renderer.setGround(mine ? after : before, mine ? landingCell : null, []);');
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
    expect(painter).toContain('if (ending >= 0) drawWinEnding(g, script, art, t, layer);\n  else drawEndCard(g, script, art, t, end);');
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
    expect(exporter).toContain('drawFrame(g, script, art, (i * 1000) / fps, { film: keyFrame ? film.key : film.frame });');
    // the cover picture and the preview carry the game's own strength, never a lifted one
    expect(exporter.slice(exporter.indexOf('export const coverOf'), exporter.indexOf('export const exportClip'))).toContain('drawFrame(g, script, art, 0);');
  });
});

describe('sharing a clip', () => {
  it('opens the share sheet straight from the tap, with the video only, and copies the caption beside it', () => {
    const page = read('../src/studio/main.ts');
    const share = page.slice(page.indexOf('const share = (item: Item): void => {'), page.indexOf('const exportBatch'));
    // the share sheet is asked for before anything is awaited: a browser only opens it from a tap
    const ask = share.indexOf('navigator.share({ files: [have.file] })');
    expect(ask).toBeGreaterThan(-1);
    expect(share.slice(share.indexOf('const plan = sharePlan(canShareVideo(), have.sound);'), ask)).not.toMatch(/await /);
    // a computer without a share sheet: the file, the caption, TikTok's own upload page
    expect(share).toContain("window.open(TIKTOK_UPLOAD_URL, '_blank', 'noopener');");
    // and a shared clip is logged as posted once, never over numbers already typed in
    expect(page).toContain("if (state.posts.some((p) => p.clipId === item.clip.id && p.platform === 'tiktok')) return false;");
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
