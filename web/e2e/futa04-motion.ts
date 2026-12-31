/** Focused checks for Futasaku 0.4's card flights and network wave. */
import { blastBeat } from '../src/logic/blast-beat.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { allNeighbors, coordKey, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { Action, Card, Player, State } from '../../src/engine/index.js';
import { cutPosition } from './cut-positions.js';
import { positionSave } from './position.js';
import { PINNED } from '../src/logic/motion.js';
import { BOOMERANG } from '../src/ui/throw-boomerang.js';
import { assertDistChannel } from './helpers/dist-channel.js';
import { playedBefore } from './helpers/played-before.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { pressContext } from './helpers/context-key.js';

// A FREE port (helpers/preview-port.ts): two concurrent runs can never collide.
const { server, url: BASE } = await servePreview(4199, { logLevel: 'silent' });
const browser = await chromium.launch({...(process.env.PW_CHROMIUM ? {executablePath:process.env.PW_CHROMIUM} : {}),args:['--no-sandbox']});
const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
try {
  await page.addInitScript(() => localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:false,speed:'normal'})));
  // The runner's TS transform names nested functions; the browser has no such helper. Evaluated
  // page code that defines a callback (the pile-top sampler) needs this shim, as other suites do.
  await page.addInitScript(() => { (window as any).__name = (fn: unknown) => fn; });
  await page.goto(`${BASE}?seed=2`);
  await page.waitForSelector('#deck.ready');
  const draw = await page.evaluate(async () => {
    const before = new Set((window as any).__severgrow.state().hands[0].map((card:{id:number})=>card.id));
    const pile = document.querySelector('#deck .pile-card')!.getBoundingClientRect();
    document.getElementById('deck')!.click();
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    const id = (window as any).__severgrow.state().hands[0].find((card:{id:number})=>!before.has(card.id)).id;
    const card = document.querySelector<HTMLElement>(`#hand [data-card="${id}"]`)!;
    const anim = card.getAnimations().find(a=>(a.effect as KeyframeEffect).getKeyframes().some(k=>'translate' in k));
    return {pile:pile.toJSON(),card:card.getBoundingClientRect().toJSON(),
      frames:(anim?.effect as KeyframeEffect | undefined)?.getKeyframes(),duration:(anim?.effect as KeyframeEffect | undefined)?.getTiming().duration};
  });
  // The pinned beat, not a literal (0.75: the owner tightened it from 396 to 312 ms).
  assert.equal(draw.duration,PINNED.humanDraw,'draw card travels for the intended short beat');
  const first = String(draw.frames?.[0]?.translate ?? '');
  assert(first.includes('px') && first !== '0 0','draw starts at the actual pile, not already in hand');
  await page.waitForFunction(() => (window as any).__severgrow.state().phase === 'ACT' && !(window as any).__severgrow.busy());
  await pressContext(page,'skip');
  await page.waitForFunction(() => (window as any).__severgrow.state().phase === 'DISCARD' && !(window as any).__severgrow.busy());
  const before = await page.evaluate(() => (window as any).__severgrow.state());
  const throwAction = legalActions(viewFor(before,0)).find(action=>action.t==='Discard');
  assert(throwAction,'a legal card can be thrown');
  const thrown = await page.evaluate(async action => {
    (window as any).__severgrow.playFor(action,0);
    await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    const flyer = document.querySelector<HTMLElement>('.flyer.card');
    const anim = flyer?.getAnimations()[0];
    const source = document.querySelector<HTMLElement>(`#hand [data-card="${(action as any).card}"]`);
    return {sourceGoneOrHidden:!source || source.style.visibility==='hidden',
      frames:(anim?.effect as KeyframeEffect | undefined)?.getKeyframes(),duration:(anim?.effect as KeyframeEffect | undefined)?.getTiming().duration};
  },throwAction);
  assert(thrown.sourceGoneOrHidden,'the original card does not double while its copy flies');
  // The throw is the BOOMERANG now (owner, 2026-10-25: every human throw — swipe up, pile drop,
  // pile tap — gets the flourish). Its own flight is still the Futa04 short beat: the card's
  // `PINNED.throwFlight` (320ms), which must finish INSIDE the step's `PINNED.throw` wait (396ms).
  // These assertions used to pin `flyCard`'s 320ms flight and its .48 arc apex. What ships is a
  // different animation now, so they pin the property that matters — the flight fits the wait —
  // plus the boomerang's shape: a turn out, alignment over the board, arrival before the fade.
  // The step's real hold is measured further down, from the pump's own log (a fast-forward below
  // cuts this one short on purpose, so its length here would prove nothing).
  // OWNER CHANGED THE RULE (2026-11-08: the boomerang "doesn't look satisfying and is too quick"): it
  // has its own beat, PINNED.boomerang, with a one-turn curved return and a catch on the pile.
  assert.equal(thrown.duration,PINNED.boomerang,'the throw flies on its own beat (one flick)');
  const throwFrames = thrown.frames ?? [];
  const rotations = throwFrames.map(f=>/rotate\((-?[\d.]+)deg\)/.exec(String(f.transform ?? ''))?.[1]);
  assert(rotations.some(r=>r!==undefined && Math.abs(Number(r))>0),'the throw turns on its way out (the boomerang)');
  // 2026-11-08: one flick, no stop on the board; a light turn that straightens for the catch
  // 2026-11-20: the 20% spin variant lands after a whole turn, so "upright" is any multiple of 360.
  assert.equal(Number(rotations.at(-1)) % 360, 0, 'it lands upright on the pile');
  const caught = throwFrames.find(f=>f.offset===BOOMERANG.landAt);
  assert(caught,'the pile is handed the card at the catch, before the fade');
  assert.equal(Number(caught!.opacity),1,'the card is still visible when it reaches the pile');
  // OWNER CHANGED THE RULE (2026-11-10: "the card that just flew to the discard pile should cover the
  // prev card as it lands"): no fade at all; the card stays fully visible and simply becomes the pile.
  assert(throwFrames.every(f=>f.opacity===undefined || Number(f.opacity)===1),'it stays fully visible to the end (it covers the old card)');
  await page.locator('#deck').evaluate(el=>(el as HTMLElement).click()); // existing tap-to-skip path
  await page.waitForFunction(() => !(window as any).__severgrow.busy(),undefined,{timeout:30000});
  assert.equal(await page.locator('.flyer.card').count(),0,'fast-forward removes an interrupted flight');

  // THE PILE TOP CHANGES ONCE, ON ARRIVAL (owner, 2026-10-20: "after throwing card ... it somewhat
  // flashes the previous card again even new card was just placed"). Sample the physical top card
  // every animation frame through a throw: before the card lands it must still be the OLD card,
  // and once it has changed it must never go back. A single flip, in one direction.
  await page.goto(`${BASE}?seed=2`);
  await page.waitForSelector('#deck.ready');
  await page.locator('#deck').evaluate(el=>(el as HTMLElement).click());
  await page.waitForFunction(() => (window as any).__severgrow.state().phase==='ACT' && !(window as any).__severgrow.busy());
  const previousId = await page.evaluate(() => {
    const top = document.getElementById('discard-top');
    return top?.dataset.faceKey ? Number(top.dataset.faceKey.split(':')[0]) : null;
  });
  await pressContext(page,'skip');
  await page.waitForFunction(() => (window as any).__severgrow.state().phase==='DISCARD' && !(window as any).__severgrow.busy());
  const throwB = await page.evaluate(() => (window as any).__severgrow.state());
  const throwB2 = legalActions(viewFor(throwB,0)).find(action=>action.t==='Discard')!;
  const sampled = await page.evaluate(async ({ action, previousId }) => {
    const log: { t: number; face: string | null; flying: boolean }[] = [];
    const t0 = performance.now();
    let running = true;
    const face = () => document.getElementById('discard-top')?.dataset.faceKey ?? null;
    // `flying` proves the hand-over happens while the card is still aloft (before its fade ends).
    const flying = () => !!document.querySelector('.flyer');
    const sample = () => { if (running) log.push({ t: Math.round(performance.now() - t0), face: face(), flying: flying() }); };
    const tick = () => { if (!running) return; sample(); requestAnimationFrame(tick); };
    // A slow runner can skip every animation frame during the short landing/fade overlap.
    // Observe the actual face hand-over as well; keep the flight timing and assertions unchanged.
    const handover = new MutationObserver(sample);
    handover.observe(document.getElementById('discard')!, {subtree:true,childList:true,attributes:true,attributeFilter:['data-face-key']});
    requestAnimationFrame(tick);
    document.querySelector<HTMLElement>(`#hand [data-card="${action.card}"]`)?.click();
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    (document.getElementById('discard') as HTMLElement).click();
    await new Promise<void>((r) => setTimeout(r, 1600));
    handover.disconnect();
    running = false;
    log.push({ t: Math.round(performance.now() - t0), face: face(), flying: flying() });
    return { log, previousId, cardId: action.card };
  }, { action: throwB2, previousId });

  const faces = sampled.log.map((s) => s.face);
  const thrownFace = `${sampled.cardId}:`;
  const firstThrown = faces.findIndex((f) => !!f && f.startsWith(thrownFace));
  assert(firstThrown >= 0, 'the thrown card reaches the pile top');
  const after = faces.slice(firstThrown);
  assert(after.every((f) => !!f && f.startsWith(thrownFace)),
    `the pile top never flips back to the previous card after the new one landed (${[...new Set(after)].join(' | ')})`);
  assert(faces.slice(0, firstThrown).every((f) => f === null || !f.startsWith(thrownFace)),
    'the new card is not shown before it arrives');
  assert.equal(faces.at(-1), faces[firstThrown], 'the pile top settles on the thrown card and stays there');
  // The hand-over still happens ON ARRIVAL: the frame the new top appears is a frame where the
  // flyer is still in the air (it fades over the identical new top). A later hand-over would let
  // the old top show through; an earlier one would show the new card before it landed.
  assert(sampled.log[firstThrown]!.flying === true,
    `the pile turns over while the card is still aloft (before its fade ends): ${JSON.stringify(sampled.log.slice(Math.max(0,firstThrown-2),firstThrown+3))}`);
  assert(previousId === null || !faces.at(-1)!.startsWith(`${previousId}:`),
    `the settled top is not the previous card (${faces.at(-1)} vs ${previousId})`);
  // And the count agrees with what is shown.
  const shownCount = await page.evaluate(() => document.getElementById('discard-count')?.dataset.value ?? document.getElementById('discard-count')?.textContent ?? '');
  const trueCount = await page.evaluate(() => (window as any).__severgrow.state().discard.length);
  assert.equal(String(shownCount).replace(/^0+(?=\d)/, ''), String(trueCount), `the Throw pile count matches the cards it holds (${shownCount} vs ${trueCount})`);
  // THE STEP'S LENGTH. The regression behind this suite's red job: the boomerang used to total
  // 624ms at interface speed and the discard step awaited the whole flight, so every human throw
  // held the turn 634ms where the ordinary throw held ~406ms (+228ms, the flight 1.6x the step,
  // measured on the built product). The pump publishes each step's real duration — read that, not
  // a clock in the test process.
  const discardSteps = await page.evaluate(() => {
    const marks = (window as any).__severgrow.animLog() as { ev: string; k?: string; ms?: number; who?: number }[];
    return marks.filter((mark) => mark.ev === 'step' && mark.k === 'discard' && mark.who === 0);
  });
  const discardStep = discardSteps.at(-1);
  assert(discardStep && typeof discardStep.ms === 'number', 'the discard step publishes its duration');
  // Measured on the built product: 405-412 ms (the 396 ms wait plus frame overhead); the bug was
  // 634 ms. 100 ms of headroom keeps a loaded runner from faking a red, and +228 ms still fails.
  // Since 2026-11-08 the step waits the boomerang out (a throw ends the turn; own animation never
  // blocks input). It must not wait any longer than that.
  assert(discardStep!.ms! < PINNED.boomerang + 100,
    `the discard step waits the boomerang and nothing more (${discardStep!.ms}ms, beat ${PINNED.boomerang}ms)`);

  await page.goto(`${BASE}?seed=3`);
  await page.waitForSelector('#deck.ready');
  await page.locator('#deck').evaluate(el=>(el as HTMLElement).click());
  await page.waitForFunction(() => (window as any).__severgrow.state().phase==='ACT' && !(window as any).__severgrow.busy());
  const bloomState = await page.evaluate(() => (window as any).__severgrow.state());
  const bloom = legalActions(viewFor(bloomState,0)).find(action=>action.t==='Bloom');
  assert(bloom?.t==='Bloom','the seeded match offers Bloom');
  await page.evaluate(action=>(window as any).__severgrow.playFor(action,0),bloom);
  // OWNER CHANGED THE RULE (2026-12-22/23: no lines round or between tiles): land has thickness, not an outline.
  let outlined = 0;
  while (await page.evaluate(() => (window as any).__severgrow.busy())) outlined = Math.max(outlined, await page.locator('#board .territory-contour').count());
  await page.waitForFunction(() => !(window as any).__severgrow.busy(),undefined,{timeout:30000});
  assert.equal(outlined + await page.locator('#board .territory-contour').count(),0,'a Bloom draws no outline round the land, while it grows or after');

  // ---- Cut motion: Small stays still; Huge shakes once, ripples by ring, one −N ----
  const openSaved = async (width: number, height: number, save: string, cfg: Record<string, unknown>): Promise<Page> => {
    const p = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600 });
    await p.addInitScript(([s, g]) => {
      (window as any).__name = (f: unknown) => f;
      localStorage.setItem('main2:severgrow.save.v7', s as string);
      localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify(g));
    }, [save, cfg] as const);
    await p.goto(BASE);
    await assertDistChannel(p);   // loud if the served dist was built for another channel
    await p.waitForSelector('#menu-continue', { state: 'attached' });
    // The product menu hides Continue (the save is offered when entering the level); its listener
    // is still bound, so a DOM click is the same resume path without a visible button.
    await p.evaluate(() => (document.getElementById('menu-continue') as HTMLElement | null)?.click());
    await p.waitForFunction(() => !(window as any).__severgrow.busy(), undefined, { timeout: 30000 });
    return p;
  };
  const recordMotion = (p: Page) => p.evaluate(() => {
    const proto = Element.prototype as any;
    proto.__m = { shakes: 0, tileDelays: [] as number[], sparks: 0, pieces: 0, darks: 0, flinches: 0 };
    const orig = proto.animate;
    proto.__mOrig = orig;
    proto.animate = function (this: Element, frames: unknown, opts: unknown) {
      const m = proto.__m;
      const json = JSON.stringify(frames);
      const cls = this.classList;
      if ((this as HTMLElement).id === 'board-wrap' && json.includes('translate(')) m.shakes++;
      if (cls?.contains?.('tile') && json.includes('scale')) m.tileDelays.push(typeof opts === 'object' && opts ? Number((opts as KeyframeAnimationOptions).delay ?? 0) : 0);
      // a surviving tile beside a Severe cut: the flinch is the only tile animation that dips to 0.94
      if (cls?.contains?.('tile') && json.includes('0.94')) m.flinches++;
      if (cls?.contains?.('fx-spark')) m.sparks++;
      if (cls?.contains?.('skin-feel')) m.pieces++;
      if (cls?.contains?.('fx-flash') && cls?.contains?.('dark')) m.darks++;
      return orig.call(this, frames, opts);
    };
  });
  const readMotion = (p: Page) => p.evaluate(() => {
    const proto = Element.prototype as any;
    if (proto.__mOrig) proto.animate = proto.__mOrig;
    const m = { ...proto.__m };
    delete proto.__mOrig; delete proto.__m;
    return m;
  });
