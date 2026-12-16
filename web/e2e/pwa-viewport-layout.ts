/** Standalone iPhone viewport and full-desktop composition regression checks. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { desktopInstrument } from '../src/logic/layout.js';

// A FREE port (helpers/preview-port.ts): two concurrent runs can never collide.
const { server, url: BASE } = await servePreview(4199, { logLevel: 'silent' });
const browser = await chromium.launch({ executablePath:process.env.PW_CHROMIUM ?? '/usr/bin/chromium', args:['--no-sandbox'] });
const base = `${BASE}?seed=1`;

try {
  const pwa = await browser.newPage({ viewport:{width:393,height:806}, isMobile:true, hasTouch:true });
  await pwa.addInitScript(() => {
    (window as any).__name=(fn:unknown)=>fn;
    Object.defineProperty(navigator,'standalone',{get:()=>true});
    Object.defineProperty(screen,'height',{get:()=>852});
    localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true}));
  });
  await pwa.goto(base);
  // Chromium has no iPhone safe-area env values. Reproduce their measured CSS
  // effect to test the recovered physical height and home-indicator clearance.
  await pwa.addStyleTag({content:'#safe-probe{padding-top:59px!important;padding-bottom:34px!important}.game>.hud{top:59px!important}.game>.play{padding-bottom:34px!important}'});
  await pwa.evaluate(()=>window.dispatchEvent(new Event('resize')));
  await pwa.waitForSelector('#deck.ready');
  await pwa.waitForTimeout(1100);
  const geometry = async () => pwa.evaluate(() => {
    const box=(selector:string)=>document.querySelector(selector)!.getBoundingClientRect();
    const cards=[...document.querySelectorAll('#hand .card')].map(c=>c.getBoundingClientRect());
    return { game:box('#game').bottom, play:box('.play').bottom, dock:box('#dock').bottom,
      hand:Math.max(...cards.map(c=>c.bottom)), screen:screen.height, appHeight:document.documentElement.style.getPropertyValue('--futasaku-app-height') };
  });
  const first=await geometry();
  assert.equal(first.game,852,'standalone surface fills the physical screen');
  assert.equal(first.play,852,'play background extends to the bottom edge');
  assert.equal(first.dock,818,'dock occupies the area above the home indicator');
  assert(first.hand<=818 && first.hand>790,'hand uses the recovered space while clearing the home indicator');
  assert.equal(first.appHeight,'852px');
  await pwa.setViewportSize({width:393,height:852});
  await pwa.waitForTimeout(250);
  const resized=await geometry();
  assert.equal(resized.game,852,'viewport correction remains stable after resize');
  assert.equal(resized.dock,818,'safe-area position remains stable after resize');
  await pwa.close();

  // CSS's 100lvh may be newer than BOTH innerHeight and screen.height after iOS restores a PWA.
  // The board's calculator must use that same height, not merely paint a taller background.
  const restored=await browser.newPage({viewport:{width:393,height:874},isMobile:true,hasTouch:true});
  await restored.addInitScript(()=>{
    (window as any).__name=(fn:unknown)=>fn;
    Object.defineProperty(navigator,'standalone',{get:()=>true});
    Object.defineProperty(window,'innerHeight',{get:()=>806});
    Object.defineProperty(screen,'height',{get:()=>852});
  });
  await restored.goto(base);await restored.waitForSelector('#deck.ready');
  await restored.waitForFunction(()=>document.documentElement.style.getPropertyValue('--futasaku-app-height')==='874px');
  const restoredFit=await restored.evaluate(()=>({height:document.querySelector('#game')!.getBoundingClientRect().height,
    app:document.documentElement.style.getPropertyValue('--futasaku-app-height')}));
  assert.equal(restoredFit.height,874,'restored PWA paints the CSS large viewport');
  assert.equal(restoredFit.app,'874px','restored board layout agrees with the painted surface');
  mkdirSync('/tmp/account-polish-shots',{recursive:true});
  await restored.screenshot({path:'/tmp/account-polish-shots/installed-game-phone.png'});
  await restored.close();

  const safari=await browser.newPage({viewport:{width:393,height:806},isMobile:true,hasTouch:true});
  await safari.addInitScript(()=>{(window as any).__name=(fn:unknown)=>fn;Object.defineProperty(screen,'height',{get:()=>852});});
  await safari.goto(base);await safari.waitForSelector('#deck.ready');
  const safariHeight=await safari.evaluate(()=>({game:document.querySelector('#game')!.getBoundingClientRect().height, override:document.documentElement.style.getPropertyValue('--futasaku-app-height')}));
  assert.equal(safariHeight.game,806,'Safari tab still uses its own visible viewport');
  assert.equal(safariHeight.override,'','standalone correction is absent in Safari');
  await safari.close();

  const desktop=await browser.newPage({viewport:{width:1920,height:1080}});
  await desktop.addInitScript(()=>{(window as any).__name=(fn:unknown)=>fn;});
  await desktop.goto(base);await desktop.waitForSelector('#deck.ready');
  const wide=await desktop.evaluate(()=>{
    const rect=(s:string)=>document.querySelector(s)!.getBoundingClientRect();
    const dock=rect('#dock');
    const cards=[...document.querySelectorAll('#hand .card')].map(c=>c.getBoundingClientRect());
    const tiles=[...document.querySelectorAll('#board .tile, #board .hex-cell')].map(t=>t.getBoundingClientRect());
    // A tile counts as covered only when its centre is under a card: the dock's outer box reaches
    // left of its contents since the cockpit is centred in the free space, so the box's own left
    // edge says nothing about what a player can see.
    const covered=tiles.filter(t=>cards.some(c=>{
      const cx=t.x+t.width/2, cy=t.y+t.height/2;
      return cx>c.left&&cx<c.right&&cy>c.top&&cy<c.bottom;
    })).length;
    return {boardRight:rect('#board-wrap').right,dockWidth:dock.width,
      deckLeft:rect('#deck').left,cockpitLeft:rect('#smart-context').left,covered,
      control:rect('#smart-context').width,card:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw'))};
  });
  assert(wide.boardRight<1150,'the board keeps the left stage');
  assert(wide.dockWidth>=750,'the cards keep a generous right-hand area');
  assert(wide.deckLeft>wide.boardRight && wide.cockpitLeft>wide.boardRight,'deck and cockpit sit clear of the board');
  assert.equal(wide.covered,0,'no board tile sits under a card');
  // OWNER CHANGED THE RULE (Final-20 item 1, big screens, 2026-12-16): the cockpit grows smoothly with
  // the screen (logic/layout.ts desktopInstrument) instead of one jump from 44 to 72 px at 1500 wide,
  // so a 1920x1080 window draws 81 px keys. The promise kept: larger than the phone's 44, and exactly
  // the instrument's own size.
  const instrument=desktopInstrument({w:1920,h:1080});
  assert(wide.control>44,'cockpit uses larger full-desktop controls');
  assert.equal(wide.control,instrument.control,'cockpit keys are the desktop instrument\'s size');
  assert(wide.card>=110,'cards are visibly larger on full desktop');
  await desktop.close();
  console.log('Standalone viewport, Safari isolation, resize and desktop composition passed.');
} finally {
  await browser.close();
  await new Promise<void>(resolve=>server.httpServer.close(()=>resolve()));
}
