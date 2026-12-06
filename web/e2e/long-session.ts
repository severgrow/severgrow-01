// THE LONG SESSION (performance pass Part 4, owner 2026-12-05): one sitting of GAMES complete offline
// games, each followed by a Planet visit, in ONE document (no reloads). After every round the page is
// collected and measured: the JS heap, DOM nodes, event listeners, documents and canvases must stay
// level. At the end the page is left alone: by 27 s nothing may still be running (idle sleep rests the
// decoration at 20 s and a loop has at most 6 s of its beat to finish),
// the board asks for no frames, and the first touch brings the decoration back.
//
// A by-hand measurement like performance-offline-soak (about an hour at GAMES=20); not in CI.
//   FUTA_DIST=<futa05 build> node --import tsx web/e2e/long-session.ts
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import type {State} from '../../src/engine/index.js';
import {newGame,viewFor} from '../../src/engine/index.js';
import {chooseBotAction} from '../../src/bots/versions.js';
import {productFixture} from './helpers/product-fixture.js';
import {resumeSavedGame} from './helpers/menu-nav.js';
import {positionSave} from './position.js';
import {ACTIVITY_PROBE} from './helpers/activity-probe.js';
import {WORLD_VERSION,seenWorld} from '../../server/src/world.js';

const output=process.env.OUT??'/tmp/long-session.json';
const games=Number(process.env.GAMES??20);
const fixture=await productFixture({offlineApiPort:65530});
const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM??'/usr/bin/chromium',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,hasTouch:true,isMobile:true});
await context.addInitScript({content:ACTIVITY_PROBE});
const playerId='11111111-1111-4111-8111-111111111111';
const occupied=['0,0','1,0','0,1','2,0','0,2'];
const world={version:WORLD_VERSION,revision:1,cost:100,challengeStake:0,cells:seenWorld(occupied),
 claims:occupied.map((cellId,i)=>({cellId,ownerId:playerId,ownerName:'Cedar',ownerLevel:3,ownerTag:'',colour:'hsl(150 32% 52%)',claimedAt:i})),disputes:[]};
await context.addInitScript(({playerId,world})=>{
 localStorage.setItem('futa05:severgrow.settings.v1',JSON.stringify({soundOn:false,soundChosenAt:4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:false,speed:'normal',vibration:false}));
 localStorage.setItem('futa05:severgrow.install-prompt.v1',JSON.stringify({games:0,shown:true,never:true}));
 localStorage.setItem('futa05:severgrow.duel.identity.v1',JSON.stringify({token:'local-long-session-only',playerId,displayName:'Cedar',kind:'guest'}));
 if(!localStorage.getItem('futa05:futasaku.world.last.v1'))localStorage.setItem('futa05:futasaku.world.last.v1',JSON.stringify(world));
},{playerId,world});
const p=await context.newPage();p.setDefaultTimeout(90000);
const cors={'access-control-allow-origin':'*'};
await p.route(/\/v1\/world(\?|$)/,r=>r.fulfill({json:{ok:true,world},headers:cors}));
await p.route('**/v1/world/challenges*',r=>r.fulfill({json:{ok:true,serverNow:Date.now(),incoming:[],outgoing:[]},headers:cors}));
await p.route('**/v1/players/me/challenges*',r=>r.fulfill({json:{incoming:[],outgoing:[],liveMatchId:null,challengesEnabled:true,serverNow:Date.now()},headers:cors}));
await p.route('**/v1/players/me/presence*',r=>r.fulfill({json:{status:'idle'},headers:cors}));
const errors:string[]=[];p.on('pageerror',e=>errors.push(e.message));
const cdp=await context.newCDPSession(p);await cdp.send('Performance.enable');
const heap=async()=>{await cdp.send('HeapProfiler.collectGarbage');const m=(await cdp.send('Performance.getMetrics')).metrics;return m.find(x=>x.name==='JSHeapUsedSize')?.value??0;};
const mb=(b:number)=>Math.round(b/1048576*100)/100;
type Row={round:number;heapMB:number;nodes:number;listeners:number;documents:number;canvases:number;running:number;endless:number;gameMs:number;planetMs:number;humanActions:number};
const rows:Row[]=[];const idle:unknown[]=[];
const save=(verdict?:unknown)=>writeFileSync(output,JSON.stringify({conditions:{games,viewport:'390x844',dpr:3,renderer:'software WebGL',animations:'normal',sound:false,
 start:'fresh positions through the real resume handler; no reloads; the human seat is played through the test hook (no touches, so idle sleep is live during games)'},rows,idle,verdict,errors},null,2));
const RUNNING=`(()=>{const r=document.getAnimations().filter(a=>a.playState==='running');const name=a=>a.animationName||a.transitionProperty||a.id||'script';
 return {running:r.length,endless:r.filter(a=>a.effect&&a.effect.getTiming().iterations===Infinity).map(name),
  other:r.filter(a=>!(a.effect&&a.effect.getTiming().iterations===Infinity)).map(a=>{const t=a.effect&&a.effect.target,ti=a.effect.getTiming();return name(a)+' on '+(t?(t.id||String(t.className&&t.className.baseVal!==undefined?t.className.baseVal:t.className).split(' ')[0]||t.tagName):'?')+' '+ti.duration+'ms x'+ti.iterations+' at '+Math.round(a.currentTime);})};})()`;
