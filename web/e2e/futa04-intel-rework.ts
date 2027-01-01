// THE MATCH WINDOW (the bulb held; docs/game/BULB.md): Now is this match, Rules is the reference. Rendered at five sizes: what each
// tab says, no sideways overflow, the keyboard, a still picture with Reduce motion, the finished match. Tips were a tab here until
// 2026-12-31 (owner: "intel lowkey feels useless"); they are the bulb's answers on the board now (`bulb`, web/tests/bulb.test.ts).
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { holdBulb } from './helpers/bulb.js';
import { assertDistChannel } from './helpers/dist-channel.js';
import { resumeSavedGame } from './helpers/menu-nav.js';
import { allNeighbors, coordKey, homeCoord, newGame, viewFor } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { matchObservation } from '../src/logic/match-intel.js';
import { positionSave } from './position.js';
import {checkVisual} from './helpers/visual-baseline.js';

const served = await servePreview(4193, { logLevel: 'silent' });
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-sandbox'] });
const dir = process.env.SHOTS ?? '/tmp/v081-intel';
mkdirSync(dir, { recursive: true });
let checks = 0;
const check = (value: unknown, label: string) => { assert(value, label); checks++; };

/** A deliberately loud position: both homes two sides from falling, and a four-card Draw pile. */
const intentPosition = (seed: number): State => {
  const state = newGame(seed);
  const view = viewFor(state, 0);
  const board = { ...state.board };
  const mine = allNeighbors(homeCoord(0, view.config)).map(coordKey).filter((k) => k in board && view.terrain[k] !== 'rock');
  const theirs = allNeighbors(homeCoord(1, view.config)).map(coordKey).filter((k) => k in board && view.terrain[k] !== 'rock');
  for (const k of mine.slice(0, mine.length - 2)) board[k] = { owner: 1, strength: 5 };
  for (const k of theirs.slice(0, theirs.length - 2)) board[k] = { owner: 0, strength: 4 };
  return { ...state, board, deck: state.deck.slice(0, 4) };
};

const openIntel = async (page: Page) => {
  await holdBulb(page);
  await page.locator('#futasaku-glass .intel-tab').first().waitFor({ state: 'visible' });
};
const tab = async (page: Page, id: 'now' | 'rules') => {
  await page.locator(`#futasaku-glass .intel-tab[data-intel-tab="${id}"]`).click();
  await page.waitForFunction((want) => document.querySelector(`#futasaku-glass .intel-tab[data-intel-tab="${want}"]`)?.getAttribute('aria-selected') === 'true', id);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
};

