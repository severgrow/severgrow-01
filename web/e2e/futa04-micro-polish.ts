/** Small visual-system smoke check: real moves drive the light; the recipe and
 * stone remain independent of board skin, and reduced motion stays still. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { coordKey, legalActions, viewFor } from '../../src/engine/index.js';

// A FREE port (helpers/preview-port.ts): two concurrent runs can never collide.
const served = await servePreview(4194, { logLevel: 'silent' });
const server = served.server;
const browser = await chromium.launch({ executablePath:process.env.PW_CHROMIUM ?? '/usr/bin/chromium', args:['--no-sandbox'] });
try {
  // Futasaku 0.4 ships the default skin; the V3 skin is a localhost-only art preview
  // (main.ts V3_MODE), so the suite never selects it. The former middle iteration drove the
  // same projector/stone/light checks under ?skin-preview=v3; it is skipped. The default and
  // reduced-motion iterations keep every non-V3 assertion.
  for (const [reduced] of [[false],[true]] as const) {
    const page = await browser.newPage({ viewport:{ width:390,height:844 }, isMobile:true, hasTouch:true });
    const errors:string[] = []; page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(reduceMotion=>localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({ sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,reduceMotion })),reduced);
    await page.goto(`${served.url}?seed=3`);
    await page.waitForSelector('#deck.ready');
    await page.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click());
    await page.waitForFunction(()=>(window as any).__severgrow.state().phase==='ACT' && !(window as any).__severgrow.busy());
    const recipe = await page.locator('#smart-bloom-button .futa04-combination').evaluate(el=>({
      animation:getComputedStyle(el).animationName,
      background:getComputedStyle(el.parentElement!).backgroundColor,
      glow:getComputedStyle(el).filter,
    }));
    assert.equal(recipe.background,'rgba(0, 0, 0, 0)');
    assert(recipe.glow.includes('drop-shadow'));
    assert.equal(recipe.animation.includes('futa04-recipe-projector'),!reduced);
    const before = await page.evaluate(()=>(window as any).__severgrow.state());
    const move = legalActions(viewFor(before,0)).find(a=>a.t==='Bloom');
    assert(move?.t==='Bloom');
    await page.evaluate(action=>(window as any).__severgrow.playFor(action,0),move);
    if (!reduced) await page.waitForFunction(()=>document.querySelector('#futa04-outcome-light')?.getAnimations().some(a=>a.playState==='running'));
    const key = coordKey(move.hexes[0]!);
    const stone = await page.locator(`#board .tile[data-key="${key}"] .seed-stone-shadow`).evaluate(el=>({
      fill:getComputedStyle(el).fill, x:el.getAttribute('cx'), y:el.getAttribute('cy'),
    }));
    assert(stone.fill.includes('seed-stone-shadow'));
    assert(Number(stone.x)>0 && Number(stone.y)>0);
    if (reduced) assert.equal(await page.locator('#futa04-outcome-light').evaluate(el=>el.getAnimations().length),0);
    else assert.equal(await page.locator('#futa04-outcome-light').getAttribute('data-tone'),'good');
    if (!reduced) {
      await page.waitForFunction(()=>document.querySelector('#smart-panel')?.classList.contains('hardware-reflect'));
      assert.equal(await page.locator('#smart-led-bloom').evaluate(el=>getComputedStyle(el).animationName),'futa04-hardware-reflect');
    } else assert.equal(await page.locator('#smart-panel').evaluate(el=>el.classList.contains('hardware-reflect')),false);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('Default-skin projector, stone shadow and outcome light checks passed.');
} finally { await browser.close(); await server.httpServer.close(); }
