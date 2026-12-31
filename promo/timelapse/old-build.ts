// Opens one old build in a browser that can reach NOTHING but this machine, and resumes its saved game.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.webmanifest': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
/** Serves a build at `/` and at `/test/`, exactly the two addresses the game itself is published at. */
export const serve = (dir: string): Promise<{ port: number; close(): void }> => new Promise((done) => {
  const server = createServer((req, res) => {
    let path = decodeURIComponent((req.url ?? '/').split('?')[0]!).replace(/^\/test(?=\/)/, '');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(dir, normalize(path));
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  server.listen(0, '127.0.0.1', () => done({ port: (server.address() as AddressInfo).port, close: () => server.close() }));
});

export const launch = (extra: string[] = []) => chromium.launch({
  executablePath: '/opt/pw-browsers/chromium',
  args: [...extra, '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // no name resolves except this machine: an old build cannot find the live server even by accident
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--no-proxy-server'],
});

export type Open = { width: number; height: number; scale: number; route?: string; query?: string; touch?: boolean; save?: { key: string; value: unknown } | null; settings?: Record<string, unknown>; store?: Record<string, string>; before?: (context: any, page: any) => Promise<void> };
const PREFIXES = ['', 'test:', 'test2:', 'main2:', 'futa03:', 'futa04:', 'futa05:', 'futa05-test:'];

export const open = async (browser: any, port: number, o: Open) => {
  const context = await browser.newContext({ viewport: { width: o.width, height: o.height }, deviceScaleFactor: o.scale, hasTouch: o.touch ?? true, isMobile: o.touch ?? true, serviceWorkers: 'block' });
  const refused: string[] = [];
  await context.route('**/*', (route: any) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && Number(url.port) === port || url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    refused.push(url.host); return route.abort();
  });
  // tsx names functions through this helper; the page needs it too
  await context.addInitScript('window.__name = (f) => f;');
  await context.addInitScript(({ save, store, prefixes }: any) => {
    if (sessionStorage.getItem('promo-seeded')) return;
    sessionStorage.setItem('promo-seeded', '1');
    for (const p of prefixes) {
      if (save) localStorage.setItem(p + save.key, JSON.stringify(save.value));
      localStorage.setItem(`${p}severgrow.unlocks.v1`, 'all');
      for (const [k, v] of Object.entries(store ?? {})) localStorage.setItem(p + k, v as string);
    }
  }, { save: o.save ?? null, store: o.store ?? {}, prefixes: PREFIXES });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(String(e).slice(0, 160)));
  await o.before?.(context, page);
  await page.goto(`http://127.0.0.1:${port}${o.route ?? '/'}${o.query ?? ''}`, { waitUntil: 'load' });
  return { context, page, errors, refused };
};

/** Continue the saved game the way that version does it: its own Continue key, on show or behind the menu. */
export const resume = async (page: any) => {
  await page.waitForTimeout(900);
  if (await page.locator('#menu-continue').count()) {
    await page.evaluate(() => (document.getElementById('menu-continue') as HTMLButtonElement).click());
  }
  await page.waitForTimeout(400);
};
export const readGame = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