try {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1280, 800]] as const) {
    const mobile = width < 600;
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
    const errors: string[] = []; page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript((save) => {
      localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: true, speed: 'fast' }));
      localStorage.setItem('main2:severgrow.save.v7', save);
    }, positionSave({ state: intentPosition(11) }));
    await page.goto(served.url);
    await resumeSavedGame(page);
    await assertDistChannel(page);
    await page.waitForFunction(() => !(window as any).__severgrow.busy());
    const state = await page.evaluate(() => (window as any).__severgrow.state() as State);
    const view = viewFor(state, 0);
    const mine = Object.values(view.board).filter((t) => t?.owner === 0).length;
    const theirs = Object.values(view.board).filter((t) => t?.owner === 1).length;

    await openIntel(page);
    check((await page.locator('#futasaku-glass .intel-tab').allInnerTexts()).map((t) => t.trim().toLowerCase()).join() === 'now,rules', `${width}: two tabs, Now and Rules`);
    await tab(page, 'rules');
    const rules = await page.evaluate(() => {
      const glass = document.querySelector('#futasaku-glass') as HTMLElement;
      const box = glass.getBoundingClientRect();
      const body = glass.querySelector('.intel-body') as HTMLElement;
      return {
        box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
        bodyOverflow: body.scrollWidth > body.clientWidth + 1,
        pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
        outside: [...glass.querySelectorAll<HTMLElement>('*')].filter((n) => {
          const r = n.getBoundingClientRect();
          return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1);
        }).length,
        animation: getComputedStyle(body).animationName,
        running: glass.getAnimations({ subtree: true }).length,
      };
    });
    check(!rules.bodyOverflow && !rules.pageOverflow && rules.outside === 0, `${width}: nothing scrolls or bleeds sideways (${JSON.stringify(rules)})`);
    check(rules.box.left >= 0 && rules.box.right <= width + 1 && rules.box.top >= 0 && rules.box.bottom <= height + 1, `${width}: the glass fits the viewport`);
    check(rules.animation === 'none' && rules.running === 0, `${width}: reduce motion leaves the panel static`);
    check(await page.locator('#futasaku-glass [data-intel-scope="rules"] b').textContent() === 'HOW THE GAME WORKS', `${width}: the reference is clearly marked as rules`);
    check(await page.locator('#futasaku-glass .intel-rule[aria-expanded="true"]').count() === 1, `${width}: Rules opens at exactly one lesson card`);
    check(await page.locator('#futasaku-glass .intel-rule').count() === 10, `${width}: the reference keeps all ten lessons`);
    check(await page.locator('#futasaku-glass .intel-tip').count() === 0, `${width}: no tips in the window`);
    await checkVisual(page,`rules-${width}x${height}`,await page.screenshot({ path: `${dir}/rules-${width}x${height}.png` }));

    await tab(page, 'now');
    const now = await page.evaluate(() => ({
      scope: document.querySelector('#futasaku-glass [data-intel-scope="now"] b')?.textContent,
      observation: document.querySelector('#futasaku-glass .intel-observation')?.textContent,
      stats: document.querySelectorAll('#futasaku-glass .intel-stat').length,
      lead: document.querySelector('#futasaku-glass .intel-lead')?.textContent,
    }));
    check(now.scope === 'THE MATCH' && now.stats === 5 && !!now.lead, `${width}: Now keeps the match header and readout`);
    check(!!now.observation && !/LESSON|seed/i.test(now.observation ?? ''), `${width}: Now carries one strategic observation`);
    check(now.observation === matchObservation(view), `${width}: the observation follows the engine's read`);
    check(!/turn/i.test(await page.locator('#futasaku-glass .intel-sub').textContent()??''),`${width}: the match clock appears once, without a repeated turn label`);
    const facts=await page.locator('#futasaku-glass .intel-stat:visible').evaluateAll(nodes=>nodes.map(n=>({key:n.getAttribute('data-key'),value:n.querySelector('.intel-stat-v')?.textContent})));
    check(facts.length===3,`${width}: three immediately useful facts, with record details folded`);
    check(facts.find(s=>s.key==='land')?.value===`${mine}–${theirs}`,`${width}: LAND agrees with the engine`);
    // Capture the normal pointer/touch presentation before deliberately exercising keyboard focus.
    await checkVisual(page,`now-${width}x${height}`,await page.screenshot({ path: `${dir}/now-${width}x${height}.png` }));
    if(width===390&&process.env.UPDATE_VISUAL_BASELINE!=='1'){
      const missing=await page.screenshot({style:'#futasaku-glass { visibility:hidden !important; }'});
      await assert.rejects(()=>checkVisual(page,`now-${width}x${height}`,missing),/visual composition changed/);
      check(true,'the visual guard rejects a missing reader instead of accepting a dark empty screen');
    }
    await page.locator('#futasaku-glass .intel-record > summary').click();
    check(await page.locator('#futasaku-glass .intel-stat:visible').count()===5,`${width}: cuts and unseen Bomb count remain available in Match record`);
    check(await page.locator('#futasaku-glass .intel-stat[data-key="bombs"] .intel-stat-k').textContent()==='UNSEEN BOMBS',`${width}: the public count never implies knowledge of their hand`);
    await page.locator('#futasaku-glass .intel-record > summary').click();
    await page.locator('#futasaku-glass [data-intel-tab="now"]').focus();
    await page.keyboard.press('ArrowRight');
    check(await page.locator('#futasaku-glass [data-intel-tab="rules"]').getAttribute('aria-selected')==='true',`${width}: arrow keys select the next tab`);
    await page.keyboard.press('Home');
    await page.keyboard.press('End');
    check(await page.locator('#futasaku-glass [data-intel-tab="rules"]').getAttribute('aria-selected')==='true',`${width}: End selects Rules`);
    await page.keyboard.press('Home');
    check(await page.locator('#futasaku-glass [data-intel-tab="now"]').getAttribute('aria-selected')==='true',`${width}: Home returns to Now`);
    await page.screenshot({path:`${dir}/keyboard-${width}x${height}.png`});

    check(errors.length === 0, `${width}: no browser errors (${errors.join(' | ')})`);
    await page.close();
  }

  // Reading the panel itself is a keyboard action too, not only focusing one of its keys.
  const reading = await browser.newPage({viewport:{width:390,height:844}});
  await reading.addInitScript(save=>{localStorage.setItem('main2:severgrow.save.v7',save);localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,speed:'skip',reduceMotion:true}));},positionSave({state:intentPosition(11)}));
  await reading.goto(served.url);await resumeSavedGame(reading);await openIntel(reading);await tab(reading,'rules');
  await reading.locator('#futasaku-glass .intel-body').focus();
  const readingDraw=await reading.evaluate(()=>(window as any).__severgrow.legal().find((a:Action)=>a.t==='Draw'&&a.from==='deck'));
  check(readingDraw,'reading fixture has a legal live update');
  await reading.evaluate(a=>(window as any).__severgrow.playFor(a,0),readingDraw);
  await reading.waitForFunction(()=>!(window as any).__severgrow.busy());
  check(await reading.evaluate(()=>document.activeElement?.classList.contains('intel-body')),'a live update preserves focus while reading the Rules panel itself');
  await reading.close();

  const almost = newGame(11);
  almost.phase='ACT';almost.actor=0;almost.turnPlayer=0;
  almost.hands[0]=[{id:1002,suit:0,rank:9}];
  for(const key of Object.keys(almost.board)){
    almost.terrain[key]='normal';
    if(!almost.board[key]?.root)almost.board[key]={owner:0,strength:1};
  }
  const lastSide=allNeighbors(homeCoord(1,almost.config)).map(coordKey).find(k=>k in almost.board)!;
  almost.board[lastSide]=null;
  const finished=await browser.newPage({viewport:{width:390,height:844}});
  await finished.addInitScript(save=>{localStorage.setItem('main2:severgrow.save.v7',save);localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,speed:'skip',reduceMotion:true}));},positionSave({state:almost}));
  await finished.goto(served.url);await resumeSavedGame(finished);
  const winningGrow=await finished.evaluate(key=>(window as any).__severgrow.legal().find((a:Action)=>a.t==='Sprout'&&`${a.coord.q},${a.coord.r}`===key),lastSide);
  check(winningGrow,'final-review fixture offers the real winning Grow');
  await finished.evaluate(a=>(window as any).__severgrow.playFor(a,0),winningGrow);
  await finished.waitForFunction(()=>!(window as any).__severgrow.busy());
  // Complete the normal first-win invitation before reviewing the final board.
  await finished.locator('#install-close').click();
  if(!await finished.locator('#go-board').isVisible())await finished.locator('#go-more').click();
  await finished.locator('#go-board').click();await openIntel(finished);await tab(finished,'now');
  check(await finished.locator('.intel-lead').textContent()==='You won','Now names the actual outcome after the match');
  check(await finished.locator('.intel-observation').count()===0,'the final position never carries future-turn advice');
  await finished.screenshot({path:`${dir}/finished-now-390x844.png`});
  await finished.close();

  // Motion ON keeps the interface vocabulary: the body arrives with the shared token, not a new one.
  const motionPage = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await motionPage.addInitScript((save) => {
    localStorage.setItem('main2:severgrow.settings.v1', JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false, coach: false, autoSkip: false, reduceMotion: false, speed: 'fast' }));
    localStorage.setItem('main2:severgrow.save.v7', save);
  }, positionSave({ state: intentPosition(11) }));
  await motionPage.goto(served.url);
  await resumeSavedGame(motionPage);
  await motionPage.waitForFunction(() => !(window as any).__severgrow.busy());
  await openIntel(motionPage);
  await tab(motionPage, 'rules');
  const animation = await motionPage.locator('#futasaku-glass .intel-body').evaluate((el) => {
    const style = getComputedStyle(el);
    return { name: style.animationName, duration: style.animationDuration, easing: style.animationTimingFunction };
  });
  check(animation.name === 'intel-tab-in', 'motion on: the panel uses the intel arrival animation');
  check(animation.duration === '0.15s', `motion on: the arrival uses --ix-open (${animation.duration})`);
  const draw=await motionPage.evaluate(()=>(window as any).__severgrow.legal().find((a:Action)=>a.t==='Draw'&&a.from==='deck'));
  check(draw,'live-refresh fixture has a real legal Draw');
  await motionPage.evaluate(a=>(window as any).__severgrow.playFor(a,0),draw);
  await motionPage.waitForFunction(()=>!(window as any).__severgrow.busy());
  await motionPage.locator('#hand [data-card]').first().evaluate(el=>(el as HTMLButtonElement).click());
  const picked=await motionPage.evaluate(()=>(window as any).__severgrow.sel().card);
  check(picked!==null,'Escape fixture has a picked card');
  // Intel is already open after the live-update check. Do not toggle the help key shut:
  // its old data-mode survives closing, so an Escape sent then would target the game.
  check(await motionPage.locator('#futasaku-glass').isVisible(),'Escape is delivered to the open reader');
  await motionPage.locator('#futasaku-glass .intel-close').focus();await motionPage.keyboard.press('Escape');
  await motionPage.locator('#futasaku-glass').waitFor({state:'hidden'});
  check(await motionPage.evaluate(()=>(window as any).__severgrow.sel().card)===picked,'closing Intel with Escape never cancels the picked card underneath');
  await motionPage.close();

  console.log(`${checks} match window checks passed`);
} finally {
  await browser.close();
  served.server.httpServer.close();
}
