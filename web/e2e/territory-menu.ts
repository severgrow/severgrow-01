// THE TERRITORY MENU (owner, 2026-10-28): "fit map and my land was to be removed, and ranking,
// challenges, chat, latest should be separate options using just icons ... MENU button stays and it's
// the only button visible straight away, 4 other keys open after clicking menu ... tapping empty tile
// should NOT open the menu and still have option to grow/sell/challenge without opening the menu".
//
// A real economy (memory) behind the real HTTP app; the product build points at it. Three other
// players hold tiles, one of them right beside this device's own tile, so all three tile actions
// (grow, sell, challenge) can be reached from the tile bar.
//
//   PW_CHROMIUM=/opt/pw-browsers/chromium npx tsx web/e2e/territory-menu.ts
import { randomUUID } from 'node:crypto';
import { ONLINE } from '../../src/strings.js';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { preview } from 'vite';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { chainRouters } from '../../server/src/feedback/feedback.js';
import { createHttpServer } from '../../server/src/http.js';
import { createWorldEconomyRouter } from '../../server/src/seeds/router.js';
import { MemoryWorldEconomyStore } from '../../server/src/seeds/memory.js';
import { WorldEconomyService } from '../../server/src/seeds/service.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { WORLD_CELL_IDS } from '../../server/src/world.js';
import { createTerritoryChatRouter, memoryTerritoryChatStore } from '../../server/src/chat/territory.js';
import { seedSettings } from './helpers/settings-seed.js';
import { buildPage } from './helpers/build-page.js';

const CHROME = process.env.PW_CHROMIUM ?? undefined;
const SHOTS = process.env.SHOTS ?? '/tmp';
let failed = 0;
const check = (name: string, ok: boolean, note = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`);
};

const storage = new MemoryStorage();
const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: ['*'] };
const store = new MemoryWorldEconomyStore();
const economy = new WorldEconomyService(store, storage);
const service = new MatchService({ storage, config, economy });
const moderation={calls:0,release:null as null|(()=>void),reached:null as null|(()=>void)};
const chatRouter=createTerritoryChatRouter({store:memoryTerritoryChatStore(storage),service,storage});
const api = createHttpServer({service,config,live:chainRouters(async(req,path)=>{
  if(req.method==='POST'&&/^\/v1\/territory\/chat\/(report|block)$/.test(path)){
    moderation.calls++;await new Promise<void>(resolve=>{moderation.release=resolve;moderation.reached?.();});
  }
  return chatRouter(req,path);
},createWorldEconomyRouter({economy,authenticate:t=>service.authenticate(t)}))});
await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
const apiBase = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

const guestOf = async () => (await (await fetch(`${apiBase}/v1/guests`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()) as { token: string; player: { id: string; displayName: string | null; kind: string } };
const fund = (playerId: string, n: number) => store.adminAdjustSeeds({ playerId, delta: n * 100, reason: 'e2e', actorId: 'e2e', requestId: `fund-${playerId}-${n}`, now: Date.now() });
// three other players with land
const others = await Promise.all([guestOf(), guestOf(), guestOf()]);
const otherCells = [['0,0', '1,0', '2,0'], ['-5,3', '-4,3'], ['3,-6', '-1,-4']];
for (const [i, g] of others.entries()) {
  await fund(g.player.id, otherCells[i]!.length);
  for (const [j, cell] of otherCells[i]!.entries()) await store.claim(g.player.id, cell, `other-${i}-${j}-req`, Date.now() - (10 - j) * 60_000);
}
await fetch(`${apiBase}/v1/territory/chat`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${others[0]!.token}`},body:JSON.stringify({text:'Moderation fixture',requestId:randomUUID()})});
const me = await guestOf();
// OWNER CHANGED THE RULE (futa0.84, 2026-11-08): guests earn Seeds but only a signed-in account grows a
// planet tile (server/tests/guest-planet-claim.test.ts). This suite walks the account's tile bar, so the
// player is an account on the server and in the page (a guest's bar offers Sign in instead).
{
  const players = (storage as unknown as { players: Map<string, { kind: string; upgradedAt?: number | null }> }).players;
  const row = players.get(me.player.id)!;
  players.set(me.player.id, { ...row, kind: 'account', upgradedAt: Date.now() });
  me.player.kind = 'account';
}
await fund(me.player.id, 3);
await store.claim(me.player.id, '-2,-4', 'menu-owned-fixture', Date.now());
await store.acknowledgeInvitation(me.player.id); // the one-time 100 Seeds card is not what this suite tests
const identity = JSON.stringify({ token: me.token, playerId: me.player.id, displayName: me.player.displayName, kind: me.player.kind });

