// THE THREE LESSON GAMES, PLAYED BADLY (short-course.ts plays them well). What must hold whatever a new player
// does, on a small phone too. Carried over from the ten lessons' suite when three games replaced them
// (owner, 2026-12-27: "the tutorial feels long"; live since 2026-12-29):
//   - a card tapped before drawing is answered, and nothing is played;
//   - taps all over the screen: each one on a game thing does something or is answered, and the light still
//     finishes the game from wherever they left it;
//   - every sentence fits its box on the smallest phone, which has no frame, no keys and lets taps through;
//   - a refresh in the middle comes back to the same position, and nothing read is read again;
//   - hints off: no light, no box, and the game still plays;
//   - the display says the action in three words at most; the lit thing breathes until the player acts, by
//     transform alone, and holds still while the page is hidden.
//   FUTA_DIST=… node --import tsx web/e2e/course-robust.ts
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright-core';
import { CAMPAIGN_LEVELS } from '../../src/campaign/index.js';
import { LESSON } from '../../src/strings.js';
import { teachingLessons } from '../src/lessons/lessons.js';
import { litTarget } from '../src/lessons/lesson-view.js';
import type { Lit } from '../src/lessons/lessons.js';
import { productFixture } from './helpers/product-fixture.js';

type Beat = { id: string; line?: string; explain?: boolean; lit: Lit };
type Lesson = { level: number; beat: Beat | null; seen: string[]; answer?: string; floorAcks?: number; stage?: unknown; handSettled?: boolean; explainAt: number };
type Action = { t: string };
type Hook = {
  ready(): boolean; busy(): boolean; sel(): unknown; legal(): Action[]; lesson(): Lesson | null; lessonMove(): Action | null; playFor(a: Action, p: number): boolean;
  state(): { phase: string; actor: number; history: unknown[]; result?: { winner: number; reason: string } } | null;
};
type W = { __severgrow: Hook };

const f = await productFixture({ offlineApiPort: Number(process.env.OFFLINE_API_PORT ?? 65530) });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
let n = 0;
const check = (ok: unknown, what: string): void => { n++; assert.ok(ok, what); console.log(`  ok  ${what}`); };