const census=async()=>p.evaluate(RUNNING) as Promise<{running:number;endless:string[];other:string[]}>;
const activity=async(ms:number)=>{await p.evaluate('window.__activity.begin()');await p.waitForTimeout(ms);return await p.evaluate('window.__activity.end()') as {counts:Record<string,number>};};
const playOut=async(seed:number)=>{
 await p.evaluate(save=>localStorage.setItem('severgrow.save.v7',save),positionSave({state:newGame(seed),level:7}));
 await resumeSavedGame(p);
 let actions=0;const started=Date.now();
 while(Date.now()-started<360000){
  await p.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && (window.__severgrow.state().actor===0 || window.__severgrow.state().phase==="GAME_OVER")',undefined,{timeout:90000,polling:50});
  const state=await p.evaluate('window.__severgrow.state()') as State;
  if(state.phase==='GAME_OVER')break;
  const action=chooseBotAction(viewFor(state,0),7,state.seed+state.turnNumber*101+actions);
  assert(await p.evaluate(action=>(window as any).__severgrow.playFor(action,0),action),'the human fixture action is accepted');actions++;
 }
 assert.equal(await p.evaluate('window.__severgrow.state().phase'),'GAME_OVER','a full game completed, not a forced result');
 await p.locator('#gameover').waitFor({state:'visible'});await p.waitForTimeout(2500);
 await p.locator('#go-menu').click();await p.locator('#menu').waitFor({state:'visible'});
 return {actions,ms:Date.now()-started};
};
const visitPlanet=async()=>{
 const started=Date.now();
 await p.locator('#menu-world').click();
 await p.waitForFunction('(window.__severgrow.planet()?.frames ?? 0) > 0',undefined,{timeout:60000});
 await p.waitForTimeout(1500);
 const box=(await p.locator('#online-world-grid').boundingBox())!;
 await p.mouse.move(box.x+box.width*.35,box.y+box.height*.5);await p.mouse.down();
 await p.mouse.move(box.x+box.width*.65,box.y+box.height*.42,{steps:12});await p.mouse.up();
 await p.waitForTimeout(1200);
 await p.locator('#online-world-back').click();await p.locator('#menu').waitFor({state:'visible'});
 await p.waitForTimeout(600);
 return Date.now()-started;
};
try{
 await p.goto(fixture.origin+'/');await p.waitForFunction('window.__severgrow?.ready()');
 await p.mouse.click(2,2);
 for(let round=1;round<=games;round++){
  const game=await playOut(219682080+round);
  const planetMs=await visitPlanet();
  const h=await heap();const dom=await cdp.send('Memory.getDOMCounters');const c=await census();
  const row:Row={round,heapMB:mb(h),nodes:dom.nodes,listeners:dom.jsEventListeners,documents:dom.documents,canvases:await p.evaluate('document.querySelectorAll("canvas").length') as number,
   running:c.running,endless:c.endless.length,gameMs:game.ms,planetMs,humanActions:game.actions};
  rows.push(row);save();console.log(JSON.stringify(row));
 }
 // Left alone on the board (my turn): nothing running by 27 s, and the board asks for no frames.
 await p.evaluate(save=>localStorage.setItem('severgrow.save.v7',save),positionSave({state:newGame(219682000),level:7}));
 await resumeSavedGame(p);
 await p.waitForFunction('window.__severgrow.state() && !window.__severgrow.busy() && window.__severgrow.state().actor===0');
 await p.mouse.move(5,5);
 const fresh=await census();
 await p.waitForTimeout(27000);
 const boardIdle={after:'27 s, board, my turn',census:await census(),activity:(await activity(4000)).counts,stars:await p.evaluate('window.__severgrow.space()')};
 idle.push({before:fresh,...boardIdle});
 await p.mouse.move(40,40);await p.waitForTimeout(6000);
 const woke=await census();idle.push({after:'a mouse move, then 6 s',census:woke});
 save();console.log(JSON.stringify(idle));
 const first=rows.slice(1,4),last=rows.slice(-3);
 const avg=(r:Row[],k:keyof Row)=>r.reduce((s,x)=>s+(x[k] as number),0)/Math.max(1,r.length);
 const verdict={heapGrowthMB:Math.round((avg(last,'heapMB')-avg(first,'heapMB'))*100)/100,nodeGrowth:Math.round(avg(last,'nodes')-avg(first,'nodes')),
  listenerGrowth:Math.round(avg(last,'listeners')-avg(first,'listeners')),documents:[...new Set(rows.map(r=>r.documents))],canvases:[...new Set(rows.map(r=>r.canvases))]};
 save(verdict);console.log(JSON.stringify(verdict));
 assert(fresh.endless.length>0,'the board breathes before it is left alone');
 assert.deepEqual(boardIdle.census.endless,[],'nothing endless is running after 27 s without a touch');
 assert.equal(boardIdle.census.running,0,'no animation at all is running on the left-alone board');
 assert.equal(boardIdle.activity.rafExecuted??0,0,'the left-alone board asks for no frames');
 assert(woke.endless.length>0,'the first touch brings the decoration back');
 if(games>=6){
  assert(verdict.heapGrowthMB<4,`the heap stays level across the session (grew ${verdict.heapGrowthMB} MB)`);
  assert(verdict.nodeGrowth<400,`DOM nodes stay level (grew ${verdict.nodeGrowth})`);
  assert(verdict.listenerGrowth<60,`event listeners stay level (grew ${verdict.listenerGrowth})`);
  assert.equal(verdict.documents.length,1,'no document is left behind');
 }
 assert.deepEqual(errors,[],'no browser errors across the session');
 console.log('PASS long session');
}finally{save();await browser.close();await fixture.close();}