await buildPage({ CHANNEL: 'futa04', VITE_DUEL_API_URL: apiBase, VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_ANON_KEY: 'local-e2e-anon-key' });
const web = await preview({ configFile: 'web/vite.config.ts', preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const origin = web.resolvedUrls?.local?.[0]?.replace(/\/$/, '') ?? '';

const count = (p: Page, sel: string) => p.evaluate((s) => document.querySelectorAll(s).length, sel);
const keysOut = (p: Page) => p.evaluate(() => document.getElementById('online-world-keys')!.classList.contains('open'));
const visible = (p: Page, sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => {
  const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && !e.closest('[hidden]');
}).length, sel);
/** A tile's centre on screen, or null when it is outside the map window. */
const tileAt = (p: Page, id: string) => p.evaluate((cell) => {
  const el = document.querySelector(`.world-hex[data-cell-id="${cell}"]`);
  const svg = document.querySelector('.world-map-svg')?.getBoundingClientRect();
  if (!el || !svg) return null;
  const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
  return x > svg.left + 30 && x < svg.right - 30 && y > svg.top + 70 && y < svg.bottom - 70 ? { x, y } : null;
}, id);
/** Tap a tile with a real touch when it is on screen; otherwise select it from the keyboard. */
const tapTile = async (p: Page, id: string) => {
  const at = await tileAt(p, id);
  if (at) await p.touchscreen.tap(at.x, at.y);
  else { await p.focus(`.world-hex[data-cell-id="${id}"]`); await p.keyboard.press('Enter'); }
  await p.waitForTimeout(120);
  return !!at;
};
/** How far each key's drawn icon sits from its key's centre, in CSS px (ink, not the svg box). */
const iconOffsets = (p: Page) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#online-world-keys .world-key')].map((key) => {
  const svg = key.querySelector<SVGSVGElement>('svg.world-key-icon')!;
  const k = key.getBoundingClientRect(); const s = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal; const ink = (svg as unknown as SVGGraphicsElement).getBBox();
  const scale = Math.min(s.width / vb.width, s.height / vb.height);
  const ox = s.left + (s.width - vb.width * scale) / 2, oy = s.top + (s.height - vb.height * scale) / 2;
  const cx = ox + (ink.x - vb.x + ink.width / 2) * scale, cy = oy + (ink.y - vb.y + ink.height / 2) * scale;
  return { id: key.id, dx: +(cx - (k.left + k.width / 2)).toFixed(1), dy: +(cy - (k.top + k.height / 2)).toFixed(1) };
}));
/**
 * THE ROW'S LABELS (owner, 2026-12-15: the row showed "icons with no words"). Each visible key's small
 * label: its words, its box, and whether any two labels overlap or one leaves the map frame. Only
 * keys that are shown count (Achievements is hidden until a player has some).
 */
const rowLabels = (p: Page) => p.evaluate(() => {
  const g = document.getElementById('online-world-grid')!.getBoundingClientRect();
  const labels = [...document.querySelectorAll<HTMLElement>('#online-world-keys .world-key:not([hidden])')].map((key) => {
    const label = key.querySelector<HTMLElement>('.world-key-label');
    const r = label?.getBoundingClientRect();
    return { name: key.getAttribute('aria-label'), text: label?.textContent ?? null, hidden: label?.getAttribute('aria-hidden'),
      opacity: label ? Number(getComputedStyle(label).opacity) : 0, size: label ? parseFloat(getComputedStyle(label).fontSize) : 0,
      box: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null };
  });
  const boxes = labels.flatMap((l) => (l.box ? [l.box] : []));
  const overlaps = boxes.some((a, i) => boxes.some((b, j) => j > i && a.l < b.r - .5 && b.l < a.r - .5 && a.t < b.b - .5 && b.t < a.b - .5));
  const inside = boxes.length === labels.length && boxes.every((b) => b.l >= g.left && b.r <= g.right && b.t >= g.top && b.b <= g.bottom);
  const tops = boxes.map((b) => b.t);
  const oneLine = tops.length > 0 && Math.max(...tops) - Math.min(...tops) < .5;
  return { labels, overlaps, inside, oneLine };
});
// The bar's keys are ICON ONLY (owner, 2026-11-01), so each key's SPOKEN label is its name.
const barKey = (p: Page) => p.evaluate(() => {
  const bar = document.getElementById('online-world-selection')!;
  return bar.hidden ? null : (bar.querySelector('.world-claim-button')?.getAttribute('aria-label') ?? '');
});