const look = (p: Page) => p.evaluate(() => {
  const h = (window as unknown as W).__severgrow, s = h.state(), l = h.lesson(), plate = document.getElementById('lesson-plate');
  return {
    phase: s?.phase ?? '', actor: s?.actor ?? -1, events: s?.history.length ?? 0, busy: h.busy(), result: s?.result ?? null,
    level: l?.level ?? 0, beat: l?.beat ?? null, seen: l?.seen ?? [], answer: l?.answer ?? '', acks: l?.floorAcks ?? 0,
    live: !!l && !l.stage && !!l.handSettled, age: l ? performance.now() - l.explainAt : 0,
    sel: JSON.stringify(h.sel()), box: !!plate && !plate.hidden, led: document.getElementById('smart-led-text')?.textContent?.trim() ?? '',
  };
});
/** A phone on which the games before `level` are won. */
const open = async (level: number, width = 390, height = 844, hints = true): Promise<{ p: Page; errors: string[] }> => {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(({ ids, hints }) => {
    (window as unknown as Record<string, unknown>).__name = (x: unknown) => x;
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
  await p.waitForFunction(() => { const l = (window as unknown as W).__severgrow.lesson(); return !!l && !l.stage && l.handSettled; }, undefined, { timeout: 25_000 });
};
const at = async (p: Page, lit: Lit) => {
  const sel = litTarget(lit, ['-2,2', '2,-2']).selectors[0]!;
  const b = (await p.locator(sel).first().boundingBox())!;
  return { sel, x: b.x + b.width / 2, y: b.y + (lit.t === 'card' || lit.t === 'cards' ? Math.min(26, b.height / 2) : b.height / 2) };
};
/** Read on until the lesson asks for a move (a sentence that lights nothing to play waits its three seconds). */
const readOn = async (p: Page, until: string): Promise<void> => {
  for (const end = Date.now() + 60_000; Date.now() < end;) {
    const s = await look(p);
    if (s.beat?.id === until) return;
    if (s.beat?.explain && s.age > 3100) await p.touchscreen.tap(195, 260);
    await p.waitForTimeout(120);
  }
  throw new Error(`"${until}" never came: ${JSON.stringify((await look(p)).beat)}`);
};
/** The lesson's own next move, until the game is over. */
const finish = async (p: Page): Promise<{ winner: number; reason: string }> => {
  for (const end = Date.now() + 120_000; Date.now() < end;) {
    const r = await p.evaluate(() => {
      const h = (window as unknown as W).__severgrow, s = h.state()!;
      if (s.phase === 'GAME_OVER') return s.result!;
      if (h.busy() || s.actor !== 0) return null;
      const legal = h.legal(), of = (t: string) => legal.find((a) => a.t === t);
      h.playFor(h.lessonMove() ?? of('Bloom') ?? of('Sprout') ?? of('EndAct') ?? legal[0]!, 0);
      return null;
    });
    if (r) return r;
    await p.waitForTimeout(100);
  }
  throw new Error(`never finished: ${JSON.stringify(await look(p))}`);
};

const anywhere = async (): Promise<void> => {
  const { p, errors } = await open(1);
  await readOn(p, 'draw').catch(async () => { /* the first Draw is a sentence of its own: also fine */ });
  const first = await look(p);
  const card = (await p.locator('#hand .card').first().boundingBox())!;
  await p.touchscreen.tap(card.x + 14, card.y + 30);
  await p.waitForTimeout(150);
  const told = await look(p);
  check(told.events === first.events && (told.answer === 'DRAW FIRST' || told.acks > first.acks), `a card tapped before drawing is answered ("${told.answer}") and not played`);
  let seed = 12345, tries = 0;
  const silent: string[] = [], rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 160; i++) {
    const s = await look(p);
    if (s.phase === 'GAME_OVER') break;
    if (s.actor !== 0 || s.busy || !s.live) { await p.waitForTimeout(150); continue; }
    const x = 8 + rnd() * 374, y = 60 + rnd() * 774;
    const kind = await p.evaluate(([x, y]) => {
      const e = document.elementFromPoint(x!, y!);
      if (!e || e.closest('#hud, #hud-menu, .sheet, #scrim, #gameover, .panel')) return '';
      return e.closest('#hand [data-card]') ? 'card' : e.closest('#deck') ? 'deck' : e.closest('#discard') ? 'discard' : e.closest('#board [data-key]') ? 'hex' : '';
    }, [x, y]);
    if (!kind) continue;
    tries++;
    await p.touchscreen.tap(x, y);
    await p.waitForTimeout(160);
    const t = await look(p);
    if (s.events === t.events && s.phase === t.phase && s.sel === t.sel && s.seen.length === t.seen.length && !t.answer && t.acks === s.acks) silent.push(`${kind} at ${x.toFixed(0)},${y.toFixed(0)} (${t.beat?.id})`);
  }
  check(tries > 30 && silent.length === 0, `${tries} taps anywhere: each did something or was answered${silent.length ? `; silent: ${silent.join(', ')}` : ''}`);
  const r = await finish(p);
  check(r.winner === 0, `and the game is still won from there (${r.reason})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const small = async (): Promise<void> => {
  const { p, errors } = await open(1, 320, 568);
  await p.waitForSelector('#lesson-plate .lesson-copy');
  await p.evaluate(() => document.fonts.ready.then(() => undefined)); // (a fallback font wraps lines players never see wrap)
  const said = [...new Set([...teachingLessons(true).flatMap((l) => JSON.stringify(l).match(/"line":"((?:[^"\\]|\\.)*)"/g)?.map((m) => JSON.parse(`{${m}}`).line as string) ?? []),
    ...Object.entries(LESSON).filter(([k, v]) => typeof v === 'string' && k.endsWith('Line')).map(([, v]) => v as string)])];
  const tall = await p.evaluate((lines) => lines.map((line) => {
    // The copy itself, without the clamp that keeps the box from growing.
    const e = document.querySelector<HTMLElement>('#lesson-plate .lesson-copy')!, was = e.textContent;
    Object.assign(e.style, { display: 'block', overflow: 'visible' }); e.style.setProperty('-webkit-line-clamp', 'unset');
    e.textContent = line;
    const rows = Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight));
    e.removeAttribute('style'); e.textContent = was;
    return { line, rows };
  }).filter((x) => x.rows > 4), said);
  check(said.length >= 12 && tall.length === 0, `all ${said.length} sentences fit in four lines at 320 px ${tall.map((x) => x.line).join(' | ')}`);
  const box = await p.evaluate(() => {
    const e = document.getElementById('lesson-plate')!, r = e.getBoundingClientRect(), c = getComputedStyle(e), d = document.documentElement;
    return { inside: r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1, frame: parseFloat(c.borderTopWidth), shadow: c.boxShadow, taps: c.pointerEvents, keys: e.querySelectorAll('button').length, scrolls: d.scrollHeight > innerHeight + 1 || d.scrollWidth > innerWidth + 1 };
  });
  check(box.inside && !box.scrolls, 'the box stays on the screen and the page never scrolls');
  check(box.frame === 0 && box.shadow === 'none' && box.taps === 'none' && box.keys === 0, `the box is words only: no frame, no shadow, no key, taps go through (${JSON.stringify(box)})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const refreshed = async (): Promise<void> => {
  const { p, errors } = await open(2, 360, 640);
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    const s = await look(p);
    if (s.seen.length >= 2 && s.phase === 'ACT' && s.actor === 0 && !s.busy) break;
    if (s.beat?.explain && s.age > 3100 && !['deck', 'hex', 'card', 'bloom', 'end'].includes(s.beat.lit.t)) await p.touchscreen.tap(180, 200);
    // (A sentence is READ before the move it lights is made: played sooner, it is skipped and never counts as read.)
    else if (!s.busy && s.actor === 0 && s.age > (s.beat?.explain ? 3300 : 600)) await p.evaluate(() => { const h = (window as unknown as W).__severgrow, a = h.lessonMove() ?? h.legal()[0]!; h.playFor(a, 0); });
    await p.waitForTimeout(120);
  }
  await p.waitForTimeout(1500); // (a hand that cannot grow steps on to the Throw by itself)
  const before = await look(p);
  check(before.events > 0 && before.seen.length >= 2, `game 2 is under way before the refresh (${JSON.stringify(before)})`);
  await p.reload();
  await enter(p);
  const after = await look(p);
  check(after.level === 2 && after.events === before.events && after.phase === before.phase, `a refresh in game 2 comes back to the same position (${after.phase}, ${after.events} events)`);
  check(before.seen.length > 0 && before.seen.every((id) => after.seen.includes(id)), `and the ${before.seen.length} sentences already read stay read`);
  assert.deepEqual(errors, []);
  await p.close();
};

const quiet = async (): Promise<void> => {
  const { p, errors } = await open(2, 390, 844, false);
  await p.waitForTimeout(600);
  const s = await look(p);
  check(!s.box && await p.evaluate(() => { const l = document.getElementById('tutorial-focus'); return !l || l.hidden || getComputedStyle(l).opacity === '0' || !l.getClientRects().length; }), 'hints off: no box and no light');
  const r = await finish(p);
  check(r.reason === 'deck_exhaustion' || r.reason === 'strangle', `hints off: the game still plays to its end (${r.reason})`);
  assert.deepEqual(errors, []);
  await p.close();
};

const breath = async (): Promise<void> => {
  const { p, errors } = await open(1);
  for (const end = Date.now() + 60_000; Date.now() < end;) {
    const s = await look(p);
    if (s.beat?.lit.t === 'deck') break;
    if (s.beat?.explain && s.age > 3100) await p.touchscreen.tap(195, 260);
    await p.waitForTimeout(120);
  }
  check((await look(p)).led === LESSON.welcome, 'the display says hello until the first card is drawn (owner, 2026-10-22)');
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
  const d = await at(p, { t: 'deck' } as Lit);
  await p.touchscreen.tap(d.x, d.y);
  await p.waitForFunction(() => { const b = (window as unknown as W).__severgrow.lesson()?.beat; return b?.lit.t === 'card'; }, undefined, { timeout: 15_000 });
  await p.waitForTimeout(500);
  const card = await at(p, (await look(p)).beat!.lit);
  check(still(await of(card.sel)), 'then the lit card breathes the same way');
  // (While the box explains, the display rests on the score, then says the step.)
  const words = await p.waitForFunction((hello) => { const t = document.getElementById('smart-led-text')?.textContent?.trim() ?? ''; return t && t !== hello && !/^\d+:\d+$/.test(t) ? t : false; }, LESSON.welcome, { timeout: 8_000 }).then((h) => h.jsonValue() as Promise<string>);
  check(words.split(/\s+/).length <= 3, `and the display says the action, in three words at most ("${words}")`);
  assert.deepEqual(errors, []);
  await p.close();
};

try {
  await Promise.all([anywhere(), breath()]);
  await Promise.all([small(), refreshed(), quiet()]);
  console.log(`course-robust: PASS (${n} checks)`);
} finally {
  await browser.close();
  await f.close();
}
process.exit(0);
