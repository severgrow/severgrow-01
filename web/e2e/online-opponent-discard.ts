// Real public opponent turns through the same pipeline used by Blitz and ordinary online games.
//
// HOW THE FLIGHT IS MEASURED (changed 2026-12-14). "The card travels from the opponent's hand" was
// read only from where the card stood on the frames the PAGE got to run. The flight itself is run by
// the browser's graphics layer, so it plays on screen even while the page is busy; a busy page just
// gets no frames to look from. On CI that failed about one run in dozens (2026-12-06, "blitz 390
// from discard": four looks at the seat, one 8px on, then the landed card). Reproduced here by
// keeping the page busy for 450 ms right after the flight began: the same five looks, while the
// screen's own frames (a screencast) showed the card crossing the board the whole time.
// So the travel is now read from the flight itself as well: where it is set to start and end, and
// that it ran to its own end before the card was taken away (nothing cut it short). Both of those
// are asserted on EVERY run, which the looks never could; the looks still have to show the card
// (three or more, opaque, full size), and when they did catch the travel it must be over 40px.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Action } from '../../src/engine/index.js';
import { startLocalDuel, openSeat, openDuel } from './helpers/local-duel.js';
import { createLiveApi } from '../src/online/live/api.js';
import { applyAs, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import { positionSave } from './position.js';
import { playedBefore } from './helpers/played-before.js';

const out = process.env.SHOTS ?? '/tmp/opponent-discard';

/**
 * Installed in the page: what a card's flight says about itself. `planned` is how far it is set to
 * travel (first to last keyframe, in px); `ranToEnd` turns true when the flight reaches its own end,
 * and `cut` when the card is taken out of the page before that.
 */
const FLIGHT_FACTS = `window.__flightFacts = (node, layer) => {
  const facts = { planned: 0, duration: 0, ranToEnd: false, cut: false };
  const flight = node.getAnimations().find((a) => a.effect && a.effect.getKeyframes().some((k) => k.transform && k.transform !== 'none'));
  if (!flight) return facts;
  const frames = flight.effect.getKeyframes();
  const at = (k) => { const m = new DOMMatrix(String(k.transform)); return { x: m.e, y: m.f }; };
  const a = at(frames[0]); const b = at(frames[frames.length - 1]);
  facts.planned = Math.hypot(b.x - a.x, b.y - a.y);
  facts.duration = Number(flight.effect.getTiming().duration);
  flight.finished.then(() => { facts.ranToEnd = true; }, () => undefined);
  new MutationObserver((records, watch) => {
    if (!records.some((r) => [...r.removedNodes].includes(node))) return;
    if (!facts.ranToEnd) facts.cut = true;
    watch.disconnect();
  }).observe(layer, { childList: true });
  return facts;
};`;
type FlightFacts = { planned: number; duration: number; ranToEnd: boolean; cut: boolean };
/** The flight as it describes itself: set to travel, and never cut short. */
const assertFlight = (flights: FlightFacts[], looks: { x: number; y: number }[], label: string): void => {
  assert.equal(flights.length, 1, `${label}: one thrown card in flight`);
  const flight = flights[0]!;
  assert(flight.planned > 40, `${label}: the flight is set to travel from the opponent hand (${flight.planned.toFixed(0)}px)`);
  assert(flight.ranToEnd && !flight.cut, `${label}: the flight ran to its own end; nothing took the card away early (${JSON.stringify(flight)})`);
  const seen = Math.hypot(looks.at(-1)!.x - looks[0]!.x, looks.at(-1)!.y - looks[0]!.y);
  // The page's own looks caught the travel, or the page was too busy to look while it played.
  const looksCaughtIt = looks.some((l) => Math.hypot(l.x - looks[0]!.x, l.y - looks[0]!.y) > 40);
  if (looksCaughtIt) assert(seen > 40, `${label}: card travels from opponent hand (${seen.toFixed(0)}px between the first and last look)`);
  else console.log(`${label}: the page got ${looks.length} looks and none during the travel (it was busy); the flight's own record stands`);
};
mkdirSync(out, { recursive: true });
const duel = await startLocalDuel({ port: 4319 });
try {
  for (const variant of [
    { width: 390, height: 844, mode: 'async' }, { width: 1440, height: 900, mode: 'async' },
    { width: 390, height: 844, mode: 'blitz' }, { width: 1440, height: 900, mode: 'blitz' },
    { width: 390, height: 844, mode: 'reduced' },
    { width: 390, height: 844, mode: 'async', drawFrom: 'discard' },
    { width: 1440, height: 900, mode: 'async', drawFrom: 'discard' },
    { width: 390, height: 844, mode: 'blitz', drawFrom: 'discard' },
    { width: 1440, height: 900, mode: 'blitz', drawFrom: 'discard' },
    // The same turn with the page kept busy for 450 ms from the moment the flight begins (what a
    // loaded phone or CI machine does now and then). The card must still fly to its own end.
    { width: 390, height: 844, mode: 'blitz', drawFrom: 'discard', busyMs: 450 },
  ]) {
    const { mode, drawFrom = 'deck', busyMs = 0, ...viewport } = variant as { mode: string; drawFrom?: string; busyMs?: number; width: number; height: number };
    if (process.env.DISCARD_MODE && process.env.DISCARD_MODE !== mode) continue;
    const match = await duel.newMatch();
    const actor = match.starterSeat;
    const watcher = actor === 0 ? 1 : 0;
    const seat = await openSeat(duel, match, watcher, { viewport, isMobile: viewport.width < 500, reduceMotion: mode === 'reduced' });
    await seat.page.evaluate('window.__name = f => f;');
    await openDuel(seat, match.matchId);
    await seat.page.waitForFunction(() => !(window as any).__severgrow.busy());
    if (mode === 'blitz') {
      const from = createLiveApi({ baseUrl: duel.apiBase, token: () => match.guests[actor].token });
      const to = createLiveApi({ baseUrl: duel.apiBase, token: () => match.guests[watcher].token });
      await from.presence('in_match', match.matchId); await to.presence('in_match', match.matchId);
      const invite = await from.challenge(match.matchId); await to.accept(invite.challenge.id);
      await seat.page.waitForFunction(() => document.documentElement.dataset.blitzDuel === '1');
    }
    await seat.page.evaluate(FLIGHT_FACTS);
    await seat.page.evaluate((ms) => { (window as any).__busyMs = ms; }, busyMs);
    await seat.page.evaluate(() => {
      const trace: unknown[] = [];
      (window as any).__discardFlight = trace;
      (window as any).__opponentDraw = [];
      (window as any).__throwFlights = [];
      const layer = document.getElementById('enemy-flight')!;
      new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || !node.matches('.flyer.opp')) continue;
          if (node.matches('.back')) {
            const box = layer.getBoundingClientRect();
            // Where both piles ARE at the instant the card launches (a pile can carry a small lift at
            // that moment on a wide screen), so the check compares the flight with the live pile.
            const at = (sel: string) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? { x: r.x, y: r.y } : null; };
            (window as any).__opponentDraw.push({x: box.x + parseFloat(node.style.left), y: box.y + parseFloat(node.style.top),
              deck: at('#deck .pile-card'), discard: at('#discard .pile-card')});
            continue;
          }
          (window as any).__throwFlights.push((window as any).__flightFacts(node, layer));
          let busied = false;
          const sample = () => {
            const r = node.getBoundingClientRect();
            const clock = Number(node.getAnimations()[0]?.currentTime ?? 0);
            if (!busied && clock > 0 && (window as any).__busyMs > 0) {
              busied = true;
              const until = performance.now() + (window as any).__busyMs;
              while (performance.now() < until) { /* a busy page: no frames for the page to look from */ }
            }
            trace.push({ x: r.x, y: r.y, width: r.width, opacity: Number(getComputedStyle(node).opacity),
              pile: document.getElementById('discard-top')?.dataset.faceKey });
            if (node.isConnected) requestAnimationFrame(sample);
          };
          sample();
        }
      }).observe(layer, { childList: true });
    });
    const before = await seat.page.locator('#discard-top').getAttribute('data-face-key');
    const drawOrigin = (await seat.page.locator(`#${drawFrom === 'deck' ? 'deck' : 'discard'} .pile-card`).first().boundingBox())!;
    let thrown: { id: number; suit: unknown; rank: number } | null = null;
    for (const t of ['Draw', 'EndAct', 'Discard']) {
      const view = (await duel.api.getState(match.guests[actor].token, match.matchId)).player;
      const action = view.legalActions.find(a => a.t === t && (a.t !== 'Draw' || a.from === drawFrom)) as Action;
      assert(action, `legal ${t}`);
      if (action.t === 'Discard') thrown = view.view.hand.find(c => c.id === action.card)!;
      await duel.api.submitAction(match.guests[actor].token, match.matchId, {
        action, expectedRevision: view.revision, requestId: `discard-${viewport.width}-${busyMs}-${t}`,
      });
    }
    // THE TURN ARRIVES AT ONCE (owner, 2026-11-09: "in async the move wasn't shown straight away to
    // the other player ... for good 15 seconds. ... this should never ever break in future"). From the
    // server accepting the throw to the watcher's screen starting to show it: under 3 seconds.
    const acceptedAt = Date.now();
    await seat.page.waitForFunction(() => (window as any).__discardFlight.length > 0, undefined, { timeout: 15000 });
    const arrivedMs = Date.now() - acceptedAt;
    console.log(`${mode} ${viewport.width}: the opponent's turn reached the screen in ${arrivedMs} ms`);
    assert(arrivedMs < 3000, `the opponent's finished turn must reach the watcher within 3 s (took ${arrivedMs} ms)`);
    await seat.page.waitForFunction(() => (window as any).__discardFlight.length > 3, undefined, { timeout: 15000 }).catch(async error => {
      console.log(JSON.stringify(await seat.page.evaluate(() => ({
        online: (window as any).__severgrow.online(), trace: (window as any).__discardFlight,
        steps: (window as any).__severgrow.animLog(), settings: (window as any).__severgrow.settings(),
        seat: document.getElementById('opp-seat')?.getBoundingClientRect().toJSON(),
      }))));
      await seat.page.screenshot({ path: `${out}/failure-${mode}-${viewport.width}.png` });
      throw error;
    });
    await seat.page.screenshot({ path: `${out}/flight-${mode}-${viewport.width}.png` });
    await seat.page.waitForFunction(() => {
      const h = (window as any).__severgrow;
      return h.online()?.myTurn && !h.busy() && !document.querySelector('.flyer.opp');
    }, undefined, { timeout: 15000 });
    const trace = await seat.page.evaluate(() => (window as any).__discardFlight) as { x:number; y:number; width:number; opacity:number; pile:string }[];
    const visible = trace.filter(s => s.opacity > .5 && s.width > 20);
    writeFileSync(`${out}/trace-${mode}-${viewport.width}.json`, JSON.stringify({ before, thrown, trace }, null, 2));
    assert(visible.length >= 3, 'opponent card is visible, not just a pile replacement');
    if (mode !== 'reduced') assertFlight(await seat.page.evaluate(() => (window as any).__throwFlights) as FlightFacts[], visible, `${mode} ${viewport.width}`);
    if(drawFrom === 'deck') assert(visible.some(s => s.pile === before), 'old pile remains under the approaching card');
    const starts = await seat.page.evaluate(() => (window as any).__opponentDraw) as {x:number;y:number;deck:{x:number;y:number}|null;discard:{x:number;y:number}|null}[];
    assert.equal(starts.length, 1, 'one opponent draw');
    // The pile as it stood WHEN the card launched (the flight's own frame), never a reading taken
    // before the turn: at desktop width the pile is 2px lifted at that moment (2026-11-12, this check
    // compared the flight with a pre-move reading and failed on exactly those 2px).
    const pileAtLaunch = starts[0]![drawFrom as 'deck' | 'discard'] ?? { x: drawOrigin.x, y: drawOrigin.y };
    assert(Math.hypot(starts[0]!.x-pileAtLaunch.x, starts[0]!.y-pileAtLaunch.y)<2, `draw starts at the actual ${drawFrom} pile (flight ${JSON.stringify({x:starts[0]!.x,y:starts[0]!.y})}, pile at launch ${JSON.stringify(pileAtLaunch)})`);
    assert.equal(await seat.page.locator('#discard-top').getAttribute('data-face-key'), `${thrown!.id}:${thrown!.suit}:${thrown!.rank}`);
    assert.equal(await seat.page.locator('.flyer.opp').count(), 0, 'flight cleans up');
    const presence = seat.page.locator('[data-duel-presence]');
    const bolt = seat.page.locator('[data-live="pill"]');
    if (await presence.isVisible() && await bolt.isVisible()) {
      const labelBox = (await presence.boundingBox())!;
      const boltBox = (await bolt.boundingBox())!;
      assert(labelBox.x >= boltBox.x + boltBox.width + 4, 'presence remains clear of the Blitz button during gameplay');
    }
    console.log(`PASS ${mode} ${viewport.width} from ${drawFrom}${busyMs ? `, page busy ${busyMs} ms` : ''}: correct draw origin, throw arrival and cleanup`);
    await seat.context.close();
  }
  if (!process.env.DISCARD_MODE || process.env.DISCARD_MODE === 'offline') {
    let state = newGame(42);
    if (state.actor === 0) for (const t of ['Draw', 'EndAct', 'Discard']) {
      const action = legalActions(viewFor(state, 0)).find(a => a.t === t && (a.t !== 'Draw' || a.from === 'deck'))!;
      state = applyAs(state, 0, action);
    }
    for (const t of ['Draw', 'EndAct']) state = applyAs(state, 1,
      legalActions(viewFor(state, 1)).find(a => a.t === t && (a.t !== 'Draw' || a.from === 'deck'))!);
    assert.equal(state.actor, 1); assert.equal(state.phase, 'DISCARD');
    const context = await duel.browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(save => {
      (window as any).__name = (f: unknown) => f;
      localStorage.setItem('futa05:severgrow.save.v7', save);
      localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, speed: 'normal', reduceMotion: false }));
      const trace: unknown[] = []; (window as any).__offlineDiscard = trace; (window as any).__throwFlights = [];
      new MutationObserver(records => {
        for (const r of records) for (const n of r.addedNodes) if (n instanceof HTMLElement && n.matches('.flyer.opp:not(.back)')) {
          (window as any).__throwFlights.push((window as any).__flightFacts(n, n.parentElement));
          const sample = () => {
            const b = n.getBoundingClientRect(); trace.push({ x:b.x, y:b.y, opacity:Number(getComputedStyle(n).opacity) });
            if (n.isConnected) requestAnimationFrame(sample);
          }; sample();
        }
      }).observe(document, { childList:true, subtree:true });
    }, positionSave({ state, level: 7 }));
    await context.addInitScript(FLIGHT_FACTS);
    await playedBefore(context); // (the menus of a player who has played)
    const page = await context.newPage(); await page.goto(duel.origin);
    await page.waitForFunction(() => (window as any).__severgrow?.ready());
    // Load a test position through the existing classic-resume handler. Product menus hide
    // this legacy entry; this checks the offline animation, not menu navigation.
    await page.evaluate(() => document.getElementById('menu-continue')!.click());
    await page.waitForFunction(() => {
      const h = (window as any).__severgrow;
      return (window as any).__offlineDiscard.length > 3 && h.state()?.actor === 0 && !h.busy();
    }, undefined, { timeout: 30000 });
    const trace = await page.evaluate(() => (window as any).__offlineDiscard) as { x:number; y:number; opacity:number }[];
    const visible = trace.filter(p => p.opacity > .5);
    assert(visible.length >= 3);
    assertFlight(await page.evaluate(() => (window as any).__throwFlights) as FlightFacts[], visible, 'offline bot');
    assert.equal(await page.locator('.flyer.opp').count(), 0);
    writeFileSync(`${out}/trace-offline.json`, JSON.stringify(trace));
    console.log('PASS offline bot: visible moving card and cleanup through the shared animation');
    await context.close();
  }
} finally { await duel.close(); }