const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript((raw) => {
    for (const p of ['', 'main2:', 'futa04:']) localStorage.setItem(`${p}severgrow.duel.identity.v1`, raw);
  }, identity);
  await seedSettings(page, { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'skip', reduceMotion: false, eyeCandy: false });
  await page.goto(origin + '/');
  await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 30_000 });
  await page.click('#menu-world');
  await page.waitForSelector('.world-hex.available', { timeout: 20_000 });
  await page.waitForTimeout(700);
  const before = await count(page, '.world-hex');
  check('the map opens at the v2 coast plus the land around the tiles', before >= WORLD_CELL_IDS.size, `${before} cells`);

  check('own tiles have a distinct static edge without relying on hue',await page.evaluate(()=>{
    const mine=document.querySelector('.world-hex.mine')!,other=document.querySelector('.world-hex.held')!;
    return parseFloat(getComputedStyle(mine).strokeWidth)>parseFloat(getComputedStyle(other).strokeWidth)&&(mine.getAttribute('aria-label')?.includes('YOURS')??false);
  }));
  // ---- at rest: MENU is the only key -------------------------------------------------------------
  check('Fit map and My land are gone', (await count(page, '#online-world-fit, #online-world-mine, .world-menu-tools')) === 0);
  check('at rest MENU is the only key visible on the map', (await visible(page, '.world-grid button')) === 1 && await page.isVisible('#online-world-menu'));
  check('the five keys are not reachable at rest', await page.evaluate(() => document.getElementById('online-world-keys')!.hasAttribute('inert')));
  const grid0 = await page.evaluate(() => { const g = document.getElementById('online-world-grid')!.getBoundingClientRect(); return { l: g.left, r: innerWidth - g.right }; });
  check('the map window is centred on the screen', Math.abs(grid0.l - grid0.r) <= 1, JSON.stringify(grid0));
  await page.screenshot({ path: `${SHOTS}/territory-rest-390.png` });

  // ---- MENU slides out five icon keys -------------------------------------------------------------
  const menuKey=page.locator('#online-world-menu');const menuRect=(await menuKey.boundingBox())!;
  await page.mouse.move(menuRect.x+menuRect.width/2,menuRect.y+menuRect.height/2);await page.mouse.down();await page.waitForTimeout(180);
  check('Territory hardware uses one native press depth',await menuKey.evaluate(e=>{const s=getComputedStyle(e);return s.transform==='none'&&Math.abs(Number(s.scale)-Number((e as HTMLElement).style.getPropertyValue('--press-depth')))<.002;}));
  await page.mouse.up();
  await page.waitForTimeout(320);
  check('MENU slides out its row', await keysOut(page) && (await page.getAttribute('#online-world-menu', 'aria-expanded')) === 'true');
  const row = await page.evaluate(() => {
    const menu = document.getElementById('online-world-menu')!.getBoundingClientRect();
    const grid = document.getElementById('online-world-grid')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('#online-world-keys .world-key')].map((k) => {
      const r = k.getBoundingClientRect();
      return { id: k.id, label: k.getAttribute('aria-label'), text: k.textContent?.replace(/\d/g, '').trim(), icon: !!k.querySelector('svg.world-key-icon'),
        top: Math.round(r.top - menu.top), w: Math.round(r.width), h: Math.round(r.height), left: r.left, right: r.right, gridL: grid.left, menuL: menu.left };
    });
  });
  check('five keys: ranking, challenges, achievements, colour, chat (LATEST removed)', row.map((k) => k.id).join(',') === 'world-key-ranking,world-key-challenges,world-key-achievements,world-key-colour,online-world-chat' && (await count(page, '#world-key-latest, #online-world-activity')) === 0, JSON.stringify(row.map((k) => k.id)));
  // OWNER CHANGED THE RULE (2026-12-15): the keys were icon-only (2026-10-28); each now also shows a
  // small label. OWNER CHANGED IT AGAIN (2026-12-17): the full names hung on two staggered lines, so
  // each label is now ONE short word on ONE line. The icon and the spoken (full) name are unchanged.
  const captions: Record<string, string> = {
    'world-key-ranking': ONLINE.worldKeyRanking, 'world-key-challenges': ONLINE.worldKeyChallenges,
    'world-key-achievements': ONLINE.worldKeyAchievements, 'world-key-colour': ONLINE.worldKeySkins, 'online-world-chat': ONLINE.worldKeyChat,
  };
  check('each key shows its icon and a short caption; its spoken name stays the full name', row.every((k) => k.icon && !!k.label && k.text === captions[k.id] && k.label !== ''), JSON.stringify(row.map((k) => [k.label, k.text])));
  const labels390 = await rowLabels(page);
  check('the labels are hidden from screen readers (the key\'s name already says it) and small', labels390.labels.every((l) => l.hidden === 'true' && l.size > 0 && l.size < 10), JSON.stringify(labels390.labels.map((l) => [l.text, l.size])));
  check('at 390px no two labels touch, all sit on one line, and every label stays inside the map', !labels390.overlaps && labels390.inside && labels390.oneLine, JSON.stringify(labels390.labels.map((l) => l.box && [l.box.l, l.box.t, l.box.r, l.box.b].map(Math.round))));
  await page.screenshot({ path: `${SHOTS}/territory-keys-390.png`, clip: { x: 0, y: Math.max(0, menuRect.y - 14), width: 390, height: 104 } });
  check('the row sits on MENU\'s line, every key 44px', row.every((k) => k.top === 0 && k.w === 44 && k.h === 44), JSON.stringify(row.map((k) => [k.top, k.w, k.h])));
  check('the row runs left to right in order and ends at MENU', row.every((k, i) => i === 0 || k.left > row[i - 1]!.right) && row[row.length - 1]!.right < row[row.length - 1]!.menuL && row[0]!.left >= row[0]!.gridL, JSON.stringify(row.map((k) => Math.round(k.left))));
  check('the podium icon carries 1, 2, 3', await page.evaluate(() => [...document.querySelectorAll('#world-key-ranking text')].map((t) => t.textContent).join('') === '123'));
  const offsets = await iconOffsets(page);
  check('every icon sits in the centre of its key (within 0.75px)', offsets.every((o) => Math.abs(o.dx) <= .75 && Math.abs(o.dy) <= .75), JSON.stringify(offsets));
  const glyph = await page.evaluate(() => { const k = document.getElementById('online-world-menu')!.getBoundingClientRect(); const g = document.querySelector('#online-world-menu .world-menu-glyph')!.getBoundingClientRect(); return { dx: Math.round((g.left + g.width / 2) - (k.left + k.width / 2)), dy: Math.round((g.top + g.height / 2) - (k.top + k.height / 2)) }; });
  check('MENU\'s close mark sits in the centre of MENU', Math.abs(glyph.dx) <= 1 && Math.abs(glyph.dy) <= 1, JSON.stringify(glyph));
  check('the challenges key carries the swords', (await count(page, '#world-key-challenges svg path.fill')) === 1);
  await page.screenshot({ path: `${SHOTS}/territory-keys-390.png` });

  // ---- each key opens its own page ---------------------------------------------------------------
  await page.click('#world-key-ranking');
  await page.waitForSelector('#online-world-panel:not([hidden])');
  check('RANKING opens its own page', (await page.getAttribute('#online-world-panel', 'data-pane')) === 'ranking' && (await page.textContent('#world-panel-title')) === 'Ranking');
  check('the ranking lists every player', (await count(page, '.world-ranking-row')) === 4);
  check('ranking has no chase sentence or progress meter', (await count(page, '.world-standing-line, .world-standing-meter')) === 0);
  check('the open key is lit', await page.evaluate(() => document.getElementById('world-key-ranking')!.classList.contains('on')));
  const under = await page.evaluate(() => { const p = document.getElementById('online-world-panel')!.getBoundingClientRect(); const k = document.getElementById('online-world-menu')!.getBoundingClientRect(); return p.top - k.bottom; });
  check('the window hangs under the key row, so the keys stay in reach', under >= 4 && under <= 12, String(under));
  check('the keys stay out while a page is open', (await visible(page, '#online-world-keys .world-key')) === 5);
  check('while a page is open the labels step aside (its title names it)', (await rowLabels(page)).labels.every((l) => l.opacity === 0));
  await page.screenshot({ path: `${SHOTS}/territory-ranking-390.png` });
  await page.click('#world-key-challenges');
  await page.waitForTimeout(200);
  check('CHALLENGES swaps the page in place', (await page.getAttribute('#online-world-panel', 'data-pane')) === 'challenges' && await page.isVisible('#world-challenges-empty'));
  await page.click('#world-key-challenges');
  // The panel leaves through its existing motion; wait for that state rather than sampling
  // a fixed 200 ms frame that can land mid-exit on a busy browser runner.
  await page.waitForSelector('#online-world-panel', { state: 'hidden', timeout: 2000 });
  const pressed = await iconOffsets(page);
  check('icons stay centred after a key has been pressed (the press layer is not a grid row)', pressed.every((o) => Math.abs(o.dx) <= .75 && Math.abs(o.dy) <= .75), JSON.stringify(pressed));
  check('pressing the lit key again shuts its page', await page.isHidden('#online-world-panel') && await keysOut(page));
  await page.click('#online-world-chat');
  await page.waitForSelector('#online-world-chat-panel:not([hidden])');
  check('CHAT opens the chat on its own', await page.isHidden('#online-world-panel') && (await page.getAttribute('#online-world-chat', 'aria-expanded')) === 'true');
  // VOICES OVER THE PLANET (owner, 2026-12-22): low at the map's foot, at most half of it, the key row
  // clear, the way out, the line and the send key on one row.
  await page.locator('#online-world-chat-panel').evaluate((e) => Promise.allSettled(e.getAnimations().map((m) => m.finished))); // its size at rest, not on the way in
  const chatBox = await page.evaluate(() => { const [g, c, k, x, i, s] = ['.world-grid', '#online-world-chat-panel', '#online-world-chat', '#world-chat-back', '#world-chat-input', '#world-chat-send'].map((q) => document.querySelector(q)!.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect, DOMRect, DOMRect, DOMRect]; return { share: c.height / g.height, foot: g.bottom - c.bottom, clear: c.top - k.bottom, close: [x.width, x.height], row: [x, i, s].map((b) => Math.round(b.top + b.height / 2)), order: x.right <= i.left && i.right <= s.left && s.right <= c.right }; });
  check('the chat rests at the map\'s foot in at most half of it', chatBox.share <= .5 && chatBox.foot >= 0 && chatBox.foot <= 14 && chatBox.clear > 0, JSON.stringify(chatBox));
  check('close, the line and send share one row, each its own place', Math.max(...chatBox.row) - Math.min(...chatBox.row) <= 1 && chatBox.order && chatBox.close.every((v) => v >= 44), JSON.stringify(chatBox));
  await page.locator('#world-chat-input').dispatchEvent('keydown',{key:'Escape',isComposing:true,keyCode:229,bubbles:true});
  check('IME Escape preserves Territory chat',await page.isVisible('#online-world-chat-panel'));
  await page.locator('.world-chat-line').first().click();
  // A MESSAGE LEADS TO ITS WRITER (2026-12-21): their land's colour beside the name, and two keys to
  // their land and their profile before the two safety keys.
  const writer = await page.evaluate(() => {
    const line = document.querySelector<HTMLElement>('.world-chat-line')!;
    const keys = [...line.querySelectorAll<HTMLElement>('.world-chat-mod button')].map((k) => ({ action: k.dataset.action, h: k.getBoundingClientRect().height, name: k.getAttribute('aria-label') }));
    const swatch = line.querySelector<HTMLElement>('.world-chat-land')!;
    return { keys, held: swatch.classList.contains('held'), colour: getComputedStyle(swatch).backgroundColor };
  });
  check('a message shows its writer\'s land colour', writer.held && !/, 0\.15\)|rgba\(0, 0, 0, 0\)/.test(writer.colour), writer.colour);
  check('a picked message offers land, profile, block and report, each 44px high', writer.keys.map((k) => k.action).join() === 'land,profile,block,report' && writer.keys.every((k) => k.h >= 44) && /'s land$/.test(writer.keys[0]!.name ?? ''), JSON.stringify(writer.keys));
  await page.screenshot({ path: `${SHOTS}/territory-chat-writer-390.png` });
  let reached=new Promise<void>(resolve=>{moderation.reached=resolve;});
  await page.locator('.world-chat-mod [data-action="report"]').dispatchEvent('click');
  await page.locator('.world-chat-mod [data-action="report"]').dispatchEvent('click');
  await reached;
  check('rapid reporting makes one request',moderation.calls===1);
  check('moderation controls show their pending state',await page.locator('.world-chat-mod [data-action="report"]').isDisabled()&&await page.locator('.world-chat-mod [data-action="block"]').isDisabled());
  moderation.release?.();
  await page.waitForFunction(expected=>document.getElementById('world-chat-status')?.textContent===expected,ONLINE.worldChatReported);
  await page.locator('.world-chat-line').first().click();
  await page.locator('.world-chat-mod [data-action="block"]').click();
  reached=new Promise<void>(resolve=>{moderation.reached=resolve;});
  await page.locator('.world-chat-mod [data-action="block"]').dispatchEvent('click');
  await page.locator('.world-chat-mod [data-action="block"]').dispatchEvent('click');
  await reached;check('confirmed rapid blocking makes one request',moderation.calls===2);
  moderation.release?.();await page.locator('.world-chat-line').waitFor({state:'hidden'});
  check('blocking still filters the opponent messages',await page.locator('.world-chat-line').count()===0);

  await page.click('#world-key-ranking');
  await page.waitForTimeout(200);
  check('one window at a time: a page shuts the chat', await page.isHidden('#online-world-chat-panel') && await page.isVisible('#online-world-panel'));
  await page.click('#online-world-chat');
  await page.waitForSelector('#online-world-chat-panel:not([hidden])');
  await page.click('#world-chat-back');
  await page.waitForTimeout(200);
  check('the chat\'s close key shuts it and leaves the keys out', await page.isHidden('#online-world-chat-panel') && await keysOut(page));
  // ---- ACHIEVEMENTS (owner, 2026-10-29): one-time Seeds, claimed from the row ------------------
  check('the achievements key lights when a reward is ready (this player holds a tile)',
    (await page.textContent('#world-key-achievements .world-deck-count'))?.trim() !== '' && await page.isVisible('#world-key-achievements .world-deck-count'));
  await page.click('#world-key-achievements');
  await page.waitForSelector('#online-world-panel[data-pane="achievements"]:not([hidden])');
  check('ACHIEVEMENTS lists all 35 goals in five sections', (await count(page, '.world-achievement')) === 35 && (await count(page, '.world-achievement-heading')) === 5);
  check('no intro line and no reward teaser (owner, 2026-10-30)', (await count(page, '#world-achievements-intro, .world-achievement-reward')) === 0 && !(await page.textContent('#online-world-achievements'))?.toLowerCase().includes('seeds for your first'));
  const seedsBefore = Number((await page.textContent('#online-world-wallet'))?.replace(/\D/g, '') ?? 0);
  check('an earned reward is a COLLECT key; an unearned row has no action', (await page.getAttribute('.world-achievement.ready', 'data-state')) === 'ready' && (await count(page, '.world-achievement[data-state="open"] .world-achievement-claim')) === 0);
  await page.click('.world-achievement.ready .world-achievement-claim');
  await page.waitForSelector('.world-achievement.claimed', { timeout: 10_000 });
  const seedsAfter = Number((await page.textContent('#online-world-wallet'))?.replace(/\D/g, '') ?? 0);
  check('COLLECT pays the Seeds into the wallet at once', seedsAfter - seedsBefore === 100, `${seedsBefore} -> ${seedsAfter}`);
  check('a claimed row is a tick, and the moment plays once', (await count(page, '.world-achievement.claimed .world-achievement-done')) === 1 && (await count(page, '.world-achievement.just-claimed')) <= 1);
  await page.screenshot({ path: `${SHOTS}/territory-achievements-390.png` });
  await page.click('#world-key-ranking');
  await page.waitForSelector('#online-world-panel:not([hidden])');
  await page.click('#online-world-menu');
  await page.waitForTimeout(300);
  check('MENU folds the row and the page away', !(await keysOut(page)) && await page.isHidden('#online-world-panel') && (await visible(page, '.world-grid button')) === 1);

  // ---- a tap selects; the tile bar carries grow / sell / challenge -------------------------------
  const free = await page.evaluate(() => {
    const svg = document.querySelector('.world-map-svg')!.getBoundingClientRect();
    for (const el of document.querySelectorAll('.world-hex.available')) {
      const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (x > svg.left + 60 && x < svg.right - 60 && y > svg.top + 120 && y < svg.bottom - 120) return { x, y, id: el.getAttribute('data-cell-id')! };
    }
    return null;
  });
  if (!free) throw new Error('no free tile on screen');
  const viewBefore = await page.getAttribute('.world-map-svg', 'viewBox');
  await page.touchscreen.tap(free.x, free.y);
  await page.waitForTimeout(150);
  check('tapping a free tile opens no menu and no window', await page.isHidden('#online-world-panel') && !(await keysOut(page)) && await page.isHidden('#online-world-chat-panel'));
  check('…and does not move the map', (await page.getAttribute('.world-map-svg', 'viewBox')) === viewBefore);
  check('the tile bar offers Grow a tile (icon key)', (await barKey(page)) === ONLINE.worldGrowKey, String(await barKey(page)));
  const barBox = await page.evaluate(() => { const b = document.getElementById('online-world-selection')!.getBoundingClientRect(); const g = document.getElementById('online-world-grid')!.getBoundingClientRect(); return { bottom: Math.round(g.bottom - b.bottom), centre: Math.round((b.left + b.right) / 2 - (g.left + g.right) / 2) }; });
  check('the bar floats at the map\'s foot, centred', barBox.bottom >= 8 && barBox.bottom <= 16 && Math.abs(barBox.centre) <= 1, JSON.stringify(barBox));
  await page.screenshot({ path: `${SHOTS}/territory-grow-bar-390.png` });
  await page.click('#online-world-selection .world-claim-button');
  check('GROW asks once more', (await barKey(page)) === ONLINE.worldGrowConfirm);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(900);
  check('a background refresh keeps the armed key', (await barKey(page)) === ONLINE.worldGrowConfirm);
  await page.click('#online-world-selection .world-claim-button');
  await page.waitForFunction((id) => document.querySelector(`.world-hex[data-cell-id="${id}"]`)?.classList.contains('mine'), free.id, { timeout: 10_000 });
  check('CONFIRM GROW grows the tile from the bar', true);
  await page.waitForTimeout(300);
  const sellLabel = await barKey(page);
  check('the tile bar now offers to sell it', /sell/i.test(sellLabel ?? ''), String(sellLabel));
  // THE BAR FADES AWAY (0.9 polish, 2026-12-04): letting a tile go used to cut the bar out in one
  // frame although it fades in. It now fades out on the close beat (opacity only: it stays centred),
  // takes no taps while it fades, and is hidden when the fade ends; picking a tile again mid-fade
  // simply keeps it. Driven from inside the page so the timing does not depend on round trips.
  // (A string, not a function: tsx would wrap the helpers below in a __name() the page lacks.)
  const fade = await page.evaluate(`(async (id) => {
    const bar = document.getElementById('online-world-selection');
    const hex = document.querySelector(\`.world-hex[data-cell-id="\${id}"]\`);
    const enter = () => hex.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const centre = () => { const r = bar.getBoundingClientRect(); return Math.round(r.left + r.width / 2); };
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const before = centre();
    enter(); // let it go
    const leaving = { hidden: bar.hidden, closing: bar.classList.contains('ix-closing'), fading: bar.getAnimations().length > 0 };
    // Halfway through, read exactly at the fade's midpoint: a slow runner may not have drawn a frame
    // 40 ms after the tap, which left the fade at its first value (CI, 2026-12-04). Holding the fade at
    // half its duration checks the same moment on any machine, then lets it run on.
    // The fade is the one animation the code starts itself (a stylesheet transition may run beside it).
    const fadeAnim = bar.getAnimations().find((a) => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation));
    if (fadeAnim) { fadeAnim.pause(); fadeAnim.currentTime = fadeAnim.effect.getComputedTiming().duration / 2; }
    else await wait(40);
    const mid = { hidden: bar.hidden, opacity: +getComputedStyle(bar).opacity, centre: centre() };
    fadeAnim?.play();
    enter(); // picked again mid-fade
    const kept = { hidden: bar.hidden, closing: bar.classList.contains('ix-closing'), opacity: +getComputedStyle(bar).opacity };
    enter(); // and let go for good
    await wait(400);
    return { before, leaving, mid, kept, gone: bar.hidden, left: bar.classList.contains('ix-closing') };
  })(${JSON.stringify(free.id)})`) as {
    before: number; leaving: { hidden: boolean; closing: boolean; fading: boolean };
    mid: { hidden: boolean; opacity: number; centre: number }; kept: { hidden: boolean; closing: boolean; opacity: number };
    gone: boolean; left: boolean;
  };
  check('letting a tile go fades the bar instead of cutting it', !fade.leaving.hidden && fade.leaving.closing && fade.leaving.fading, JSON.stringify(fade.leaving));
  check('…part-way through it is still there, fading, and still centred', !fade.mid.hidden && fade.mid.opacity > 0 && fade.mid.opacity < 1 && Math.abs(fade.mid.centre - fade.before) <= 1, JSON.stringify({ ...fade.mid, before: fade.before }));
  check('…picking the tile again mid-fade keeps the bar, whole', !fade.kept.hidden && !fade.kept.closing && fade.kept.opacity === 1, JSON.stringify(fade.kept));
  check('…and once the fade ends the bar is hidden, with nothing left over', fade.gone && !fade.left, JSON.stringify(fade));
  // Back on the tile from the keyboard (a tap here would pair with the next one as a double tap).
  await page.focus(`.world-hex[data-cell-id="${free.id}"]`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  check('the bar comes back for the tile', /sell/i.test((await barKey(page)) ?? ''), String(await barKey(page)));
  await tapTile(page, free.id);
  check('a second tap on the same tile lets it go', await page.locator('#online-world-selection').waitFor({ state: 'hidden', timeout: 1000 }).then(() => true, () => false));
  const touched = await tapTile(page, '-1,-4');
  check('a rival tile beside mine offers CHALLENGE in the bar', (await barKey(page)) === 'CHALLENGE', `${await barKey(page)} (${touched ? 'touch' : 'keyboard'})`);
  check('…without opening the offer by itself', (await count(page, '.world-challenge-sheet:not([hidden])')) === 0);
  await page.click('#online-world-selection .world-claim-button');
  await page.waitForTimeout(600);
  check('CHALLENGE opens the challenge offer', (await count(page, '.world-challenge-sheet:not([hidden])')) === 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // ---- a tap on the map shuts an open page --------------------------------------------------------
  await page.click('#online-world-menu');
  await page.waitForTimeout(250);
  await page.click('#world-key-ranking');
  await page.waitForSelector('#online-world-panel:not([hidden])');
  // Tap an actual exposed tile, not an arbitrary percentage that can land in SVG padding
  // or under the ranking window as its typography/spacing changes.
  const mapTap = await page.evaluate(()=>{
    for(const tile of document.querySelectorAll('.world-hex[data-cell-id]')){
      const r=tile.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      if(document.elementFromPoint(x,y)?.closest('.world-hex')===tile)return {x,y};
    }
    return null;
  });
  if(!mapTap)throw new Error('the open ranking leaves an exposed map tile to tap');
  await page.touchscreen.tap(mapTap.x,mapTap.y);
  await page.waitForTimeout(250);
  check('a tap on the map shuts the open page and selects the tile', await page.isHidden('#online-world-panel') && await page.isVisible('#online-world-selection'));
  // a ranking row glides the view to that player
  await page.click('#world-key-ranking');
  await page.waitForSelector('#online-world-panel:not([hidden])');
  const glideFrom = await page.getAttribute('.world-map-svg', 'viewBox');
  await page.locator('.world-ranking-row').nth(1).click();
  await page.waitForTimeout(80);
  const mid = await page.getAttribute('.world-map-svg', 'viewBox');
  const moving = await page.evaluate(() => document.getElementById('online-world-grid')!.classList.contains('moving'));
  await page.waitForTimeout(700);
  const glideTo = await page.getAttribute('.world-map-svg', 'viewBox');
  check('a ranking row glides the map to that player', glideTo !== glideFrom && mid !== glideTo && moving, `${glideFrom} → ${mid} → ${glideTo}`);
  check('the map rests sharp again after the glide', !(await page.evaluate(() => document.getElementById('online-world-grid')!.classList.contains('moving'))));
  await page.click('#online-world-menu');
  await page.waitForTimeout(250);

  // Return through normal navigation to clear the completed grow/sell notice before comparing
  // identical viewports. Resizing the reading area legitimately changes the viewBox height.
  await page.click('#online-world-back');await page.click('#menu-world');
  await page.waitForSelector('.world-map-svg');await page.waitForTimeout(350);

  // ---- gestures ---------------------------------------------------------------------------------
  const rect = (await page.locator('.world-map-svg').boundingBox())!;
  const x = rect.x + rect.width * .5, y = rect.y + rect.height * .5;
  const wheelFrom = await page.getAttribute('.world-map-svg', 'viewBox');
  await page.mouse.move(x, y); await page.mouse.wheel(0, -80); await page.waitForTimeout(100);
  check('wheel zoom works', (await page.getAttribute('.world-map-svg', 'viewBox')) !== wheelFrom);
  // A NORMAL-PACE second tap releases the tile; two taps inside `DOUBLE_TAP_MS` (280ms) are a
  // double tap, which the map deliberately spends on the zoom toggle instead of deselecting. The
  // suite used to take its chances on the gap between two `tapTile` calls.
  await tapTile(page, '0,0'); await page.waitForTimeout(350); await tapTile(page, '0,0');
  const beforePinch = await page.getAttribute('.world-map-svg', 'viewBox');
  const cdp = await context.newCDPSession(page);
  const points = (d: number) => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(35) });
  for (const d of [42, 50, 58, 65]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(150);
  check('real touch pinch zooms', (await page.getAttribute('.world-map-svg', 'viewBox')) !== beforePinch);
  check('pinch release does not select a tile', await page.isHidden('#online-world-selection'));
  await page.waitForTimeout(200);
  check('the soft focus returns once the map rests', !(await page.evaluate(() => document.getElementById('online-world-grid')!.classList.contains('moving'))));

  const cameraBefore=await page.getAttribute('.world-map-svg','viewBox');
  await page.click('#online-world-back');await page.click('#menu-world');
  await page.waitForSelector('.world-map-svg');await page.waitForTimeout(350);
  const sameCamera=async()=>page.locator('.world-map-svg').evaluate((svg,expected)=>svg.getAttribute('viewBox')!.split(' ').every((v,i)=>Math.abs(Number(v)-Number(expected!.split(' ')[i]))<.01),cameraBefore);
  check('returning to Territory preserves the deliberate camera',await sameCamera(),JSON.stringify({before:cameraBefore,after:await page.getAttribute('.world-map-svg','viewBox'),stored:await page.evaluate(()=>localStorage.getItem('futasaku.world.camera.v1'))}));
  await page.reload();await page.waitForFunction(()=>(window as any).__severgrow?.ready?.()===true);
  await page.click('#menu-world');await page.waitForSelector('.world-map-svg');await page.waitForTimeout(350);
  check('reloading also restores the Territory camera',await sameCamera(),JSON.stringify({before:cameraBefore,after:await page.getAttribute('.world-map-svg','viewBox')}));
  await page.click('#online-world-menu');await page.click('#world-key-colour');
  await page.waitForSelector('#world-skin-switch');
  // OWNER CHANGED THE RULE (2026-12-08, the 0.9 release): skins are live, so this signed-in account
  // gets the picker at the live address. Until then this pinned "Skins are unavailable in this build."
  check('the Skins pane on the live address offers the eight sets to an account', (await page.locator('#world-skin-switch .world-skin-tile:visible').count()) === 8, `${await page.locator('#world-skin-switch .world-skin-tile:visible').count()} tiles; note: ${await page.locator('.world-skin-locked').isVisible() ? await page.textContent('.world-skin-locked') : 'hidden'}`);
  check('the pane has no colour palette: skins only', (await page.locator('#world-colour-sheet').count()) === 0);
  await page.screenshot({path:`${SHOTS}/territory-skins-390.png`});
  // a locked one answers a touch, quietly (owner, 2026-12-31): its level fades in under its name, and nothing moves
  const skinAt = (id: string) => page.evaluate((v) => {
    const tile = document.querySelector(`#world-skin-switch [data-value="${v}"]`)!, tag = tile.querySelector('.world-skin-tag')!, box = document.getElementById('world-skin-switch')!.getBoundingClientRect();
    return { said: Number(getComputedStyle(tag).opacity) > .9 ? tag.textContent : '', worn: tile.getAttribute('aria-pressed'), height: Math.round(box.height), names: [...document.querySelectorAll('#world-skin-switch .world-skin-name')].map((n) => Math.round(n.getBoundingClientRect().top)) };
  }, id);
  const quiet = await skinAt('water');
  check('the skin names stand on two straight lines', new Set(quiet.names).size === 2, String(quiet.names));
  await page.click('#world-skin-switch [data-value="water"]', { force: true }); await page.mouse.move(4, 4); await page.waitForTimeout(400);
  const told = await skinAt('water');
  check('a locked skin is silent until it is touched, then says its level; it is not worn and nothing moves', quiet.said === '' && told.said === 'Level 60' && told.worn === 'false' && told.height === quiet.height, JSON.stringify({ quiet, told }));
  await page.screenshot({path:`${SHOTS}/territory-skins-asked-390.png`});
  await page.click('#online-world-menu');await page.waitForTimeout(250);

  // ---- small, landscape and desktop ---------------------------------------------------------------
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(200);
  await page.click('#online-world-menu'); await page.waitForTimeout(300);
  const narrow = await page.evaluate(() => {
    const g = document.getElementById('online-world-grid')!.getBoundingClientRect();
    return [...document.querySelectorAll('#online-world-keys .world-key')].every((k) => { const r = k.getBoundingClientRect(); return r.left >= g.left + 4 && r.right <= g.right; });
  });
  check('on a 320px phone the whole row fits inside the map', narrow);
  const labels320 = await rowLabels(page);
  check('on a 320px phone no two labels touch, all sit on one line, and every label stays inside the map', !labels320.overlaps && labels320.inside && labels320.oneLine && labels320.labels.every((l) => l.opacity === 1 && !!l.text && l.text.length <= 7), JSON.stringify(labels320.labels.map((l) => [l.text, l.box && [l.box.l, l.box.t, l.box.r, l.box.b].map(Math.round)])));
  await page.screenshot({ path: `${SHOTS}/territory-keys-320.png` });
  await page.setViewportSize({ width: 360, height: 640 }); await page.waitForTimeout(200);
  const labels360 = await rowLabels(page);
  check('on a 360px phone no two labels touch, all sit on one line, and every label stays inside the map', !labels360.overlaps && labels360.inside && labels360.oneLine && labels360.labels.every((l) => l.opacity === 1), JSON.stringify(labels360.labels.map((l) => [l.text, l.box && [l.box.l, l.box.t, l.box.r, l.box.b].map(Math.round)])));
  await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(200);
  await page.click('#world-key-ranking'); await page.waitForTimeout(200);
  check('narrow phone window stays within the viewport', await page.locator('#online-world-panel').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  await page.screenshot({ path: `${SHOTS}/territory-ranking-320.png` });
  await page.click('#online-world-menu'); await page.waitForTimeout(250);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.click('#online-world-menu'); await page.waitForTimeout(250);
  await page.click('#online-world-chat');
  await page.waitForSelector('#online-world-chat-panel:not([hidden])');
  await page.evaluate(() => { Object.defineProperty(visualViewport, 'height', { configurable: true, value: 240 }); visualViewport!.dispatchEvent(new Event('resize')); });
  check('landscape keyboard keeps chat usable', await page.locator('#world-chat-input').evaluate((e) => e.getBoundingClientRect().bottom <= visualViewport!.height));
  await page.evaluate(() => { delete (visualViewport as any).height; visualViewport!.dispatchEvent(new Event('resize')); });
  await page.click('#world-chat-back');
  await page.click('#online-world-menu'); await page.waitForTimeout(250);
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300);
  check('desktop also shows only MENU at rest', (await visible(page, '.world-grid button')) === 1);
  await page.click('#online-world-menu'); await page.waitForTimeout(300);
  const deskOffsets = await iconOffsets(page);
  const glyph2 = await page.evaluate(() => { const k = document.getElementById('online-world-menu')!.getBoundingClientRect(); const g = document.querySelector('#online-world-menu .world-menu-glyph')!.getBoundingClientRect(); const c = document.querySelector('#world-key-challenges .world-deck-count') as HTMLElement; return { dx: Math.round((g.left + g.width / 2) - (k.left + k.width / 2)), dy: Math.round((g.top + g.height / 2) - (k.top + k.height / 2)), countPos: getComputedStyle(c).position }; });
  check('after many presses MENU\'s mark is still centred and the lamp still rides the corner', Math.abs(glyph2.dx) <= 1 && Math.abs(glyph2.dy) <= 1 && glyph2.countPos === 'absolute', JSON.stringify(glyph2));
  check('on desktop too every icon is centred in its key', deskOffsets.every((o) => Math.abs(o.dx) <= .75 && Math.abs(o.dy) <= .75), JSON.stringify(deskOffsets));
  const labelsDesk = await rowLabels(page);
  check('on desktop no two labels touch, all sit on one line, and every label stays inside the map', !labelsDesk.overlaps && labelsDesk.inside && labelsDesk.oneLine, JSON.stringify(labelsDesk.labels.map((l) => [l.text, l.box && [l.box.l, l.box.t, l.box.r, l.box.b].map(Math.round)])));
  await page.click('#world-key-ranking'); await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/territory-ranking-desktop.png` });
  await context.close();

  // ---- WHILE YOU WERE AWAY (2026-12-21): the next visit says what happened to my land, once ---------
  {
    const again = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
    const visit = await again.newPage();
    await visit.addInitScript((raw) => {
      for (const p of ['', 'main2:', 'futa04:']) localStorage.setItem(`${p}severgrow.duel.identity.v1`, raw);
    }, identity);
    await seedSettings(visit, { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'skip', reduceMotion: false, eyeCandy: false });
    const openPlanet = async () => {
      await visit.goto(origin + '/');
      await visit.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 30_000 });
      await visit.click('#menu-world');
      await visit.waitForSelector('.world-hex.mine', { timeout: 20_000 });
      await visit.waitForFunction(() => Object.keys(localStorage).some((k) => k.endsWith('severgrow.world.visit.v1')), undefined, { timeout: 20_000 });
      await visit.waitForTimeout(400);
    };
    await openPlanet();
    check('a first visit has no news', await visit.isHidden('#online-world-selection'));
    const rival = others[2]!;
    await fund(rival.player.id, 1);
    await store.claim(rival.player.id, '-1,-5', 'news-neighbour', Date.now());
    await openPlanet();
    await visit.waitForSelector('#online-world-selection:not([hidden])', { timeout: 20_000 });
    const news = await visit.evaluate(() => {
      const bar = document.getElementById('online-world-selection')!, line = bar.querySelector<HTMLElement>('.world-selection-line')!, r = bar.getBoundingClientRect();
      return { text: line.textContent ?? '', cut: line.scrollWidth > line.clientWidth + 1, inside: r.left >= 0 && r.right <= innerWidth };
    });
    check('the next visit says who grew next to me, whole, on the smallest phone', /grew next to you$/.test(news.text) && !news.cut && news.inside, JSON.stringify(news));
    check('…with one key, SHOW ME', (await barKey(visit)) === ONLINE.worldNewsShow && (await count(visit, '#online-world-selection .world-claim-button')) === 1);
    await visit.screenshot({ path: `${SHOTS}/territory-news-320.png` });
    await visit.click('#online-world-selection .world-claim-button');
    await visit.waitForFunction(() => document.querySelector('.world-hex[data-cell-id="-1,-5"]')?.classList.contains('selected'));
    check('SHOW ME picks that tile and offers its owner\'s profile', (await count(visit, '#online-world-selection [data-action="profile"]')) === 1);
    await openPlanet();
    check('news is said once', await visit.isHidden('#online-world-selection'));
    await again.close();
  }
} finally {
  await browser.close();
  await web.close();
  await new Promise<void>((resolve) => api.close(() => resolve()));
}
if (failed) {
  console.log(`${failed} territory-menu checks failed`);
  process.exit(1);
}
console.log('territory-menu checks passed');
process.exit(0);
