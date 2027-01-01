// THE FIRST THREE GAMES, PLAYED BADLY (first-games.ts and short-course.ts play them well). What must hold
// whatever a new player does. Rewritten 2027-01-01, when these games replaced the worded ones at the live
// address (the sentences in a box went with them; the promises stayed):
//   - taps all over the screen: each one on a game thing plays the lit move, picks up, or shakes its head;
//     nothing else is ever played, and the game is still won from wherever they left it;
//   - a refresh in the middle comes back to the same position with the same thing lit;
//   - hints off: no light, no hand, no words from game 4 on, and the game still plays to its end (games 1 to 3
//     keep their light: only what is lit can be played there);
//   - the display says hello until the first card, then the score; the lit thing
//     breathes until the player acts, by transform alone, and holds still while the page is hidden.
//   FUTA_DIST=… node --import tsx web/e2e/course-robust.ts
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { CAMPAIGN_LEVELS } from '../../src/campaign/index.js';
import { LESSON } from '../../src/strings.js';
import { litTarget } from '../src/lessons/lesson-view.js';
import type { Lit } from '../src/lessons/lessons.js';
import { productFixture } from './helpers/product-fixture.js';

type Action = { t: string };
type Hook = {
  ready(): boolean; busy(): boolean; sel(): unknown; legal(): Action[]; lesson(): { level: number; beat: { id: string; lit: Lit } | null } | null;
  lessonMove(): Action | null; playFor(a: Action, p: number): boolean;
  state(): { phase: string; actor: number; history: unknown[]; result?: { winner: number; reason: string } } | null;
};
type W = { __severgrow: Hook; __shakes: number };

const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
let n = 0;
const check = (ok: unknown, what: string): void => { n++; assert.ok(ok, what); console.log(`  ok  ${what}`); };

const look = (p: Page) => p.evaluate(() => {
  const w = window as unknown as W, h = w.__severgrow, s = h.state(), l = h.lesson();
  return {
    phase: s?.phase ?? '', actor: s?.actor ?? -1, events: s?.history.length ?? 0, busy: h.busy(), result: s?.result ?? null, level: l?.level ?? 0, beat: l?.beat ?? null,
    light: document.documentElement.dataset.first ?? '', sel: JSON.stringify(h.sel()), shakes: w.__shakes, led: document.getElementById('smart-led-text')?.textContent?.trim() ?? '',
  };
});
/** My turn, nothing moving, something lit. */
const mine = async (p: Page) => {
  for (const end = Date.now() + 40_000; Date.now() < end;) {
    const s = await look(p);
    if (s.result || (!s.busy && s.actor === 0 && s.light === 'mine' && s.beat)) return s;
    await p.waitForTimeout(100);
  }
  throw new Error(`my turn never came: ${JSON.stringify(await look(p))}`);
};
/** A phone on which the games before `level` are won, and the game. */
const open = async (level: number, width = 390, height = 844, hints = true): Promise<{ p: Page; errors: string[] }> => {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(({ ids, hints }) => {
    const w = window as unknown as Record<string, unknown> & W;
    w.__name = (x: unknown) => x;
    // the shake of the head (first-games/mount.ts `no`): a row of small steps sideways, added to what the thing does
    w.__shakes = 0;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, o) { if (Array.isArray(frames) && frames.length === 6 && typeof o === 'object' && o?.composite === 'add') w.__shakes++; return animate.call(this, frames, o); };
    if (localStorage.getItem('futa05:severgrow.unlocks.v1')) return;
    localStorage.setItem('futa05:severgrow.unlocks.v1', 'new');
    localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ soundOn: false, soundChosenAt: 4102444800000, music: false }));
    if (!hints) localStorage.setItem('futa05:severgrow-guide', 'off');
    if (ids.length) localStorage.setItem('futa05:severgrow.campaign.progress.v3', JSON.stringify({ version: 1, unlocked: ids.length + 1, completed: ids, best: {} }));
  }, { ids: CAMPAIGN_LEVELS.slice(0, level - 1).map((l) => l.id), hints });
  await p.goto(`${f.origin}/`);
  await enter(p);
  return { p, errors };
};
/** Menu to the game, the only way in; a saved one is taken up again. */
const enter = async (p: Page): Promise<void> => {
  await p.waitForFunction(() => (window as unknown as { __severgrow?: Hook }).__severgrow?.ready());
  await p.waitForTimeout(400);
  await p.tap('#menu-play');
  const what = await p.waitForFunction(() => {
    const on = (id: string) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; };
    return on('sheet-campaign-start') ? 'asked' : (window as unknown as W).__severgrow.state() ? 'game' : on('menu-campaign') ? 'menu' : false;
  }, undefined, { timeout: 15_000 }).then((h) => h.jsonValue());
  if (what === 'menu') { await p.waitForTimeout(500); await p.tap('#menu-campaign'); }
  await p.waitForFunction(() => (window as unknown as W).__severgrow.state() || !document.getElementById('sheet-campaign-start')!.hidden, undefined, { timeout: 15_000 });
  if (await p.evaluate(() => !document.getElementById('sheet-campaign-start')!.hidden)) { await p.waitForTimeout(400); await p.tap('#csa-resume'); }
  await p.waitForFunction(() => { const h = (window as unknown as W).__severgrow; return !!h.lesson() && !h.busy() && h.state()?.actor === 0; }, undefined, { timeout: 25_000 });
};
const sel = (lit: Lit) => litTarget(lit, ['-2,2', '2,-2']).selectors[0]!;
const middle = async (p: Page, q: string) => { const b = (await p.locator(q).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + Math.min(26, b.height / 2) }; };
/** The game's own next move, until it is over. */
const finish = async (p: Page, stop = (_: Awaited<ReturnType<typeof look>>) => false) => {
  for (const end = Date.now() + 120_000; Date.now() < end;) {
    const s = await look(p);
    if (s.result || stop(s)) return s.result;
    await p.evaluate(() => {
      const h = (window as unknown as W).__severgrow, legal = h.legal(), of = (t: string) => legal.find((a) => a.t === t);
      if (!h.busy() && h.state()!.actor === 0 && legal.length) h.playFor(h.lessonMove() ?? of('Bloom') ?? of('Sprout') ?? of('EndAct') ?? legal[0]!, 0);
    });
    await p.waitForTimeout(100);
  }
  throw new Error(`never finished: ${JSON.stringify(await look(p))}`);
};

