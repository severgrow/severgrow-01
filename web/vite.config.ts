import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { FEEDBACK, DELETE_ACCOUNT, PRIVACY } from '../src/strings.js';
import { TERMS } from './src/terms.js';
import { writeDeleteAccountPage, writePrivacyPage, writeTermsPage } from './build/privacy-page.js';
import { inlineCss } from './build/inline-css.js';
import { entryFile, inlineStarter, launchPreloads } from './build/launch-preload.js';
import { inlineAsset } from './build/inline-assets.js';
import { noPausedModule } from './build/no-paused-module.js';
import { offlineList } from './build/offline-list.js';
import { contentVersion, versionHeadAssets, versionManifestIcons } from './build-asset-versions.js';
import { duelApiUrlFrom, duelRegionFrom } from './src/online/config.js';

const CLIP_CHANNELS = new Set(['futa05', 'futa-test']);
const clipBuild = CLIP_CHANNELS.has(process.env.CHANNEL ?? '');

// The playable web version. Builds to web/dist with relative paths so it works
// from any GitHub Pages URL.
let output = fileURLToPath(new URL('./dist', import.meta.url));

// `/futa0.5/` (the online preview) MUST ship its public online config, or the client cannot reach
// the duel API and every online tap shows a generic error. Enforce this in the BUILD itself — not
// only in the post-build `check-channel-assets.mjs` — because a stale workflow copy on another ref
// (e.g. `futa0.4`) runs that checker with `|| true` and would swallow a failure. `npm run web:build`
// is never `|| true`-guarded, so a throw here always fails the deploy.
if ((process.env.CHANNEL ?? '') === 'futa05') {
  const required = ['VITE_DUEL_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;
  const missing = required.filter((key) => !(process.env[key] ?? '').trim());
  if (missing.length > 0) {
    throw new Error(
      `CHANNEL=futa05 build requires ${missing.join(', ')} — without it the built bundle would carry no online config.`,
    );
  }
}

/** The build's channel. An empty CHANNEL is the default product (futa04); an unknown one fails the
 *  build (0.9): before, a typo or a retired name such as `test2` silently built futa04 with the
 *  wrong HTML transform. */
const CHANNELS = ['live', 'test', 'futa04', 'futa-test', 'futa05'] as const;
function buildChannel(): (typeof CHANNELS)[number] {
  const raw = process.env.CHANNEL ?? '';
  if (raw === '') return 'futa04';
  if ((CHANNELS as readonly string[]).includes(raw)) return raw as (typeof CHANNELS)[number];
  throw new Error(`Unknown CHANNEL "${raw}". Use one of: ${CHANNELS.join(', ')} (or leave it empty for futa04).`);
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  // Default product build is Futasaku 0.4. `futa-test` is the experiment copy.
  define: { __CHANNEL__: JSON.stringify(buildChannel()) },
  // Feature stylesheets (`import css from './x.css?inline'`): exact text in dev, minified with their
  // vendor prefixes as written in the build (web/build/inline-css.ts).
  plugins: [inlineCss(), noPausedModule(), { name: 'futasaku-preview-icons', transformIndexHtml: { order: 'pre', handler(html) {
    const modern = process.env.CHANNEL === 'futa04' || process.env.CHANNEL === 'futa-test'
      || process.env.CHANNEL === 'futa05' || !process.env.CHANNEL;
    // The product menu is now usable before the module runs (see the "FIRST PAINT" block in
    // style.css). `world-reserved` reserves TERRITORY's slot at first paint only when this build
    // really has an online endpoint (the same build-time fact `onlineBuildEnabled()` reads), so the
    // key appears later into a space that is already the right size and the column never jumps.
    const worldReserved = !!(process.env.VITE_DUEL_API_URL ?? '').trim();
    // NO FLASH AT START-UP (0.75, owner: "stars from the very first frame, with no plain background
    // while loading"): the live game paints a still star field in CSS before any script runs; the
    // shared space shader takes over as soon as it has drawn (web/src/player/space-backdrop.ts).
    const spaceFirst = process.env.CHANNEL === 'futa05';
    const htmlClass = `test-typography-v2${worldReserved ? ' world-reserved' : ''}${spaceFirst ? ' space-first v075' : ''}`;
    // The beta line is static words from `src/strings.ts` (no network, no storage), and it used to
    // be the LAST thing to appear on the menu: `paintBetaLine` reveals it during the module's first
    // layout. Painting it into the built HTML puts it on the first frame with the wordmark, which
    // also means the column's final height is there from the start — PLAY does not jump down when
    // the line arrives. `paintBetaLine` reuses the button and its early-click guard.
    const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    const api = duelApiUrlFrom(process.env);
    const region = duelRegionFrom(process.env, api);
    const auth = process.env.VITE_SUPABASE_URL?.trim();
    if (api && auth && process.env.VITE_SUPABASE_ANON_KEY && process.env.VITE_ACCOUNTS !== 'off' &&
      (process.env.VITE_ACCOUNTS === 'on' || auth.startsWith('https://'))) {
      const health = api + '/v1/health?db=1' + (region ? '&forceFunctionRegion=' + encodeURIComponent(region) : '');
      html = html.replace('data-google-wake=""', `data-google-wake="${escapeHtml(health)}"`);
    }
    const betaLine = `<p id="menu-beta" class="tagline">${escapeHtml(FEEDBACK.betaNote(FEEDBACK.betaVersion))} <button type="button" data-fb="menu-link">${escapeHtml(FEEDBACK.betaLink)}</button></p>`;
    // THE 0.75 SHEET ONLY BELONGS TO A page that carries `html.v075` (the `spaceFirst` build below):
    // all 42 of its rules are scoped to that class, which nothing else ever writes. Shipping it to
    // the locked 0.4 line (and the experiment copy) delivered ~11 KB of stylesheet that can never
    // match a single element. Dropping the link here removes the file from that build's bundle;
    // futa05 keeps it, untouched.
    const withoutV075 = spaceFirst ? html : html.replace('    <link rel="stylesheet" href="./src/polish-075.css" />\n', '');
    return modern ? withoutV075
      .replace('<html lang="en"', `<html lang="en" class="${htmlClass}"`)
      .replace('<p id="menu-beta" class="tagline" hidden></p>', betaLine)
      // PLAY is the product's one way in, and on these channels FEATURES.campaign is true. It ships
      // `hidden` (main.ts owns the flag) but the menu now paints before the module, so the attribute
      // is dropped for a real, focusable key at first paint. The JS assignment stays the authority.
      .replace(/(<button id="menu-play"[^>]*?) hidden>/, '$1>')
      .replace('    <div id="splash" class="splash" hidden aria-hidden="true"></div>\n', '') : html
      .replace('./futasaku-icon-192.png', './icon-192.png')
      .replace('./futasaku-icon-180.png', './icon-180.png')
      .replace('    <link rel="stylesheet" href="./src/fonts-futa04.css" />\n', '')
      .replace(/<link rel="preload" href="[^"]*(?:besley|commissioner|fragment-mono)[^"]*"[^>]*>/g, '');
  } } }, { name: 'planet-launch-preload', transformIndexHtml: { order:'post', handler(html,context) {
    if(process.env.CHANNEL!=='futa05')return html;
    // The menu needs these two dynamic modules at first paint, not after all game UI mounts: their
    // files and everything those import at once (build/launch-preload.ts says why that matters).
    const tags = launchPreloads(context.bundle??{}, /\/(?:sphere\/planet|online\/lobby-ui)\.ts$/, file=>html.includes(`href="./${file}"`))
      .map(file=>({tag:'link',attrs:{rel:'modulepreload',href:`./${file}`},injectTo:'head' as const}));
    // On a slow connection the planet's ground is worked out in a worker while the game's files
    // are still arriving (src/sphere/warm-entry.ts starts it; src/sphere/sphere-warm.ts tells the
    // whole story). Its code is written into the end of the document and its file is dropped:
    // build/launch-preload.ts says why it must not be one more download.
    const warm = context.path==='/index.html' ? entryFile(context.bundle??{}, /\/sphere\/warm-entry\.ts$/) : null;
    const starter = warm ? context.bundle?.[warm] : undefined;
    const page = starter?.type==='chunk' ? inlineStarter(html, starter.code) : html;
    if (warm && starter?.type==='chunk') delete context.bundle![warm];
    return {html:page,tags};
  } } }, { name: 'strip-html-comments', transformIndexHtml: { order:'post', handler(html) {
    // THE SHIPPED DOCUMENT IS ~30 KB OF COMMENTS (29% of the file: 104 comments, 28,681 bytes). The
    // HTML is the one resource every visitor waits for before any script, style or font can start,
    // and its prose compresses far less than the markup around it: dropping the comments takes the
    // built page from 97,471 to 68,790 bytes and its gzip from 24,185 to 12,700. A browser never
    // renders, reads or needs a comment; the source file keeps every one of them, so nothing is
    // lost for the next person reading the markup. No `<!--[if ...]>` conditional exists in the
    // document, and no comment sits inside a <script>/<style> block (checked in the build output),
    // so a plain strip cannot cut live markup.
    return html.replace(/<!--[\s\S]*?-->/g, '');
  } } }, { name: 'isolate-development-art', configResolved(config) { output = resolve(config.root, config.build.outDir); }, closeBundle() {
    const channel = process.env.CHANNEL ?? 'futa04';
    // NO CLIP DATA OUTSIDE STAGING: the puzzle JSON lives under web/public so the local tooling and
    // the staging page share one path, but the live root and the locked 0.4 line must not ship it.
    if (!CLIP_CHANNELS.has(channel)) {
      rmSync(resolve(output, 'clip-puzzles'), { recursive: true, force: true });
      rmSync(resolve(output, 'clip'), { recursive: true, force: true });
    }
    // The static /privacy page — real HTML at the real path, on every channel. Google's OAuth
    // verification crawls it with JavaScript off, so it is generated from src/strings.ts PRIVACY
    // (one source of truth) and carries no external script or stylesheet.
    writePrivacyPage(PRIVACY, output);
    writeTermsPage(TERMS, output);
    writeDeleteAccountPage(DELETE_ACCOUNT, output);
    if (channel === 'futa04' || channel === 'futa-test' || channel === 'futa05') {
      const path = resolve(output, 'manifest.webmanifest');
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      manifest.icons = [
        { src: 'futasaku-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: 'futasaku-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: 'futasaku-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ];
      // the icon shortcuts (app/launch-shortcuts.ts) wear the same icon as the app
      for (const shortcut of manifest.shortcuts ?? []) shortcut.icons = [{ src: 'futasaku-icon-192.png', sizes: '192x192', type: 'image/png' }];
      if (channel === 'futa-test') {
        manifest.name = 'Futasaku TEST';
        manifest.short_name = 'Futa TEST';
      }
      for (const icon of [
        'futasaku-icon-180.png',
        'futasaku-favicon-192.png',
        ...manifest.icons.map((entry: { src: string }) => entry.src),
      ])
        cpSync(fileURLToPath(new URL(`./src/assets/futa04-icons/${icon}`, import.meta.url)), resolve(output, icon));
      writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
    }
    // V3 art archived; never ship design-v2/v3 from product builds.
    rmSync(resolve(output, 'design-v2'), { recursive: true, force: true });
    rmSync(resolve(output, 'design-v3'), { recursive: true, force: true });
    mkdirSync(resolve(output, 'licenses'), { recursive: true });
    cpSync(fileURLToPath(new URL('./src/fonts/LICENSE-alegreya-sans.txt', import.meta.url)), resolve(output, 'licenses/LICENSE-alegreya-sans.txt'));
    if (channel === 'test' || channel === 'futa04' || channel === 'futa-test' || channel === 'futa05') {
      for (const name of ['besley', 'fragment-mono']) cpSync(fileURLToPath(new URL(`./src/fonts/v2/LICENSE-${name}.txt`, import.meta.url)), resolve(output, `licenses/LICENSE-${name}.txt`));
    }
    // LAST: stamp every icon, the manifest and the share image with their own content fingerprint
    // (build-asset-versions.ts: a changed icon is a changed address, so no browser keeps an old one).
    // The manifest first, so its own stamp covers its final (stamped) contents.
    const hashOf = (file: string): string | null => {
      const path = resolve(output, file);
      return file && existsSync(path) ? contentVersion(readFileSync(path)) : null;
    };
    const manifestPath = resolve(output, 'manifest.webmanifest');
    if (existsSync(manifestPath)) {
      const stamped = versionManifestIcons(JSON.parse(readFileSync(manifestPath, 'utf8')), hashOf);
      writeFileSync(manifestPath, JSON.stringify(stamped, null, 2) + '\n');
    }
    const pages = readdirSync(output).filter((n) => n.endsWith('.html')).map((n) => resolve(output, n));
    if (existsSync(resolve(output, 'privacy/index.html'))) pages.push(resolve(output, 'privacy/index.html'));
    if (existsSync(resolve(output, 'terms/index.html'))) pages.push(resolve(output, 'terms/index.html'));
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      const stamped = versionHeadAssets(html, hashOf);
      if (stamped !== html) writeFileSync(page, stamped);
    }
    // The finished build's own list of what a game without a connection needs (build/offline-list.ts).
    if (existsSync(resolve(output, 'index.html'))) writeFileSync(resolve(output, 'offline.json'), JSON.stringify(offlineList(output)) + '\n');
  } }],
  build: {
    // FUTA_OUT gives a run its own folder, for the build and for serving it: browser suites that build for
    // themselves can then run side by side without overwriting each other (helpers/preview-port.ts reads FUTA_DIST).
    outDir: process.env.FUTA_OUT ? resolve(process.env.FUTA_OUT) : 'dist',
    emptyOutDir: true,
    // THE CLIP STUDIO is a hidden /test marketing surface: its own page and its own entry, built
    // only on the staging channels. The live root and the locked 0.4 line never contain it.
    ...(clipBuild
      ? { rollupOptions: { input: { main: fileURLToPath(new URL('index.html', import.meta.url)), clip: fileURLToPath(new URL('clip/index.html', import.meta.url)),
          // The live game's page also carries one small starter of its own (sphere/warm-entry.ts):
          // built as an entry here, written into the document and dropped as a file (see above).
          ...(process.env.CHANNEL === 'futa05' ? { 'sphere-warm': fileURLToPath(new URL('src/sphere/warm-entry.ts', import.meta.url)) } : {}) } } }
      : {}),
    // Which files may be baked into code as text: build/inline-assets.ts (brand marks, fonts on the
    // live game and the board's pictures never are).
    assetsInlineLimit: (filePath: string): boolean | undefined => inlineAsset(filePath, process.env.CHANNEL),
  },
});

