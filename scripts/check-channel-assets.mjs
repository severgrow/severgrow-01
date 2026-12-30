import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { parseAst } from 'rolldown/parseAst';
const channel = process.env.CHANNEL ?? 'futa04';
const dir = process.env.BUILD_DIR ?? 'web/dist';
const names = readdirSync(`${dir}/assets`);
assert(!existsSync(`${dir}/design-v2`), 'DESIGN public assets leaked');
assert(!existsSync(`${dir}/design-v3`), 'archived V3 art leaked');
for (const n of names) assert(!/fontbake|bakeoff|designBoard|panel-|lab-|fraunces|jakarta|bricolage|figtree/i.test(n), n);
const js = names.filter(n => n.endsWith('.js')).map(n => readFileSync(`${dir}/assets/${n}`, 'utf8')).join('\n');
for (const marker of ['menu-lab', 'menu-design', 'Apply and play', 'font bake-off', 'forest_strength_', 'lab-presets']) assert(!js.includes(marker), `development code leaked: ${marker}`);
if (channel === 'live') for (const n of names) assert(!/besley|commissioner|fragment-mono|guide-|thumb-|camera-|player-css|fonts-/i.test(n), n);
const product = channel === 'futa04' || channel === 'futa-test' || channel === 'futa05';
if (!product) for (const n of names) assert(!/^(information|help|atmosphere)-/.test(n), `Futa04 presentation leaked: ${n}`);
if (!product) for (const n of names) assert(!/^(branding|futasaku-white)-/.test(n), `Futa04 brand leaked: ${n}`);
const html = readFileSync(`${dir}/index.html`, 'utf8');
// CLIP STUDIO (marketing tool) belongs to the staging channels only. The live root and the locked
// 0.4 line must never carry its page or its puzzle data; the staging channels must.
// THE APP'S COPY (scripts/build-app.mjs, APP_BUILD=1) is the live game alone: the website's
// marketing tools stay on the website.
const appBuild = process.env.APP_BUILD === '1';
if (appBuild) {
  for (const tool of ['clip', 'clip-puzzles', 'content']) assert(!existsSync(`${dir}/${tool}`), `website-only ${tool}/ leaked into the app's copy`);
} else if (channel === 'futa05' || channel === 'futa-test') {
  assert(existsSync(`${dir}/clip/index.html`), 'CLIP STUDIO page missing from the staging build');
  assert(existsSync(`${dir}/clip-puzzles/index.json`), 'CLIP STUDIO puzzle data missing from the staging build');
} else {
  assert(!existsSync(`${dir}/clip`), 'CLIP STUDIO page leaked into a non-staging build');
  assert(!existsSync(`${dir}/clip-puzzles`), 'CLIP STUDIO puzzle data leaked into a non-staging build');
}
// CONTENT STUDIO (a marketing tool, open to anyone with the link) is its own build beside the game, on the live game's
// channel only. It must be hidden from search engines, and the game itself must never link to it,
// load its code or carry its moment library.
if (channel === 'futa05' && !appBuild) {
  assert(existsSync(`${dir}/content/index.html`), 'CONTENT STUDIO page missing from the build');
  const studioPage = readFileSync(`${dir}/content/index.html`, 'utf8');
  assert(/<meta name="robots" content="noindex, nofollow/.test(studioPage), 'CONTENT STUDIO page must be noindex');
  // it is published on its own at the site root, so it must hold everything it plays and loads
  assert(!/(?:src|href)="\/(?!\/)/.test(studioPage), 'CONTENT STUDIO page must use relative paths');
  assert(existsSync(`${dir}/content/audio/fx/glass.mp3`), 'CONTENT STUDIO is missing its own copy of the game sounds');
} else if (!appBuild) {
  assert(!existsSync(`${dir}/content`), 'CONTENT STUDIO leaked into a channel that must not carry it');
}
assert(!/content\/|Content Studio/.test(html), 'the game page must not link the Content Studio');
for (const marker of ['Content Studio', 'studio-capture', 'mp4-muxer', 'ArrayBufferTarget']) assert(!js.includes(marker), `Content Studio code leaked into the game bundle: ${marker}`);
assert(!names.some((n) => /moments/i.test(n)), 'the moment library leaked into the game assets');
const manifest = JSON.parse(readFileSync(`${dir}/manifest.webmanifest`, 'utf8'));
if (channel === 'futa-test') {
  assert.equal(manifest.name, 'Futasaku TEST', 'test copy app name');
  assert(html.includes('<title>Futasaku</title>') || html.includes('Futasaku'), 'test copy title');
} else {
  assert.equal(manifest.name, 'Futasaku', 'channel app name');
  assert(html.includes('<title>Futasaku</title>'), 'channel browser title');
}
if (product) for (const prefix of ['besley-', 'fragment-mono-', 'guide-', 'thumb-', 'camera-', 'information-', 'help-', 'atmosphere-']) assert(names.some(n=>n.startsWith(prefix)), `missing ${prefix}`);

// --- Icon contract ---------------------------------------------------------------------------
// Add-to-Home-Screen breaks silently: a missing icon, a wrong-size PNG or an apple-touch-icon with
// an alpha channel (iOS paints transparency solid black) never fails the build, only the phone. Pin
// the contract here so the manifest, the index.html links and the real files can never drift apart.
function pngInfo(file) {
  const buf = readFileSync(file);
  assert(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${file} is not a PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}
for (const icon of manifest.icons ?? []) {
  const file = `${dir}/${icon.src.replace(/\?.*$/, '')}`;
  assert(existsSync(file), `manifest icon missing from the build: ${icon.src}`);
  const info = pngInfo(file);
  const [w, h] = String(icon.sizes ?? '').split('x').map(Number);
  assert(info.width === w && info.height === h, `${icon.src} is ${info.width}x${info.height}, manifest declares ${icon.sizes}`);
}
const apple = /<link rel="apple-touch-icon" href="\.\/([^"?]+)(?:\?[^"]*)?"/.exec(html);
assert(apple, 'index.html is missing its apple-touch-icon link');
assert(existsSync(`${dir}/${apple[1]}`), `apple-touch-icon missing from the build: ${apple[1]}`);
const appleType = pngInfo(`${dir}/${apple[1]}`).colorType;
assert(appleType === 2 || appleType === 3, `apple-touch-icon ${apple[1]} carries an alpha channel (PNG colour type ${appleType}) — iOS renders transparent pixels black`);

// --- Content stamps (owner, 2026-11-10: old tab icons on .com and /test) ----------------------
// Browsers keep tab and app icons by ADDRESS, so an icon replaced under the same name stays old for
// anyone who saw it. The build stamps each with ?v=<fingerprint of its bytes> (web/build-asset-
// versions.ts). A missing or stale stamp here means a changed icon would again not reach players.
const fingerprint = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10);
const stampOk = (ref, where) => {
  const m = /^(?:\.\/|https:\/\/www\.futasaku\.com\/)?([^?]+)\?v=([0-9a-f]{10})$/.exec(ref);
  assert(m, `${where}: ${ref} carries no content stamp (?v=<fingerprint>) - a changed file would stay cached`);
  assert(existsSync(`${dir}/${m[1]}`), `${where}: ${m[1]} is missing from the build`);
  assert.equal(m[2], fingerprint(`${dir}/${m[1]}`), `${where}: ${m[1]} stamp does not match its bytes`);
};
const headRefs = [...html.matchAll(/<link\b[^>]*\brel="(?:icon|shortcut icon|apple-touch-icon|manifest)"[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);
assert(headRefs.length >= 3, 'index.html lost its icon/manifest links');
for (const ref of headRefs) stampOk(ref, 'index.html');
for (const m of html.matchAll(/<meta\b[^>]*\b(?:property="og:image"|name="twitter:image")[^>]*\bcontent="([^"]+)"/g)) stampOk(m[1], 'share image');
for (const icon of manifest.icons ?? []) stampOk(icon.src, 'manifest icon');
// /favicon.ico: what any tool that ignores the links asks for. It must exist and be the new mark.
assert(existsSync(`${dir}/favicon.ico`), 'favicon.ico missing from the build');

// Regression guard for the /futa0.5/ live build (the exact class of silent failure that shipped a
// bundle with no online config, so create-duel / find-opponent showed "Something went wrong.
// Try again."). The online layer is code-split into LAZY chunks that index.html never references,
// so this MUST scan every emitted JS file (the `js` blob above does), never just the entry HTML.
if (channel === 'futa05') {
  const apiUrl = (process.env.VITE_DUEL_API_URL ?? '').trim();
  const supabaseUrl = (process.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  assert(apiUrl, 'CHANNEL=futa05 build requires VITE_DUEL_API_URL (the duel API base URL)');
  assert(supabaseUrl, 'CHANNEL=futa05 build requires VITE_SUPABASE_URL');
  assert(anonKey, 'CHANNEL=futa05 build requires VITE_SUPABASE_ANON_KEY');
  let host = '';
  try { host = new URL(supabaseUrl).hostname; } catch { assert.fail(`VITE_SUPABASE_URL is not a valid URL: ${supabaseUrl}`); }
  for (const marker of ['functions/v1/duel', 'realtime/v1/websocket', host]) {
    assert(js.includes(marker), `futa05 build is missing "${marker}" — the online config did not reach the bundle`);
  }
}

// THE OFFLINE WORKER CAN READ THIS BUILD'S ENTRY (2026-12-05). The worker proves a saved page's build
// is still on the site, and tells running pages about a new build, by reading the page's entry script.
// It looked for `assets/index-…` while futa05 builds had been naming it `assets/main-…` since 28
// November, so both were silently off on /test. Run the worker's OWN reader on the real page.
if (channel === 'futa04' || channel === 'futa05') {
  const worker = readFileSync(`${dir}/futa04-sw.js`, 'utf8');
  const sandbox = { URL, Promise, setTimeout, clearTimeout, caches: {},
    self: { registration: { scope: 'https://example.invalid/' }, addEventListener() {} } };
  runInNewContext(`${worker}\n;globalThis.__entryOf = entryOf;`, sandbox);
  const entry = sandbox.__entryOf(html);
  assert(entry, 'the offline worker cannot find this build\'s entry script in index.html');
  assert(existsSync(`${dir}/${entry}`), `the entry the offline worker reads (${entry}) is not in the build`);
}

// NO FILE PAUSES HALF WAY (2026-12-30, web/build/no-paused-module.ts): a page refreshed while its main file waited
// in the middle froze the next page for good on the iPhone's engine. No script may wait outside a function.
{
  const waits = (n) => !!n && typeof n === 'object' && (Array.isArray(n) ? n.some(waits)
    : !/Function|MethodDefinition|PropertyDefinition|StaticBlock/.test(n.type ?? '') && (n.type === 'AwaitExpression' || Object.values(n).some(waits)));
  for (const file of names.filter(n => n.endsWith('.js'))) {
    const code = readFileSync(`${dir}/assets/${file}`, 'utf8');
    assert(!/\bawait\b/.test(code) || !waits(parseAst(code).body), `${file} waits outside every function: a refresh at that moment freezes the next page on an iPhone`);
  }
}

// WHAT THE PAGE ASKS FOR EARLY IS REAL CODE, AND ALL OF IT (2026-12-13). The page asks early for the
// planet and the lobby so the menu's globe does not wait for a second round of downloads. After a
// bundler change the lobby's early file was a 75-byte pointer at the real code, which then came late
// and nobody saw (web/build/launch-preload.ts). So on the real page: every file asked for early
// brings the files it imports at once, and on the live game's channel the lobby is among them.
{
  const early = new Set([...html.matchAll(/<link rel="modulepreload"[^>]*href="\.\/assets\/([^"]+\.js)"/g)].map(m => m[1]));
  const entryFile = html.match(/<script type="module"[^>]*src="\.\/assets\/([^"]+\.js)"/)?.[1];
  for (const file of early) {
    const code = readFileSync(`${dir}/assets/${file}`, 'utf8');
    for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*"\.\/([\w.-]+\.js)"/g)) {
      assert(early.has(m[1]) || m[1] === entryFile, `${file} is asked for early but ${m[1]}, which it imports at once, is not`);
    }
  }
  // ...AND NOTHING THE MENU DOES NOT SHOW (first-visit pass, 2026-12-14). Two things had crept into the
  // first download: board pictures baked into a script as text (web/build/inline-assets.ts), and the
  // whole lesson highlight, brought along for one rule of its stylesheet (player/glass-base.ts).
  for (const file of [...early, ...(entryFile ? [entryFile] : [])]) {
    const code = readFileSync(`${dir}/assets/${file}`, 'utf8');
    const baked = [...code.matchAll(/data:image\/(?:webp|png|jpeg|avif);base64,[A-Za-z0-9+/=]+/g)].reduce((sum, m) => sum + m[0].length, 0);
    assert(baked < 2_000, `${file} is in the first download and carries ${baked} bytes of pictures baked in as text`);
    assert(!code.includes('futasaku-glass-style'), `${file} is in the first download and carries the lesson highlight`);
  }
  if (channel === 'futa05') {
    const lobby = [...early].filter(n => /^lobby-ui-/.test(n)).map(n => readFileSync(`${dir}/assets/${n}`).length);
    assert(lobby.length > 0, 'the page no longer asks early for the lobby');
    assert(Math.max(...lobby) > 20_000, 'the page asks early only for a pointer at the lobby, not for its code');
  }
  // THE PLANET'S GROUND IS STARTED BY THE PAGE ITSELF (first-visit pass, 2026-12-14). On a slow
  // connection a worker lays out the planet's tiles while the game's files are still arriving
  // (web/src/sphere/warm-entry.ts; the story is in web/src/sphere/sphere-warm.ts). On the built page:
  // the starter is there on the live game's channel and nowhere else; it is WRITTEN INTO THE
  // DOCUMENT, never a file of its own (one more early download reorders every other one: on a
  // server that shares a slow link evenly the first paint came 0.45 s later for a 2 kB file) and
  // never a second `<script type="module" src>` (the first such tag is how the page, the offline
  // worker and this check name the build); it is the LAST thing in the body, so no byte and no
  // download before it moves; it carries the worker's code inside it; and it stands alone.
  const moduleScripts = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="[^"]+"/g)];
  assert(moduleScripts.length === 1, `index.html has ${moduleScripts.length} module scripts with a src: the build is named by exactly one`);
  const starters = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].filter(m => m[1].includes('__futasakuGround'));
  const strayFiles = names.filter(n => /sphere-warm|sphere\.worker|warm-entry/.test(n));
  if (channel === 'futa05') {
    assert(starters.length === 1, `index.html carries the planet's ground starter ${starters.length} times, not once`);
    const [tag, starter] = starters[0];
    assert(strayFiles.length === 0 && !/sphere-warm|warm-entry/.test(html), `the planet's ground starter became a file to download again (${strayFiles.join(', ') || 'named in index.html'})`);
    assert(/^\s*<\/body>\s*<\/html>\s*$/.test(html.slice(starters[0].index + tag.length)), 'the planet\'s ground starter is not the last thing in the body: something now waits behind it');
    assert(/new Worker\(/.test(starter) && /Blob\(/.test(starter), 'the planet\'s ground starter does not carry its worker\'s code inside it');
    assert(starter.length < 12_000, `the planet's ground starter is ${starter.length} bytes: it must stay small`);
    assert(!/\bimport\s*[({"'.]|\bexport\s*[{*]/.test(starter), 'the planet\'s ground starter imports or exports: it must stand alone');
    assert(starter.startsWith('(function(){"use strict";') && starter.endsWith('})()'), 'the planet\'s ground starter is not closed in a function of its own: its names would leak onto the page');
    const planet = names.filter(n => /^planet-[\w-]+\.js$/.test(n)).map(n => readFileSync(`${dir}/assets/${n}`, 'utf8'));
    assert(planet.some(code => code.includes('__futasakuGround')), 'the planet no longer looks for the ground the starter leaves');
  } else {
    assert(starters.length === 0 && strayFiles.length === 0, `${channel} has no planet: it must not carry the planet's ground starter`);
  }
}

console.log(`${channel}: asset isolation passed (${names.length} files)`);