const anywhere = async (): Promise<void> => {
  const { p, errors } = await open(1);
  const first = await mine(p), card = (await p.locator('#hand .card').first().boundingBox())!;
  await p.touchscreen.tap(card.x + 14, card.y + 30);
  await p.waitForTimeout(150);
  const told = await look(p);
  check(told.events === first.events && told.sel === first.sel && told.shakes > first.shakes, 'a card tapped before drawing shakes its head and is not played');
  let seed = 12345, tries = 0;
  const silent: string[] = [], wrong: string[] = [], rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 160; i++) {
    const s = await mine(p);
    if (s.result) break;
    const x = 8 + rnd() * 374, y = 60 + rnd() * 774;
    const kind = await p.evaluate(([x, y, lit]) => {
      const e = document.elementFromPoint(x as number, y as number);
      if (!e || e.closest('#hud, #hud-menu, .sheet, #scrim, #gameover, .panel')) return '';
      // (the hand on its way back up from under the words, 0.4 s: a finger aims at a card that stands still)
      if (e.closest('#hand') && document.getElementById('hand')!.getAnimations().some((m) => m instanceof CSSTransition && m.playState === 'running')) return '';
      const thing = (q: Element | null) => q?.closest('[data-key], [data-card], #deck, #discard');
      if ([[6, 0], [-6, 0], [0, 6], [0, -6]].some(([dx, dy]) => thing(document.elementFromPoint((x as number) + dx!, (y as number) + dy!)) !== thing(e))) return ''; // (on the hairline between two things)
      const what = e.closest('#hand [data-card]') ? 'card' : e.closest('#deck') ? 'deck' : e.closest('#discard') ? 'discard' : e.closest('#board [data-key]') ? 'hex' : '';
      return what && (e.closest(lit as string) ? `lit ${what}` : what);
    }, [x, y, sel(s.beat!.lit)] as const);
    if (!kind) continue;
    tries++;
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(160);
    const t = await look(p), where = `${kind} at ${x.toFixed(0)},${y.toFixed(0)} (${s.beat!.id})`;
    if (s.events === t.events && s.phase === t.phase && s.sel === t.sel && t.shakes === s.shakes) silent.push(`${where}`);
    if (s.events !== t.events && !kind.startsWith('lit') && s.beat!.lit.t !== 'bloom' && s.beat!.lit.t !== 'hex') wrong.push(where);
  }
  check(tries > 30 && silent.length === 0, `${tries} taps anywhere: each did something or was answered${silent.length ? `; silent: ${silent.join(', ')}` : ''}`);
  check(wrong.length === 0, `and only what is lit was ever played ${wrong.join(', ')}`);
  const r = await finish(p);
  check(r!.winner === 0, `and the game is still won from there (${r!.reason})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const refreshed = async (): Promise<void> => {
  const { p, errors } = await open(2, 360, 640);
  await finish(p, (s) => s.events >= 8 && s.phase === 'ACT' && s.actor === 0 && !s.busy);
  const before = await mine(p);
  check(before.events >= 8, `game 2 is under way before the refresh (${before.events} moves and events)`);
  await p.waitForTimeout(600); // (the save is written behind the move)
  await p.reload();
  await enter(p);
  const after = await mine(p);
  assert.deepEqual([after.level, after.events, after.phase, after.beat], [2, before.events, before.phase, before.beat]);
  check(true, `a refresh comes back to the same position with the same thing lit (${after.beat!.id})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const quiet = async (): Promise<void> => {
  const { p, errors } = await open(4, 390, 844, false);
  await p.waitForTimeout(9000); // (longer than the longest pause before a hint)
  const shown = await p.evaluate(() => ['#tutorial-focus', '#first-show', '.first-hand', '.first-words', '#lesson-plate'].filter((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length && getComputedStyle(e).opacity !== '0' && !(e as HTMLElement).hidden)));
  check(shown.length === 0, `hints off: no light, no hand, no words ${shown}`);
  const r = await finish(p);
  check(r!.reason === 'deck_exhaustion' || r!.reason === 'strangle', `hints off: the game still plays to its end (${r!.reason})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const breath = async (): Promise<void> => {
  const { p, errors } = await open(1);
  const s = await mine(p);
  check(s.beat!.lit.t === 'deck' && s.led === LESSON.welcome, 'the display says hello until the first card is drawn (owner, 2026-10-22)');
  const of = (sel: string) => p.evaluate((q) => (document.querySelector(q)?.getAnimations() ?? []).filter((a) => a.id === 'lesson-beat-breath').map((a) => ({
    state: a.playState, props: [...new Set((a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))].filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)),
  })), sel);
  const still = (a: Awaited<ReturnType<typeof of>>) => a.length === 1 && a[0]!.state === 'running' && a[0]!.props.every((k) => ['scale', 'transform', 'opacity'].includes(k));
  check(still(await of('#deck')), 'the lit Draw pile breathes, by transform alone');
  await p.waitForTimeout(10_000);
  check(still(await of('#deck')) && (await look(p)).beat?.lit.t === 'deck', 'after ten seconds without a touch it still does');
  const hidden = await p.evaluate(() => {
    const states = () => document.getElementById('deck')!.getAnimations().filter((a) => a.id === 'lesson-beat-breath').map((a) => a.playState).join();
    const tell = () => document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); tell();
    const away = states();
    delete (document as { hidden?: boolean }).hidden; tell();
    return [away, states()];
  });
  assert.deepEqual(hidden, ['paused', 'running']);
  check(true, 'a hidden page holds it where it is, and coming back lets it go on');
  const d = await middle(p, '#deck');
  await p.touchscreen.tap(d.x, d.y);
  await p.waitForFunction(() => (window as unknown as W).__severgrow.lesson()?.beat?.lit.t === 'card', undefined, { timeout: 15_000 });
  const next = await mine(p);
  await p.waitForTimeout(500);
  check(still(await of(sel(next.beat!.lit))), 'then the lit card breathes the same way');
  // (in these games the light and the hand say what to do: the display keeps the score)
  await p.waitForFunction(() => /^\d+:\d+$/.test(document.getElementById('smart-led-text')?.textContent?.trim() ?? ''), undefined, { timeout: 8_000 });
  check(true, 'and with the first card the hello makes way for the score');
  assert.deepEqual(errors, []);
  await p.close();
};

try {
  await Promise.all([anywhere(), breath()]);
  await Promise.all([refreshed(), quiet()]);
  console.log(`course-robust: PASS (${n} checks)`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
