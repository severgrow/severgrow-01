// Futa04 owns only its scope and cache. It never deletes Main or experimental caches.
//
// What it answers, and what it asks the network for first:
// - pages (navigations): the saved page AT ONCE, refreshed in the background for the next launch
//   (see `navigate` below). Only the game's own page is ever saved — never a sub-page.
// - files whose address can never change content (hashed build files in /assets/, art asked
//   for as file?v=<content hash>): cache first, they are immutable
// - everything else (the art manifest, icons, any unversioned file): network first, falling
//   back to the cache only when offline. A stale copy is never preferred to a fresh one.
// - other tools on this origin (/art/, and the sibling routes the publisher guards): nothing at
//   all — the worker steps aside and the browser talks to the network. Their exclusions must come
//   BEFORE the navigation branch below; that ordering is what makes an exclusion real.
// Each new version of this worker drops the older Futa04 caches (only its own, by prefix).
const PREFIX = cachePrefix();
function cachePrefix() {
  const url = new URL(self.registration.scope);
  // The onboarding line, published beside the released game at /2/. It is its own scope and must
  // never share a cache with the root or with Main: without this branch it would fall through to
  // Main's prefix, and could answer an offline /2/ navigation with Main's page.
  if (url.pathname.includes('/2/')) return 'futa05onboarding-';
  // The /3/ preview (levels 1-10 as the tutorial): its own scope, its own cache.
  if (/^\/3\//.test(url.pathname)) return 'futa05lessons3-';
  if (url.pathname.includes('/futa0.5/')) return 'futa05-';
  // The TEST copy at /test/ (docs/RELEASE-FLOW.md): the same game one promote ahead of the root. Its
  // own prefix, so a newer cache version there can never purge the live game's cache, or vice versa.
  if (/^\/test\//.test(url.pathname)) return 'futa05test-';
  if (url.hostname.endsWith('.chatgpt.site') || url.pathname.includes('/futa0.4/')) return 'futa04-';
  return 'severor-main2-';
}
// v3 (2026-10-19): levels 1-10 became the guided lessons and the campaign was reset, so every
// returning player must get the new app rather than a cached v2 shell.
// v4 (2026-11-12): the Art Lab went live at /art/ on this origin. Workers without the /art/ guard
// saved the lab's page as the game's offline copy when a designer opened it (and cached the lab's
// files), so a new cache name drops those copies on the first launch after this deploy.
// v5 (2026-11-15): the saved page is no longer trusted on its own (see `navigate`). A page could run
// a 150-commit-old shell indefinitely: the worker answered every launch from the saved copy and only
// refreshed it for the NEXT one, and a home-screen app that is resumed never navigates at all. The
// new name makes the first launch of a stuck client start from a copy this worker has proved.
const CACHE = `${PREFIX}v5`;
const scope = new URL(self.registration.scope);
const shell = ['./manifest.webmanifest', './futasaku-icon-192.png', './futasaku-icon-512.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  // THE PAGE IS NEVER LAID DOWN WITHOUT ITS FILES (2026-12-30): it used to be one of the shell's own files,
  // so a phone that lost its connection in the middle of an update kept a new page whose code never came,
  // and could not open offline. It goes through savePage: whole, or the page it had stays.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(shell))
    .then(() => fetch(new URL('./index.html', scope).href, { cache: 'no-cache' }).then((res) => (res.ok ? savePage(res) : undefined)).catch(() => undefined)));
});
// drop older Futa04 caches; also on every page load, since an outgoing worker can still write to
// its cache for a moment after this one takes over
const purge = () => caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))));
self.addEventListener('activate', (e) => e.waitUntil(Promise.all([
  purge(),
  self.registration.navigationPreload?.enable().catch(() => undefined),
]).then(() => self.clients.claim()).then(() => savedPage().then(pageEntry)).then((entry) => {
  // A new worker just took over: pages already running may be a build behind, and a resumed
  // home-screen app will not navigate again today. They are told, and the page decides (menu only).
  if (entry) announce(entry);
}).catch(() => undefined)));
const immutable = (url) => url.pathname.includes('/assets/') || /[?&]v=[0-9a-f]{6,}/.test(url.search);
// The only page this worker may keep as the offline copy is the scope's OWN page. A navigation to a
// sub-page (the Art Lab, the admin dashboard, a forwarding route) must never be saved as the root
// index: with the route guards above that cannot happen, but a guard can be lost in a later edit or
// in a published worker, and this is the one place the mistake would become an offline bug.
const ownPage = (address) => {
  if (!address) return true; // a stubbed/opaque response: nothing to prove wrong
  const path = new URL(address).pathname;
  return path === scope.pathname || path === `${scope.pathname}index.html`;
};
// A CONNECTION THAT LEADS NOWHERE (a plane's or a station's wifi) neither answers nor fails: after this
// long the saved copy answers, when there is one. The network's own answer is still saved when it comes.
const NETWORK_MS = 2500;
const networkFirst = async (req, key) => {
  const saved = () => caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true }));
  const network = fetch(req).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  let timer = 0;
  const late = new Promise((done) => { timer = setTimeout(() => done(saved()), NETWORK_MS); });
  const answered = network.then((res) => { clearTimeout(timer); return res; }, async (error) => {
    clearTimeout(timer);
    const copy = await saved();
    if (copy) return copy;
    throw error;
  });
  return (await Promise.race([answered, late])) || answered;
};
// THE INSTALLED APP OPENS AT ONCE (owner, 2026-11-06: "after adding the app to home screen it loads
// long and flashes white"): iOS shows a blank WHITE page between its launch screen and the first paint,
// so any wait here is a white flash. A saved page is answered immediately and refreshed in the
// background (its build files are hashed, so an older page still finds its own files); only a first
// visit, with nothing saved yet, waits for the network.
//
// BUT A SAVED PAGE IS ONLY GOOD WHILE ITS OWN BUILD IS STILL ON THE SITE (owner, 2026-11-15: "after
// opening /test on browser mobile - should never ever happen"; his phone ran a page from 2026-11-12,
// 150 commits behind, with board and card pictures painted as the browser's broken-image placeholder).
// The saved copy names the one code file it runs (its module script, `assets/<name>-<hash>.js`). A deploy
// replaces the whole directory, so ONE `HEAD` on that file settles it for the entire build: if it
// answers 404/410 the saved page can no longer run — its own scripts, chunks and pictures are gone —
// and this launch gets the deployed page instead. That is the only launch that pays the white flash,
// and only when it is a real update. Any other answer (200, another status, a network error, a slow
// server) keeps the saved page, so offline and a flaky connection behave exactly as before.
//
// This test lives in the WORKER, not in the page, on purpose: a page from November cannot be fixed by
// new page code it does not contain. The worker is replaced by the browser on its own schedule, so
// this is the only place that can rescue a client which is already stuck.
//
// THE ENTRY IS THE PAGE'S MODULE SCRIPT, WHATEVER THE BUILD CALLS IT (2026-12-05). This used to look
// for `assets/index-…`; a build with a second page (the clip studio on futa05) names its entry
// `assets/main-…`, and the name pattern then found nothing, so this check and the update notice were
// silently off on /test. Preload links can come before the script, so only a module script tag
// counts. `web/src/logic/fresh-shell.ts` reads it the same way, and `scripts/check-channel-assets.mjs`
// runs THIS function on every real build, so a renamed entry can never switch it off unnoticed again.
/** The build's entry code file named by a page, e.g. `assets/main-Fz5h9OVc.js`. */
const entryOf = (html) => {
  for (const tag of (html || '').match(/<script\b[^>]*>/gi) || []) {
    if (!/\btype\s*=\s*["']?module\b/i.test(tag)) continue;
    const src = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(tag);
    const file = src && /(?:^|\/)(assets\/[A-Za-z0-9_.-]+\.js)$/.exec(src[1].split(/[?#]/)[0]);
    if (file) return file[1];
  }
  return null;
};
/** The entry file of a stored page, or null when it names none / cannot be read. Never rejects. */
const pageEntry = (res) => (res ? res.clone().text().then(entryOf, () => null) : Promise.resolve(null));
const savedPage = () => caches.open(CACHE).then((c) => c.match('./index.html', { ignoreSearch: true })).catch(() => undefined);
/** The tightest deadline a launch can afford before it must show the saved page. */
const VERIFY_MS = 1200;
/**
 * Is the saved page's own entry file still on the site? One `HEAD`, raced against a short deadline so
 * a slow or offline connection can never hold the launch: a timeout, an error or a server that will
 * not answer HEAD all mean "keep the saved page" (it is the only copy the device has, and the app is
 * not the thing at fault). Only a definite 404/410 means the build is gone.
 */
const stillOnSite = (entry, base) => {
  const head = fetch(new URL(entry, base), { method: 'HEAD', cache: 'no-store' })
    .then((res) => res.status !== 404 && res.status !== 410, () => true);
  const deadline = new Promise((done) => setTimeout(() => done(true), VERIFY_MS));
  return Promise.race([head, deadline]);
};
/**
 * TELL THE PAGES ALREADY RUNNING (a resumed home-screen app never navigates, so no navigation will
 * ever tell it). The page decides what to do — it reloads only on the menu, never over a game — and an
 * older page that does not listen is simply unaffected. The message carries the entry file the site
 * now runs, so the page needs no second download of its own to compare.
 */
const announce = (entry) => {
  const clients = self.clients;
  if (!clients || !clients.matchAll) return;
  clients.matchAll({ type: 'window' })
    .then((list) => { for (const client of list) { try { client.postMessage({ type: 'futa-shell', entry }); } catch { /* a page that cannot take it */ } } })
    .catch(() => undefined);
};
// THE WHOLE GAME, KEPT (owner, 2026-12-24, on a plane: "end of game screens are broken"). A file used to
// be saved only once it had been asked for, so whatever this device had not met yet in this build (the final
// board's picture, the replay, a winner's sounds) was missing in the air. The build lists every file a game
// without a server can need (`offline.json`, web/build/offline-list.ts); the page asks for them once it has
// settled (web/src/platform/keep-offline.ts) and the missing ones are fetched here, a few at a time.
const LIST = new URL('./offline.json', scope).href;
const KEEP_AT_ONCE = 3;
/** Fetch and save each address, `KEEP_AT_ONCE` at a time. True when every one is saved. */
const save = async (cache, urls) => {
  let next = 0, whole = true;
  const lane = async () => {
    while (whole && next < urls.length) {
      const url = urls[next++];
      try {
        // A hashed address may come from the browser's own cache; any other is checked with the site.
        const res = await fetch(url, { priority: 'low', cache: immutable(new URL(url)) ? 'default' : 'no-cache' });
        if (res.ok) await cache.put(url, res); else whole = false;
      } catch { whole = false; }
    }
  };
  await Promise.all(Array.from({ length: KEEP_AT_ONCE }, lane));
  return whole;
};
let keeping = null;
const keep = () => (keeping ||= keepAll().catch(() => undefined).then(() => { keeping = null; }));
const keepAll = async () => {
  const answer = await fetch(LIST, { cache: 'no-store' });
  if (!answer.ok) return;
  const list = await answer.clone().json();
  const cache = await caches.open(CACHE);
  const kept = await cache.match(LIST);
  const before = kept ? await kept.json() : null;
  const have = new Set((await cache.keys()).map((r) => r.url));
  const missing = Object.entries(list.files)
    .filter(([file, version]) => !have.has(new URL(file, scope).href) || (version && before?.files[file] !== version))
    .map(([file]) => new URL(file, scope).href);
  // Not all of it this time (the connection went): what is saved stays, and the next visit goes on.
  if (!(await save(cache, missing))) return;
  await cache.put(LIST, answer);
  // Two builds are kept, this one and the one before it (a window can still be running it). Older files go.
  if (!before || before.entry === list.entry) return;
  const wanted = new Set([...Object.keys(list.files), ...Object.keys(before.files)].map((file) => new URL(file, scope).href));
  const built = new URL('./assets/', scope).href;
  await Promise.all([...have].filter((url) => url.startsWith(built) && !wanted.has(url)).map((url) => cache.delete(url)));
};
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'futa-keep') e.waitUntil(keep()); });
/**
 * A page is saved with the files it names, never before them: a phone that met a new build just before it
 * lost its connection would otherwise open a page that cannot run. If one does not arrive the old saved
 * page stays, whose files are here; online, `stillOnSite` sees to it that it never outlives its build.
 */
const savePage = async (res) => {
  const cache = await caches.open(CACHE);
  const html = await res.clone().text();
  const named = [...new Set([...html.matchAll(/(?:src|href)="\.\/(assets\/[^"?#]+)"/g)].map((m) => new URL(m[1], scope).href))];
  const missing = [];
  for (const url of named) if (!(await cache.match(url))) missing.push(url);
  if (await save(cache, missing)) await cache.put('./index.html', res);
};
const navigate = async (event) => {
  // The page request is started first, exactly as before: navigation preload is usually already in
  // flight, and a first visit has nothing saved to answer with.
  const started = Promise.resolve(event.preloadResponse).then((preloaded) => preloaded || fetch(event.request));
  const cached = await savedPage();
  const savedEntry = await pageEntry(cached);
  let saving; // the worker is kept awake until it is done, the page never waits for it
  const network = started.then(async (res) => {
    if (res.ok && ownPage(res.url)) {
      const copy = res.clone();
      saving = savePage(copy).catch(() => undefined);
      // A deploy landed while pages are open: tell them the entry the saved page now names.
      if (savedEntry) {
        const entry = await pageEntry(res.clone());
        if (entry && entry !== savedEntry) announce(entry);
      }
    }
    return res;
  });
  event.waitUntil(network.then(() => saving, () => undefined));
  // A STALE-PAGE RECOVERY (owner, 2026-11-08: "territory keeps loading forever"): the page reloads with
  // ?_fresh= when its own code files are gone from the site. Answering that from the same saved page
  // would fail again, so the recovery waits for the network page (the saved one only when offline).
  if (new URL(event.request.url).searchParams.has('_fresh')) return network.catch(() => cached || Response.error());
  if (!cached) return network;
  // A page that names its own entry, whose entry is gone, must not be answered: its code files are
  // gone with it. Offline is never asked (there is no answer to get, and the saved page is the app).
  const offline = self.navigator && self.navigator.onLine === false;
  if (savedEntry && !offline && !(await stillOnSite(savedEntry, event.request.url))) {
    return network.catch(() => cached);
  }
  return cached;
};
// P-5: never cache the duel API. Cross-origin calls already bypass this worker; when the API
// is same-origin under the app path (or proxied), still skip caching match GETs.
const isDuelApi = (url) =>
  url.pathname.includes('/functions/v1/duel') ||
  url.pathname.includes('/v1/matches') ||
  url.pathname.includes('/v1/guests') ||
  url.pathname.includes('/v1/players') ||
  url.pathname.includes('/v1/health') ||
  url.pathname.includes('/v1/sweep');
// "YOUR MOVE" ALERTS (docs/online/YOUR-MOVE-PUSH.md; built 2026-12-20). Inert until the owner's keys exist:
// with no subscription, no push ever arrives. The server sends only { v, kind, match, opponent },
// encrypted for this browser (server/src/push/web-push.ts). One alert per match (the tag), a newer one
// quietly replaces the older; nothing while the player is looking at the game.
const yourMoveAlert = (data) => {
  if (!data || data.v !== 1 || data.kind !== 'move' || typeof data.match !== 'string' || !data.match) return null;
  const who = typeof data.opponent === 'string' ? data.opponent.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return { body: who ? `Your move against ${who}.` : 'Your move.', tag: `move:${data.match.slice(0, 80)}`, match: data.match.slice(0, 80) };
};
self.addEventListener('push', (e) => {
  let data = null;
  try { data = e.data ? e.data.json() : null; } catch { data = null; }
  const alert = yourMoveAlert(data);
  if (!alert) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    if (list.some((c) => c.visibilityState === 'visible' && c.focused)) return undefined;
    const badge = self.navigator && typeof self.navigator.setAppBadge === 'function'
      ? self.navigator.setAppBadge(1).catch(() => undefined) : undefined;
    return Promise.all([badge, self.registration.showNotification('FUTASAKU', {
      body: alert.body, tag: alert.tag, renotify: false,
      icon: new URL('./futasaku-icon-192.png', scope).href,
      data: { match: alert.match },
    })]);
  }).catch(() => undefined));
});
// Tapping the alert brings the game forward at the player's online matches (the app-icon shortcut's
// own route, ./?open=online), or tells an open game which match it was about.
self.addEventListener('notificationclick', (e) => {
  const match = e.notification && e.notification.data ? e.notification.data.match : null;
  e.notification.close();
  if (typeof match !== 'string') return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => new URL(c.url).pathname.startsWith(scope.pathname));
    if (open) {
      open.postMessage({ type: 'futasaku:your-move', match });
      return open.focus();
    }
    return self.clients.openWindow(new URL('./?open=online', scope).href);
  }).catch(() => undefined));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (isDuelApi(url)) return; // network only — never touch the cache
  if (req.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // The Art Lab (/art/, /test/art/) is a separate tool with its own worker: never cached, never
  // served from here. THIS TEST MUST STAY ABOVE `req.mode === 'navigate'`: `navigate` answers from
  // `./index.html`, so a navigation that reaches it is answered with the GAME. `(\/|$)` also covers
  // the bare `/art`, which forwards to `/art/`.
  if (/\/art(\/|$)/.test(url.pathname)) return;
  // The Content Studio (/content/, /test/content/) and the Clip Studio (/clip/) are owner tools with
  // their own pages: never cached, never served from here. Same rule as the Art Lab, and for the
  // same reason it must stay ABOVE the navigation branch, or the game would be shown in their place.
  if (/\/(?:content|clip)(\/|$)/.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    e.waitUntil(purge());
    e.respondWith(navigate(e));
  } else if (immutable(url)) {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      // Offline, the page's own icons and manifest (asked for with a stamp) have the plain copy saved at install.
      const res = await fetch(req).catch(async (error) => { const plain = await c.match(req, { ignoreSearch: true }); if (plain) return plain; throw error; });
      if (res.ok) await c.put(req, res.clone());
      return res;
    }));
  } else {
    // the manifest is asked for with a one-off ?r= (never cached by address): keep one copy for offline
    e.respondWith(networkFirst(req, url.pathname.endsWith('/manifest.json') ? url.pathname : req));
  }
});