// OWNER RULE CHANGE (2026-12-01, juice pass 2 item 4): a Severe-or-bigger cut I make COUNTS its tiles
  // on its one number (−1, −2 ... −N) as they fall. These checks used to pin a single "−N" text; they
  // now pin a rising count that ends on −N (the sampler may miss a step, never see one out of order).
  const runningCount = (seen: readonly string[], n: number): boolean => {
    const k = seen.map((t) => Number(t.replace('−', '')));
    return k.length >= 1 && k[k.length - 1] === n && k.every((v, i) => Number.isInteger(v) && v >= 1 && (i === 0 || v > k[i - 1]!));
  };
  type Recorded = { shakes: number; tileDelays: number[]; sparks: number; pieces: number; darks: number; flinches: number };
  const playCutAndWatch = async (n: number, reduceMotion: boolean) => {
    const { state: cs, action: ca, cut } = cutPosition(n, false);
    assert.equal(cut, n, `a ${n}-tile cut fixture exists`);
    const p = await openSaved(390, 844, positionSave({ state: cs }), { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion, speed: 'normal', vibration: false });
    await recordMotion(p);
    const floats = new Set<string>();
    await p.evaluate(a => (window as any).__severgrow.playFor(a, 0), ca);
    await p.waitForFunction(() => !!document.documentElement.dataset.cutTier, undefined, { timeout: 8000 });
    // count only what the cut itself adds (the replacing Sprout before it may spark)
    // Only the cut emits flinches. Clearing that counter after an asynchronous phase wait can
    // erase the very animation being measured on a fast runner; the preceding Grow never adds one.
    await p.evaluate(() => { const m = (Element.prototype as any).__m; if (m) { m.sparks = 0; m.pieces = 0; m.darks = 0; } });
    for (let i = 0; i < 200; i++) {
      for (const t of await p.evaluate(() => [...document.querySelectorAll('#cut-float .float')].map(e => e.textContent))) if (t) floats.add(t);
      if (!await p.evaluate(() => (window as any).__severgrow.busy())) break;
      await p.waitForTimeout(30);
    }
    await p.waitForFunction(() => !(window as any).__severgrow.busy(), undefined, { timeout: 30000 });
    const tier = await p.evaluate(() => document.documentElement.dataset.cutTier ?? null);
    const m = (await readMotion(p)) as Recorded;
    return { p, tier, m, floats, cut };
  };

  const small = await playCutAndWatch(1, false);
  try {
    assert.equal(small.tier, 'small', 'a 1-tile cut is Small');
    assert.equal(small.m.shakes, 0, 'a 1-tile cut does not shake the board');
    assert.deepEqual([...small.floats], ['−1'], 'a Small cut shows one −N, never one per tile');
  } finally { await small.p.close(); }

  const severe = await playCutAndWatch(3, false);
  try {
    assert.equal(severe.tier, 'severe', 'a 3-tile cut is Severe');
    assert.equal(severe.m.shakes, 1, 'a Severe cut shivers the board exactly once');
    assert(severe.m.flinches >= 1, `a Severe cut flinches its surviving neighbours (${severe.m.flinches})`);
    assert.equal(small.m.flinches, 0, 'a Small cut does not flinch its neighbours');
    assert(runningCount([...severe.floats], 3), `a Severe cut shows one number that counts up to −3 (${[...severe.floats]})`);
  } finally { await severe.p.close(); }

  // OWNER CHANGED THE RULE (Beta 0.8, 2026-11-06: "the animation plays but never gets in the way of
  // playing the game"): a tap during MY OWN cut no longer skips it. Input stays live and the cut plays
  // to its end (web/e2e/play-through.ts covers moving on mid-show). Was: "a tap fast-forwards it".
  {
    const { state: cs, action: ca } = cutPosition(3, false);
    const p = await openSaved(390, 844, positionSave({ state: cs }), { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: false, speed: 'normal', vibration: false });
    try {
      await p.evaluate(a => (window as any).__severgrow.playFor(a, 0), ca);
      await p.waitForFunction(() => !!document.documentElement.dataset.cutTier, undefined, { timeout: 8000 });
      assert.equal(await p.evaluate(() => (window as any).__severgrow.busy()), true, 'the cut is playing');
      await p.locator('#deck').click({ force: true, timeout: 3000 });
      const after = await p.evaluate(() => ({ busy: (window as any).__severgrow.busy(), ff: ((window as any).__severgrow.animLog() as { ev: string }[]).filter((m) => m.ev === 'fast-forward').length }));
      assert.equal(after.ff, 0, 'a tap during my own cut does not skip it');
      assert.equal(after.busy, true, 'the cut keeps playing after the tap');
      await p.waitForFunction(() => !(window as any).__severgrow.busy(), undefined, { timeout: 4000 });
    } finally { await p.close(); }
  }

  const huge = await playCutAndWatch(9, false);
  try {
    assert.equal(huge.tier, 'huge', 'a 9-tile cut is Huge');
    assert.equal(huge.m.shakes, 1, 'a Huge cut shakes the board exactly once');
    assert.equal(huge.m.sparks, 0, 'a Huge cut uses the ripple, not sparks');
    assert(new Set(huge.m.tileDelays).size >= 2, `the Huge ripple starts ring by ring (${JSON.stringify(huge.m.tileDelays)})`);
    assert(runningCount([...huge.floats], 9), `a Huge cut shows one number that counts up to −9 (${[...huge.floats]})`);
  } finally { await huge.p.close(); }

  const reduced = await playCutAndWatch(9, true);
  try {
    assert.equal(reduced.m.shakes, 0, 'Reduce motion: no shake');
    assert.equal(reduced.floats.size, 0, 'Reduce motion: no floating payoff');
    assert(new Set(reduced.m.tileDelays).size <= 1, `Reduce motion: no stagger (${JSON.stringify(reduced.m.tileDelays)})`);
  } finally { await reduced.p.close(); }

  // ---- Mega Bomb: its own disappearance, not a cut, and under 700ms ----
  {
    const bombBase = newGame(3107);
    const target = { q: -1, r: 2 };
    const blastBoard = { ...bombBase.board, [coordKey(target)]: { owner: 1 as Player, strength: 9 } };
    for (const nb of allNeighbors(target)) if (blastBoard[coordKey(nb)] === null) blastBoard[coordKey(nb)] = { owner: 1 as Player, strength: 4 };
    const bombState: State = { ...bombBase, phase: 'ACT', actor: 0, turnPlayer: 0, board: blastBoard,
      hands: [[{ id: 1000, suit: null, rank: 0 }, { id: 1001, suit: null, rank: 0 }, ...bombBase.hands[0].slice(0, 5)] as Card[], bombBase.hands[1]] };
    const action = legalActions(viewFor(bombState, 0)).find((a): a is Extract<Action, { t: 'MegaBomb' }> => a.t === 'MegaBomb' && coordKey(a.target) === coordKey(target));
    assert(action, 'a Mega Bomb is legal on the fixture');
    const p = await openSaved(390, 844, positionSave({ state: bombState }), { sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: false, speed: 'normal', vibration: false });
    try {
      await p.evaluate(() => { delete document.documentElement.dataset.cutTier; });
      await recordMotion(p);
      // Timed inside the page, from the move to the board being free again, frame by frame: a clock
      // in the test process also counted its own polling round trips (+100-250 ms on a slow runner).
      const ms = await p.evaluate(async a => {
        const g = (window as any).__severgrow;
        const t0 = performance.now();
        g.playFor(a, 0);
        const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
        let now = await frame();
        while (!g.busy() && now - t0 < 3000) now = await frame(); // the pump may start a frame late
        while (g.busy() && now - t0 < 5000) now = await frame();
        return Math.round(now - t0);
      }, action);
      const tier = await p.evaluate(() => document.documentElement.dataset.cutTier ?? null);
      const m = (await readMotion(p)) as Recorded;
      // What the step PLANNED, not when the DOM happened to settle. The 700 ms wall-clock bound
      // used to sit only 60 ms above the product's own 640 ms floor hold, so a shared runner's
      // frame and pump-wake latency (715 ms on 0e1e720, with the product unchanged) failed it.
      // The step publishes its hold. OWNER CHANGED THE BEAT (2026-12-31: "more waiting time and drop
      // typa thing"): the Bombs rise, hang and drop before the land goes (logic/blast-beat.ts).
      // `ms` stays as an end-to-end sanity bound with room for a loaded runner.
      const plan = await p.evaluate(() => {
        const marks = (window as any).__severgrow.animLog() as { ev: string; ms?: number; ring?: number }[];
        return marks.filter(mark => mark.ev === 'megaBomb:hold').at(-1) ?? null;
      });
      assert.equal(plan?.ms, blastBeat(plan?.ring ?? 1).hold, `the Mega Bomb plans its beat (${JSON.stringify(plan)})`);
      assert.equal(tier, null, 'a Mega Bomb never runs the cut plan');
      assert(ms < 2000, `a Mega Bomb disappears in under 2000ms (${ms}ms)`);
      assert(m.darks >= 1, 'the Mega Bomb has one dark pulse');
      assert(m.sparks === 0, 'the Mega Bomb adds no sparks');
      // Since 2026-12-29 a destroyed tile breaks as its own set's material (docs/look/MOMENTS.md), not as grey ash.
      assert(m.pieces >= 1, 'each destroyed tile leaves pieces of its own material');
    } finally { await p.close(); }
  }

  // A fresh context: the pages above leave a live save in the shared context's localStorage,
  // and #menu-new prompts before it opens the levels when a save exists. An isolated context
  // (empty storage) makes this block deterministic; the assertion's intent is unchanged.
  const menuCtx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await playedBefore(menuCtx);
  const menu = await menuCtx.newPage();
  await menu.goto(BASE);
  await openMenuEntry(menu, 'menu-new');
  await menu.locator('#levels').waitFor({state:'visible'});
  assert.deepEqual(await menu.locator('#level-grid button').allTextContents(),['EASY','MEDIUM','HARD']);
  assert.equal(await menu.locator('#level-grid button svg,#level-grid button .lt-note').count(),0,'difficulty choices are names only');
  await menu.screenshot({path:'/tmp/futasaku-03-difficulty.png'});
  await menuCtx.close();
  console.log('Futasaku 0.4 motion checks passed: Draw/Throw, Bloom, Small/Huge cut, Reduce motion and the Mega Bomb');
} finally {
  await page.close(); await browser.close(); await server.close();
}
