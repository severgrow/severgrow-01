// Real HTTP economy + the real menu/WorldView. No fabricated map renderer or camera test hook.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createServer } from 'vite';
import { chromium,webkit } from 'playwright-core';
import type { Page } from 'playwright-core';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { createHttpServer } from '../../server/src/http.js';
import { createWorldEconomyRouter } from '../../server/src/seeds/router.js';
import { MemoryWorldEconomyStore } from '../../server/src/seeds/memory.js';
import { WorldEconomyService } from '../../server/src/seeds/service.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { seedSettings } from './helpers/settings-seed.js';
import { cellXY } from '../src/online/world-growth.js';
import { MENU_MAP_OPACITY } from '../src/online/living-territory-css.js';
import { INTERFACE_MOTION } from '../src/ui/interface-motion.js';
import { playedBefore } from './helpers/played-before.js';
/** The dip's offset as the source derives it (`COLOUR_DIP_AT = 0.3 * open / colourIn`), never a
 * typed literal: the arrival's dip must sit inside the geometry handoff. */
const COLOUR_DIP_AT=0.3*(INTERFACE_MOTION.open/INTERFACE_MOTION.colourIn);
const shots=process.env.SHOTS??'/tmp/living-territory';mkdirSync(shots,{recursive:true});
const storage=new MemoryStorage(),store=new MemoryWorldEconomyStore();
const config={...DEFAULT_SERVER_CONFIG,corsOrigins:['*']};
const economy=new WorldEconomyService(store,storage),service=new MatchService({storage,config,economy});
const api=createHttpServer({service,config,live:createWorldEconomyRouter({economy,authenticate:t=>service.authenticate(t)})});
await new Promise<void>(r=>api.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${(api.address() as AddressInfo).port}`;
const guest=async()=>await (await fetch(`${base}/v1/guests`,{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).json() as {token:string;player:{id:string;kind:string;displayName:string|null}};
const me=await guest(),other=await guest();
// OWNER CHANGED THE RULE (futa0.84, 2026-11-08): only a signed-in account grows a planet tile, and the
// in-flight-claim case grows one. The page's player is an account on the server and in the page.
{const players=(storage as unknown as {players:Map<string,{kind:string;upgradedAt?:number|null}>}).players;
 players.set(me.player.id,{...players.get(me.player.id)!,kind:'account',upgradedAt:Date.now()});me.player.kind='account';}
for(const g of [me,other]){
 await store.adminAdjustSeeds({playerId:g.player.id,delta:2000,reason:'e2e',actorId:'e2e',requestId:`fund-${g.player.id}`,now:Date.now()});
 await store.acknowledgeInvitation(g.player.id);
}
for(const [i,cell] of ['-2,-4','-1,-4','-2,-3'].entries())await store.claim(me.player.id,cell,`mine-${i}`,Date.now()-3600000);
for(const [i,cell] of ['0,0','1,0','2,0','3,-6'].entries())await store.claim(other.player.id,cell,`other-${i}`,Date.now()-3600000);
process.env.CHANNEL='futa04';process.env.VITE_DUEL_API_URL=base;
process.env.VITE_SUPABASE_URL='http://127.0.0.1:9';process.env.VITE_SUPABASE_ANON_KEY='local-e2e';
const web=await createServer({cacheDir:`/tmp/living-e2e-vite-${(api.address() as AddressInfo).port}`,configFile:resolve(process.env.BASELINE_ROOT??'.','web/vite.config.ts'),server:{host:'127.0.0.1',port:0},logLevel:'error'});await web.listen();
const origin=`http://127.0.0.1:${(web.httpServer!.address() as AddressInfo).port}`;
const ios=process.env.LIVING_WEBKIT==='1';
const browser=await (ios?webkit:chromium).launch(ios?{}:{...(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{}),args:['--no-sandbox']}).catch(error=>{
 if(process.env.GITHUB_ACTIONS)console.error(`::error title=Living Territory browser launch::${String(error).replace(/%/g,'%25').replace(/\r/g,'%0D').replace(/\n/g,'%0A')}`);throw error;
});
let activePage:Page|null=null;
let checks=0;const check=(label:string,pass:boolean,note?:string)=>{assert.ok(pass,note?`${label} :: ${note}`:label);checks++;console.log('PASS',label,note??'');};
const browserErrors:string[]=[];
const identity=JSON.stringify({token:me.token,playerId:me.player.id,kind:me.player.kind,displayName:me.player.displayName});
const boot=async(page:Page,options:{cached?:boolean;fail?:boolean;delay?:number;anonymous?:boolean;failAuth?:boolean;empty?:boolean;rawIdentity?:string;pwa?:boolean;largeText?:boolean;delayCode?:number;wideCache?:boolean;legacyCamera?:readonly number[]}={})=>{
 activePage=page;
 page.on('pageerror',error=>{browserErrors.push(error.message);if(process.env.LIVING_DEBUG)console.log('BROWSER ERROR',error.message);});
 await page.addInitScript(({identity,anonymous})=>{
  (window as any).__name=(f:unknown)=>f;
  if(!anonymous)for(const prefix of ['','main2:','futa04:'])localStorage.setItem(`${prefix}severgrow.duel.identity.v1`,identity);
 },{identity:options.rawIdentity??identity,anonymous:options.anonymous??false});
 await seedSettings(page,{sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,speed:'skip',eyeCandy:false,largeText:options.largeText??false});
 if(options.pwa)await page.addInitScript(()=>{
  Object.defineProperty(navigator,'standalone',{value:true,configurable:true});
  const media=window.matchMedia.bind(window);window.matchMedia=query=>query==='(display-mode: standalone)'?Object.defineProperty(media(query),'matches',{value:true}):media(query);
 });
    if(options.cached){
  const payload=await(await fetch(`${base}/v1/world`)).json();
  const at=cellXY(100,0);
  if(options.wideCache){payload.world.cells.push({id:'100,0',q:100,r:0});payload.world.revision+=10;}
  await page.addInitScript(({world,camera})=>{
   localStorage.setItem('main2:futasaku.world.last.v1',JSON.stringify(world));
   if(camera)localStorage.setItem('main2:futasaku.world.camera.v1',JSON.stringify({version:world.version,box:camera,manual:true}));
  },{world:payload.world,camera:options.wideCache?[at.x-70,at.y-150,140,300]:null});
 }
 // THE OWNER'S DEVICE, REPRODUCED (2026-11-02). `1528bc3` wrote EVERY close into the camera record,
 // so a device that has opened the Territory before arrives here with an AUTOMATIC/anchored frame
 // in storage. The payload is the old shape on purpose: no `manual` flag. This is the state the
 // anchor must apply from — not only the empty-storage first visit.
 if(options.legacyCamera){
  const payload=await(await fetch(`${base}/v1/world`)).json();
  await page.addInitScript(({camera,version})=>{
   localStorage.setItem('main2:futasaku.world.camera.v1',JSON.stringify({version,box:camera}));
  },{camera:options.legacyCamera,version:payload.world.version});
 }
 if(options.failAuth)await page.route('**/v1/guests',route=>route.fulfill({status:503,contentType:'application/json',body:'{"ok":false}'}));
 if(options.empty){const payload=await(await fetch(`${base}/v1/world`)).json();payload.world.cells=[];payload.world.claims=[];await page.route(/\/v1\/world(\?|$)/,route=>route.fulfill({contentType:'application/json',body:JSON.stringify(payload)}));}
 if(options.fail||options.delay)await page.route(/\/v1\/world(\?|$)/,async route=>{
  if(options.delay)await new Promise(r=>setTimeout(r,options.delay));
  if(options.fail)await route.fulfill({status:503,contentType:'application/json',body:'{"ok":false}'});else await route.continue();
 });
 if(options.delayCode)await page.route('**/src/online/lobby-ui.ts*',async route=>{await new Promise(r=>setTimeout(r,options.delayCode));await route.continue();});
 // Wait for the DOM, not the `load` event. On WebKit, `load` waits for every subresource (fonts,
 // the map's images, the favicons); across the eight viewports this suite reopens, that occasionally
 // never settles and the whole run dies on a 30 s goto timeout — which is what turned CI red on
 // 3217830e while all 109 checks before it passed. The real readiness signal is the app's own
 // `__severgrow.ready()` awaited on the next line, so waiting for `load` bought nothing.
 await page.goto(origin,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>(window as any).__severgrow?.ready?.());
 if(options.delayCode)check('early Territory key cannot swallow a tap before its handler is attached',await page.locator('#menu-world').isDisabled());
 // Wait for code bootstrap only, never for a map/network answer.
 await page.waitForFunction(()=>!(document.getElementById('menu-world') as HTMLButtonElement).disabled);
};
const state=(p:Page)=>p.evaluate(()=>{
 const svg=document.querySelector<SVGSVGElement>('.world-map-svg');const r=svg?.getBoundingClientRect();
 const grid=document.getElementById('online-world-grid');const g=grid?.getBoundingClientRect();
 const vb=(svg?.getAttribute('viewBox')??'').split(/\s+/).map(Number);
 const cs=svg?getComputedStyle(svg):null,gs=grid?getComputedStyle(grid):null;
 return {box:svg?.getAttribute('viewBox'),rect:r?[r.x,r.y,r.width,r.height]:null,count:document.querySelectorAll('.world-map-svg').length,
  mode:document.getElementById('online-world-screen')?.dataset.livingTerritory,
  same:!!svg&&svg===(window as any).__livingSvg,
  gridRect:g?[g.x,g.y,g.width,g.height]:null,
  centre:vb.length===4?[+(vb[0]!+vb[2]!/2).toFixed(3),+(vb[1]!+vb[3]!/2).toFixed(3)]:null,
  // World units per CSS pixel: the map's material scale. Equal on both axes = no stretch.
  material:r&&r.width>0&&r.height>0&&vb.length===4?[+(vb[2]!/r.width).toFixed(6),+(vb[3]!/r.height).toFixed(6)]:null,
  opacity:cs?Number(cs.opacity):null, transform:cs?cs.transform:null,
  radius:gs?gs.borderRadius:null, background:gs?gs.backgroundImage:null, shadow:gs?gs.boxShadow:null,
  // Diagnostics for a page that changed under us (a reload or a failed boot reads as "no map").
  ready:document.readyState, booted:!!(window as any).__severgrow,
  screen:!!document.getElementById('online-world-screen'),
  viewport:[innerWidth,innerHeight]};
});
/** WCAG contrast from RENDERED pixels: the key's own face (median) vs its brightest ink. */
const keyContrast=async(p:Page,selector:string)=>{
 const shot=await p.locator(selector).screenshot({animations:'disabled'});
 return p.evaluate(async(b64)=>{
  const img=new Image();img.src=`data:image/png;base64,${b64}`;await img.decode();
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
  const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);
  const d=ctx.getImageData(0,0,c.width,c.height).data;
  const lin=(v:number)=>{const s=v/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;};
  const lum:number[]=[];
  for(let y=Math.floor(c.height*.25);y<Math.ceil(c.height*.75);y++)for(let x=Math.floor(c.width*.25);x<Math.ceil(c.width*.75);x++){
   const i=(y*c.width+x)*4;lum.push(0.2126*lin(d[i]!)+0.7152*lin(d[i+1]!)+0.0722*lin(d[i+2]!));
  }
  lum.sort((a,b)=>a-b);
  const face=lum[Math.floor(lum.length*.5)]!,ink=lum[Math.floor(lum.length*.995)]!;
  return +( (ink+0.05)/(face+0.05) ).toFixed(2);
 },shot.toString('base64'));
};
try{
 // THE OWNER'S OWN PHONE (464x1004, from his screenshots) is a matrix entry in its own right: it is
 // taller than the 390x844 the suite used, so the panel's frame and the menu's full bleed differ by
 // more, which is where a re-fit shows up as the "few pixels lower" drop.
 const LEGACY_CAMERA=[-300,-150,600,300] as const;
 for(const [name,width,height] of [['phone',390,844],['owner',464,1004],['small',320,568],['large-text',320,568],['pwa',390,844],['tall',430,932],['tablet',768,1024],['desktop',1440,1000],['landscape',844,390]] as const){
  if(process.env.LIVING_CASE||(process.env.LIVING_SIZE&&process.env.LIVING_SIZE!==name))continue;
  const context=await browser.newContext({viewport:{width,height},hasTouch:name!=='desktop'});await playedBefore(context);const page=await context.newPage();
  let worldReads=0,walletReads=0;page.on('request',r=>{const path=new URL(r.url()).pathname;if(path==='/v1/world')worldReads++;if(path==='/v1/seeds/wallet')walletReads++;});
  await boot(page,{largeText:name==='large-text',pwa:name==='pwa',...(process.env.LIVING_NO_LEGACY?{}:{legacyCamera:LEGACY_CAMERA})});await page.waitForTimeout(500);
  if(name==='large-text')check('Large Text setting is really active',await page.evaluate(()=>document.documentElement.classList.contains('large-text')));
  if(process.env.BASELINE_ROOT){await page.screenshot({path:`${shots}/before-${name}.png`});await context.close();continue;}
  await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');
  await page.waitForFunction(()=>!!document.querySelector('.world-hex.mine'));
  // App/DOM readiness can precede @starting-style's first paint on software WebKit. This section
  // compares the settled menu with the panel, so await the exact existing target, not a 500ms guess.
  await page.waitForFunction(target=>{
   const svg=document.querySelector('.world-map-svg');
   return !!svg&&Math.abs(Number(getComputedStyle(svg).opacity)-target)<=0.0006;
  },MENU_MAP_OPACITY);
  await page.screenshot({path:`${shots}/menu-${name}.png`});
  check(`${name}: one real map behind menu`,(await state(page)).count===1);
  check(`${name}: menu backdrop is inert and inaccessible`,await page.evaluate(()=>{
   const s=document.getElementById('online-world-screen')!;return s.inert&&s.getAttribute('aria-hidden')==='true'&&s.hidden===true;
  }));
  check(`${name}: own tile is in the visible map window`,await page.evaluate(()=>{
   const r=document.querySelector('.world-map-svg')!.getBoundingClientRect();return [...document.querySelectorAll('.world-hex.mine')].some(e=>{
    const b=e.getBoundingClientRect();return b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom;
   });
  }));
  if(name==='phone'&&!ios){
   const reads=worldReads;await page.waitForTimeout(12500);
   check('menu adds no map polling',worldReads===reads);
  }
  if(name==='phone'){
   await page.waitForSelector('#menu-world-seeds:not([hidden])');
   await store.adminAdjustSeeds({playerId:me.player.id,delta:50,reason:'fresh entry read',actorId:'e2e',requestId:'fresh-wallet-entry',now:Date.now()});
  }
  const walletBefore=walletReads;
  await page.evaluate(()=>{(window as any).__livingSvg=document.querySelector('.world-map-svg');(window as any).__livingTile=document.querySelector('.world-hex');});
  const before=await state(page);
  // OWNER, 2026-11-02: "shouldnt be cropped as in territory menu, it should take the whole
  // background". The MENU's layer must paint to every viewport edge; the Territory panel keeps its
  // frame (its own screenshot/checks below are unchanged).
  const fill=(r:number[]|null)=>!!r&&r[0]!<=0.5&&r[1]!<=0.5&&r[0]!+r[2]!>=before.viewport[0]!-0.5&&r[1]!+r[3]!>=before.viewport[1]!-0.5;
  check(`${name}: menu map is full-bleed, grid to every edge${' '+JSON.stringify({grid:before.gridRect,svg:before.rect,vp:before.viewport})}`,fill(before.gridRect)&&fill(before.rect));
  check(`${name}: menu map has no crop frame (square, no face, no shadow)`,before.radius==='0px'&&before.background==='none'&&before.shadow==='none');
  check(`${name}: menu map opacity is ${MENU_MAP_OPACITY} (7% below 0.28)`,Math.abs((before.opacity??1)-MENU_MAP_OPACITY)<=0.0006,`${before.opacity}`);
  if(name==='small'){
   const ratio=await keyContrast(page,'#menu-world');
   check(`small: the menu keys stay legible over the dimmed map (${ratio}:1 ≥ 4.5:1)`,ratio>=4.5);
  }
  // THE OWNER'S COMPLAINT, MEASURED (2026-11-02: "it jumps, slightly changing position when going
  // from menu to territory"). The settle is PINNED to its first frame, so the comparison is the
  // frame a player actually sees first — not a frame that has already progressed. Everything is read
  // from paint: the player's own tiles' screen centres, the map's real opacity, and the frame's own
  // skin (the vignette). A position jump means these two reads disagree.
  let menuFrame:{tiles:number[][];opacity:number;skin:number}|null=null;
  // THE ARRIVAL'S DECLARATION, NOT JUST ITS PIXELS (2026-11-02, CI `living-territory-ios`). The
  // first-frame capture below also records the `living-colour-in` beat's keyframes/timing and the
  // frame's own skin transition, read while the beat exists. Those are the author's data: a
  // software renderer that stalls and then completes a beat in one update cannot change them, so
  // they can carry the invariant even when the painted sample happens to land mid-beat.
  type ArrivalKeyframe={offset:number;computedOffset:number;easing:string;opacity:number|null};
  type ArrivalStructure={id:string;duration:number|string;easing:string;fill:string;currentTime:number|null;keyframes:ArrivalKeyframe[]};
  type SkinStructure={declared:string[];running:{pseudo:string|null;prop:string|null;duration:number|string|null;time:number|null;keyframes:{offset:number;opacity:number|null}[]|null}[]};
  type FirstFrame={tiles:number[][];opacity:number|null;skin:number;settle:boolean;at:number;elapsed:number;
   beatTime:number|null;structure:ArrivalStructure|null;skinStructure:SkinStructure|null};
  let firstFrame:FirstFrame|null=null;
  /** How far into the arrival a capture must be to count as its first painted frame. A genuine
   * first frame lands inside the 150ms geometry handoff (`INTERFACE_MOTION.open`); a stalled engine
   * fires the same callback hundreds of milliseconds later, and that sample is evidence about
   * nothing but the stall. The wall clock must agree, so a timeline that reports 0 while it has
   * really been running cannot pass for a first frame either. */
  const FIRST_FRAME_WINDOW=INTERFACE_MOTION.open;
  let arrivalEarly=false,arrivalSkinGraded=false,arrivalSkinNote='',skinPaintedEarly=false;
  const painted=()=>page.evaluate(()=>{
   const svg=document.querySelector<SVGSVGElement>('.world-map-svg')!;
   const tiles=[...document.querySelectorAll<SVGElement>('.world-hex.mine')].slice(0,3).map(h=>{const r=h.getBoundingClientRect();return [+(r.x+r.width/2).toFixed(2),+(r.y+r.height/2).toFixed(2)];});
   return {tiles,opacity:+Number(getComputedStyle(svg).opacity).toFixed(4),skin:+Number(getComputedStyle(document.getElementById('online-world-grid')!,'::after').opacity).toFixed(4)};
  });
  /** THE OWNER'S COMPLAINT, IN ONE READ: identifiable tiles by cell id, at their painted screen
   * centres. The menu's last frame and the panel's settled frame must agree to a fraction of a
   * pixel — §"tiles don't move at all" (owner, 2026-11-02). */
  const tilePoints=(p:Page)=>p.evaluate(()=>[...document.querySelectorAll<SVGElement>('.world-hex.mine')].slice(0,3).map(h=>{
   const r=h.getBoundingClientRect();
   return {id:h.getAttribute('data-cell-id')??'',at:[+(r.x+r.width/2).toFixed(3),+(r.y+r.height/2).toFixed(3)]};
  }));
  /** Same tiles, same pixels: every id present on both sides, every centre within `tolerance` px. */
  const tilesStill=(a:{id:string;at:number[]}[]|null,b:{id:string;at:number[]}[]|null,tolerance=0.01)=>{
   if(!a||!b||!a.length||a.length!==b.length)return false;
   return a.every((tile,index)=>tile.id===b[index]!.id&&Math.abs(tile.at[0]!-b[index]!.at[0]!)<=tolerance&&Math.abs(tile.at[1]!-b[index]!.at[1]!)<=tolerance);
  };
  /** The largest single-axis move, in px — printed on every assertion so a report can quote it. */
  const tileDelta=(a:{id:string;at:number[]}[]|null,b:{id:string;at:number[]}[]|null)=>{
   if(!a||!b||a.length!==b.length||!a.length)return null;
   return +Math.max(...a.map((tile,index)=>tile.id===b[index]!.id?Math.max(Math.abs(tile.at[0]!-b[index]!.at[0]!),Math.abs(tile.at[1]!-b[index]!.at[1]!)):Infinity)).toFixed(3);
  };
  /** The menu's last frame, read immediately before every open: the pixels the panel must inherit. */
  let menuTiles:{id:string;at:number[]}[]|null=await tilePoints(page);
  if(name==='phone'){
   menuFrame=await painted();
   await page.evaluate(()=>{
    (window as any).__firstFrame=null;
    // Keep the actual animation reference from creation. A software WebKit frame can arrive after
    // its finished handler has cancelled it, when getAnimations() no longer lists the beat.
    // Its immutable keyframes still prove the same duration/dip assertions; never rewind its clock.
    const map=document.querySelector<SVGSVGElement>('.world-map-svg')!;
    const animate=map.animate.bind(map);(window as any).__arrivalAnimation=null;
    map.animate=(...args:Parameters<Element['animate']>)=>{
     const beat=animate(...args);
     queueMicrotask(()=>{if(beat.id==='living-colour-in')(window as any).__arrivalAnimation=beat;});
     return beat;
    };
    document.getElementById('menu-world')!.addEventListener('click',()=>{
     const clickAt=performance.now();
     requestAnimationFrame(()=>{
      const svg=document.querySelector<SVGSVGElement>('.world-map-svg');
      // The first painted frame is READ, not rewound. Pausing freezes every beat for the read, so a
      // frame that has already progressed cannot hide a jump; but moving `currentTime` back to zero
      // would also restart the map's one-second colour climb, and the arrival is measured from the
      // click (see `__colourFrames`). Resume from where the player actually was.
      const held=document.getAnimations();
      for(const a of held){try{a.pause();}catch{/* finished: already at rest */}}
      const tiles=svg?[...document.querySelectorAll<SVGElement>('.world-hex.mine')].slice(0,3).map(h=>{const r=h.getBoundingClientRect();return [+(r.x+r.width/2).toFixed(2),+(r.y+r.height/2).toFixed(2)];}):[];
      // THE BEAT'S OWN DECLARATION, captured while the beat exists (a finished beat is cancelled, so
      // `getAnimations()` no longer lists it at rest). Keyframes and timing are the author's data, not
      // a renderer's opinion, so Node can judge the invariant even when this callback fired late.
      const light=svg?.getAnimations().find(a=>a.id==='living-colour-in')??(window as any).__arrivalAnimation as Animation|undefined;
      const lightEffect=light?.effect as KeyframeEffect|null|undefined,lightTiming=lightEffect?.getTiming();
      const structure=light&&lightEffect&&lightTiming?{id:light.id,
       duration:typeof lightTiming.duration==='number'?lightTiming.duration:String(lightTiming.duration),
       easing:lightTiming.easing,fill:lightTiming.fill,
       currentTime:light.currentTime==null?null:Number(light.currentTime),
       keyframes:lightEffect.getKeyframes().map(k=>({offset:k.offset??k.computedOffset,computedOffset:k.computedOffset,
        easing:k.easing,opacity:'opacity' in k?Number(k.opacity):null}))}:null;
      // THE FRAME'S OWN SKIN (the `::after` vignette) fades on a real CSSTransition. Its DECLARED
      // duration is readable on the pseudo itself at any moment — the product's statement that the
      // skin arrives over time — and, unlike a painted value, a late frame cannot invalidate it.
      const grid=document.getElementById('online-world-grid');
      const skinStyle=grid?getComputedStyle(grid,'::after'):null;
      const skinStructure=grid&&skinStyle?{
       declared:[skinStyle.transitionDuration,skinStyle.transitionTimingFunction],
       // `{subtree:true}`: without it an element's own list leaves its pseudo-elements out, so the
       // `::after` transition was never found here and the note below always said "had not started".
       running:grid.getAnimations({subtree:true}).filter(a=>(a.effect as KeyframeEffect|null)?.target===grid).map(a=>{const effect=a.effect as KeyframeEffect|null;return {
        pseudo:effect?.pseudoElement??null,prop:(a as any).transitionProperty??null,
        duration:effect?.getTiming().duration??null,
        // The transition's OWN clock at this frame (the beats are paused for the read, so it holds).
        time:a.currentTime==null?null:Number(a.currentTime),
        keyframes:effect?.getKeyframes?.().map(k=>({offset:k.offset??k.computedOffset,opacity:'opacity' in k?Number(k.opacity):null}))??null};})}:null;
      const at=performance.now();
      (window as any).__firstFrame={tiles,opacity:svg?+Number(getComputedStyle(svg).opacity).toFixed(4):null,
       skin:+Number(getComputedStyle(document.getElementById('online-world-grid')!,'::after').opacity).toFixed(4),
       // The MAP's own beats only: the head/screen transitions on the same page also carry
       // transforms, and counting them would report a handoff the map never ran.
       settle:!!svg&&svg.getAnimations().some(a=>(a.effect as KeyframeEffect)?.getKeyframes?.().some(k=>'transform' in k)),
       // WHEN this frame happened, on both clocks: the arrival's own time (immune to a tap that
       // sat waiting for a busy thread) and the wall time since the tap (which a stalled timeline
       // cannot understate). Both must agree before a painted value is treated as a first frame.
       at,elapsed:at-clickAt,beatTime:structure?.currentTime??null,structure,skinStructure};
      for(const a of held){try{a.play();}catch{/* finished */}}
     });
    },{once:true,capture:true});
   });
  }
  if(name==='phone')await page.evaluate(()=>{
   // THE OWNER'S SECOND MEASURED DIRECTLY (2026-11-02: "make it the color of tiles fade in in like
   // 1 second or so, and 0.3s when going back to main menu"). A TIMER samples the map's one opacity
   // track through the arrival: rAF alone was starved to ~1 sample/second on CI's software WebKit,
   // which is exactly how a smooth fade turns into a step. One timer, never two chained loops.
   document.getElementById('menu-world')!.addEventListener('click',()=>{
    const frames:any[]=[];(window as any).__colourFrames=frames;
    let finish!:()=>void;(window as any).__colourFramesDone=new Promise<void>(r=>{finish=r;});
    // THE BEAT'S SHAPE, READ FROM THE WEB ANIMATIONS API (2026-11-02, the CI `living-territory-ios`
    // failure). Painted samples cannot answer "is this a real graded one-second fade?" on an engine
    // that stops advancing the document timeline and then completes the beat in ONE rendering
    // update: currentTime and the painted opacity both read the END state for every sample after
    // the jump, so a correct fade looks like an instant flip. The animation's keyframes and timing
    // are immutable data, readable while the beat exists, and are captured ONCE here for Node to
    // assert. `getKeyframes()` is a snapshot, so it stays valid after the beat is cancelled at rest.
    const capture=()=>{
     if((window as any).__colourStructure)return;
     const svg=document.querySelector<SVGSVGElement>('.world-map-svg');
     const light=svg?.getAnimations().find(a=>a.id==='living-colour-in')??(window as any).__arrivalAnimation as Animation|undefined;
     const effect=light?.effect as KeyframeEffect|null|undefined;
     if(!light||!effect)return;
     const timing=effect.getTiming();
     (window as any).__colourStructure={id:light.id,
      duration:typeof timing.duration==='number'?timing.duration:String(timing.duration),
      easing:timing.easing,fill:timing.fill,
      keyframes:effect.getKeyframes().map(k=>({offset:k.offset??k.computedOffset,computedOffset:k.computedOffset,
       easing:k.easing,opacity:'opacity' in k?Number(k.opacity):null})),
      currentTime:light.currentTime,playState:light.playState,timeline:document.timeline.currentTime};
    };
    // Scheduled after the click task, so `enter()` has created the beat but the document timeline
    // has not advanced: this reads the beat at its own first frame.
    setTimeout(capture,0);
    // A SECOND, INDEPENDENT FACT: HOW MANY FRAMES THE ENGINE ACTUALLY RENDERED during the beat.
    // Only a counter (no samples, no style reads), so it cannot starve the paint it observes.
    let painted=0;const beatAt=performance.now();
    const paint=()=>{painted++;if(performance.now()-beatAt<1300)requestAnimationFrame(paint);};
    requestAnimationFrame(paint);
    const start=performance.now();let closed=false;
    const watchdog=setTimeout(()=>{if(!closed){closed=true;finish();}},5000);
    const sample=()=>{
     capture();
     const svg=document.querySelector<SVGSVGElement>('.world-map-svg');
     const light=svg?.getAnimations().find(a=>a.id==='living-colour-in');
     frames.push({at:+(performance.now()-start).toFixed(1),opacity:svg?+Number(getComputedStyle(svg).opacity).toFixed(4):0,
      duration:(light?.effect?.getTiming().duration as number|undefined)??null,
      // THE ANIMATION'S OWN CLOCK, not the wall clock: a beat starts on the first painted frame, and
      // on a slow open that frame can be 150ms after the tap. Measuring against the click would make
      // a correct one-second fade look short (and, worse, make the dip look like a fall).
      t:light?.currentTime==null?null:Number(light.currentTime),
      // Evidence for the stalled-renderer branch below: the rendered-frame count and the document
      // timeline. If either stopped advancing while the wall clock did not, samples taken in that
      // gap are not evidence about the fade.
      raf:painted,timeline:document.timeline.currentTime});
    };
    // THE FIRST SAMPLE IS TAKEN IN A MICROTASK, NOT A TIMER (2026-11-02, CI run 41544528104). A
    // `setTimeout(0)` is not guaranteed to run at the beat's start: on CI's software WebKit the
    // first tick landed 511ms after the tap, by which time the fade was already at 0.5429 — so
    // "the first sample is the menu's light" failed on a correct fade. A microtask runs at the end
    // of the click task, after the product has opened the panel and created the beat, but before
    // any timer or rendering update can advance it: it is the arrival's real first instant.
    queueMicrotask(sample);
    const tick=()=>{
     sample();
     // A stalled engine can hold the fade at its first instant past 1.6 s (CI 2026-12-27: 91 samples at
     // the start's light, then full light one check later). The fade is followed to its OWN end; the
     // 5 s watchdog still ends the wait, so a fade that never finishes fails below as it must.
     const own=document.querySelector('.world-map-svg')?.getAnimations().find(a=>a.id==='living-colour-in');
     const running=!!own&&own.playState==='running';
     if(!closed&&(performance.now()-start<1600||running))setTimeout(tick,16);
     else if(!closed){closed=true;clearTimeout(watchdog);finish();}
    };setTimeout(tick,0);
   },{once:true,capture:true});
  });
  if(name==='phone')await page.evaluate(()=>{
   document.getElementById('menu-world')!.addEventListener('click',()=>{
   const frames:any[]=[];(window as any).__livingFrames=frames;
   let finish!:()=>void;(window as any).__livingFramesDone=new Promise<void>(r=>{finish=r;});
   const start=performance.now(),end=start+400,limit=start+3000;
   // The geometry check requires three real paints, not three seconds of wall time. Software
   // WebKit can deliver two valid frames before that window and then starve rAF. Give the sampler
   // its minimum evidence before closing; the independent colour/timing assertions stay pinned.
   const watchdog=setTimeout(finish,10000);
   const sample=()=>{
    const svg=document.querySelector<SVGSVGElement>('.world-map-svg'),screen=document.getElementById('online-world-screen');
    const grid=document.getElementById('online-world-grid');
    if(!svg||!screen||!grid){frames.push({at:performance.now(),box:null,opacity:0,visible:false,same:false,material:null,anim:0});clearTimeout(watchdog);finish();return;}
    const vb=(svg.getAttribute('viewBox')??'').split(/\s+/).map(Number);
    // THE MAP'S MATERIAL SCALE IS THE CANVAS'S, NOT THE PANEL'S (2026-11-03). The panel is a crop
    // of the menu's canvas, so the SVG's own rect is the full-bleed one on both surfaces; the grid's
    // rect is only the visible window and would report a scale the map never has.
    const g=svg.getBoundingClientRect();
    // UNFILTERED on purpose: a CSS transition IS an animation to the player's eye, and the reduce
    // path must cancel those too (an earlier pass filtered them out and hid a real failure).
    const anims=[...svg.getAnimations()];
    // TWO beats ride the map now (the handoff and its light): the settle is the one that moves it.
    const settle=anims.find(a=>(a.effect as KeyframeEffect).getKeyframes().some(k=>'transform' in k));
    const m=/matrix\(([^)]+)\)/.exec(getComputedStyle(svg).transform);
    const ty=m?Number(m[1]!.trim().split(/\s*,\s*/).at(-1)):0;
    const frame={at:performance.now(),box:svg.getAttribute('viewBox'),opacity:Number(getComputedStyle(svg).opacity),visible:getComputedStyle(screen).display!=='none',same:svg===(window as any).__livingSvg,
     skin:Number(getComputedStyle(grid,'::after').opacity),ty:Number.isFinite(ty)?ty:0,
     material:vb.length===4&&g.width>0?+(vb[2]!/g.width).toFixed(6):null,
     anim:anims.length,duration:settle?.effect?.getTiming().duration??null,easing:settle?.effect?.getTiming().easing??null,
     // The colour track is the ONE layer that multiplies every tile's fill: its own duration is
     // recorded here so the assertion can name the owner's token, not a frame estimate.
     colour:(anims.find(a=>a.id==='living-colour-in')??(window as any).__arrivalAnimation as Animation|undefined)?.effect?.getTiming().duration??null,
     from:(settle as any)?.effect?.getKeyframes?.().map((k:any)=>k.transform)??null};
    frames.push(frame);
    // Software WebKit can spend a frame flushing styles. Keep the same minimum observations
    // and continuity assertions, and include a settled frame within a finite deadline.
    const now=performance.now();
    if(frames.length<3||(now<limit&&(now<end||frame.opacity<.999)))requestAnimationFrame(sample);
    else {clearTimeout(watchdog);finish();}
   };requestAnimationFrame(sample);
   },{once:true,capture:true});
  });
  await page.click('#menu-world');await page.waitForSelector('#online-world-screen:not([hidden])');
  if(name==='phone'){
   await page.waitForFunction(()=>(window as any).__firstFrame);
   firstFrame=await page.evaluate(()=>(window as any).__firstFrame as FirstFrame);
   const first=firstFrame;
   const menuFrameHere=menuFrame!;
   const moved=first.tiles.length>0&&first.tiles.length===menuFrameHere.tiles.length&&first.tiles.every((t,i)=>Math.abs(t[0]!-menuFrameHere.tiles[i]![0]!)<=0.5&&Math.abs(t[1]!-menuFrameHere.tiles[i]![1]!)<=0.5);
   check(`NO JUMP: the panel's first frame paints every own tile at the menu's last-frame point (${JSON.stringify(first.tiles)} = ${JSON.stringify(menuFrameHere.tiles)})`,moved);
   // THE OWNER'S RULE, NOT A SMOOTH SETTLE: with the panel anchored to the menu's mapping there is
   // no transform to animate at all. The old handoff beat moved the whole map by the re-fit; its
   // absence is the proof that nothing travels behind the frame.
   check('NO JUMP: opening runs no map transform (the menu mapping is already the panel mapping)',first.settle===false);
   // WAS THIS CAPTURE ACTUALLY THE ARRIVAL'S FIRST FRAME? A rAF callback does not run at the instant
   // of the tap: on CI's software WebKit the document timeline can stall and the same callback fires
   // 400ms+ into the beat (measured: a correct beat sampled at 0.4543, ~42% up the climb, from a
   // 1000ms fade). The two clocks below must BOTH say it is early — the beat's own `currentTime`
   // (a tap that waited on a busy thread does not move it) and the wall time since the click (which
   // a stalled timeline cannot understate). Only then is the painted value evidence about the first
   // frame; otherwise it is evidence about when the sample happened.
   arrivalEarly=first.beatTime!==null&&first.beatTime>=0&&first.beatTime<=FIRST_FRAME_WINDOW&&first.elapsed<=FIRST_FRAME_WINDOW+100;
   // THE COLOUR MAY ONLY GO DOWN BEFORE THE CLIMB — PINNED FROM THE BEAT'S OWN KEYFRAMES
   // (2026-11-02, CI `living-territory-ios`: "the map does not brighten on that first frame"
   // failed at 0.4543 <= 0.2344 on a correct product, because the sample was late, not because the
   // map flashed). The real invariant is not "one sample on one frame": it is that NOTHING in the
   // arrival is brighter than the menu's last frame until the climb begins. That is a property of
   // the declaration — first keyframe exactly the menu's light, the dip strictly below it, offsets
   // strictly ascending, a monotone climb to offset 1 at full light, on the colour-in token — and a
   // stalled renderer cannot make it untrue. This is strictly stronger than the single painted
   // sample it replaces: a first keyframe brighter than the menu, a dip above it, a two-keyframe
   // snap or a stretched duration all fail here.
   const arrival=first.structure;
   const arrivalKeys=(arrival?.keyframes??[]).filter(k=>k.opacity!==null);
   const arrivalOffsets=arrivalKeys.map(k=>k.offset),arrivalOps=arrivalKeys.map(k=>k.opacity!);
   const arrivalDip=arrivalOps.length?arrivalOps.indexOf(Math.min(...arrivalOps)):-1;
   const arrivalFloor=arrivalDip>=0?arrivalOps[arrivalDip]!:null;
   const cannotFlash=!!arrival
    &&arrival.id==='living-colour-in'
    &&arrival.duration===INTERFACE_MOTION.colourIn
    &&arrivalKeys.length>=3
    &&Math.abs(arrivalOps[0]!-MENU_MAP_OPACITY)<=1e-9
    &&arrivalOffsets.every((o,i)=>i===0?Math.abs(o)<=1e-9:o>arrivalOffsets[i-1]!+1e-9)
    &&Math.abs(arrivalOffsets.at(-1)!-1)<=1e-9&&Math.abs(arrivalOps.at(-1)!-1)<=1e-9
    // Nothing up to and including the dip is brighter than the menu's own last frame...
    &&arrivalFloor!==null&&arrivalFloor<MENU_MAP_OPACITY
    &&arrivalOps.slice(0,arrivalDip+1).every(o=>o<=MENU_MAP_OPACITY+1e-9)
    // ...the dip sits exactly where the geometry handoff puts it...
    &&Math.abs(arrivalOffsets[arrivalDip]!-COLOUR_DIP_AT)<=1e-6
    // ...and from there the colour only rises, to full light.
    &&arrivalOps.slice(arrivalDip).every((o,i)=>i===0||o>arrivalOps[arrivalDip+i-1]!+1e-9);
   // BOTH CLOCKS ARE PRINTED: on CI's software WebKit the beat's own `currentTime` is read at the
   // frame's START and can still say 0 after a long stall (reproduced here: a capture held 420ms
   // into the beat read beat clock 0 and 444ms of wall time), so the wall clock is what catches that
   // sample. Either way the statement is the same: it is not the arrival's first frame, and the
   // declaration above is what is judged.
   const arrivalBranch=arrivalEarly
    ?`painted first frame ${Math.round(first.beatTime!)}ms into the beat: ${first.opacity} vs the menu's ${menuFrameHere.opacity} (must be no brighter)`
    :first.beatTime===null
     ?'the painted sample carried no beat clock, so only the declaration is judged'
     :`the painted sample came ${Math.round(first.elapsed)}ms after the tap (beat clock ${Math.round(first.beatTime!)}ms), not on the first frame, so only the declaration is judged`;
   check(`NO JUMP: the arrival cannot brighten past the menu before its climb (${arrival?'keyframes '+JSON.stringify(arrivalOffsets.map((o,i)=>[+o.toFixed(4),arrivalOps[i]])):'the colour-in beat was never created'}; ${arrivalBranch})`,
    cannotFlash&&(!arrivalEarly||(first.opacity!==null&&first.opacity<=menuFrameHere.opacity+0.01)));
   // THE FRAME'S SKIN, HARDENED THE SAME WAY. The vignette is a CSS transition from the menu's 0 to
   // the panel's 1; a first-frame read of `<1` is invalidated by exactly the same late callback (by
   // 420ms the 130ms transition is long finished). The product's own statement is the transition's
   // declared duration on the pseudo element, plus the keyframes when the engine was caught running
   // it; the painted value is corroboration only on a provably early frame.
   const skinDeclaredRaw=(first.skinStructure?.declared??[])[0];
   const skinDeclared=(()=>{
    const raw=skinDeclaredRaw;
    if(!raw)return null;
    const value=raw.split(',').map(v=>v.trim()).map(v=>/ms$/i.test(v)?parseFloat(v):parseFloat(v)*1000).find(v=>Number.isFinite(v)&&v>0);
    return value??null;
   })();
   const skinRunning=(first.skinStructure?.running??[]).find(a=>a.pseudo==='::after'&&a.prop==='opacity'&&!!a.keyframes?.length);
   const skinKeys=skinRunning?.keyframes??null;
   arrivalSkinGraded=!!skinDeclared&&skinDeclared>0&&skinDeclared<=INTERFACE_MOTION.colourOut
    &&(!skinKeys||((skinKeys[0]!.opacity??1)===0&&(skinKeys.at(-1)!.opacity??0)===1));
   arrivalSkinNote=skinKeys
    ?`the ${skinRunning!.duration}ms transition was caught ${Math.round(skinRunning!.time??0)}ms into its own clock, ${JSON.stringify(skinKeys.map(k=>k.opacity))}`
    :`the transition had not started at the capture; the pseudo element declares ${skinDeclaredRaw||'(no transition at all)'}`;
   // THE SKIN'S OWN CLOCK (2026-11-03, a loaded local run). The vignette is a CSS transition started
   // by the open, NOT by the colour beat, and its easeOpen curve rises very fast: at 70% of its
   // 130ms it is already at 0.9942 (measured 0.9952 at 93ms). Judging the painted value on the BEAT's
   // clock therefore failed a correct product whenever the first painted frame landed near the end
   // of the skin's own transition while still early in the second-long colour beat. The painted
   // value is evidence only in the transition's first half, where its easing cannot exceed ~0.96;
   // otherwise the declaration above is what is judged. The clock is the wall time since the click,
   // which started the transition.
   //
   // BOTH CLOCKS MUST CALL THE FRAME EARLY (2026-12-20, CI run 50607273955, `living-territory-ios`:
   // "vignette 1 on the first painted frame" 60-odd ms after the click). The wall time since the
   // click is not the transition's clock. The iPhone engine gives a new transition the document
   // timeline's cached time as its start, and under load that time is older than the click: a
   // diagnostic copy of this suite read the transition 59ms into itself on a frame painted 53ms
   // after the click (two other runs: still pending at 0). So a frame that is early by the wall
   // clock can sit past the transition's first half, where the 0.99 line no longer separates a
   // graded fade from a jump. The transition's own `currentTime` is read on the same frame (it was
   // never read before: see `{subtree:true}` above), and the painted value is evidence only when
   // that clock, too, is inside the first half. Past it, the declaration and the keyframes caught
   // on the engine (0 -> 1) are what is judged, exactly as for a late frame.
   const skinOwnTime=skinRunning?.time??null;
   skinPaintedEarly=!!skinDeclared&&first.elapsed<skinDeclared*0.5&&(skinOwnTime===null||skinOwnTime<skinDeclared*0.5);
   check(`the window's frame ARRIVES instead of appearing (${skinPaintedEarly?`vignette ${first.skin} on the first painted frame`:`the frame was ${Math.round(first.elapsed)}ms old when it was painted${skinOwnTime===null?'':` and the transition ${Math.round(skinOwnTime)}ms into itself`} — half the ${skinDeclared??'?'}ms skin transition or more on one of the two clocks — so the declaration is judged`}; ${arrivalSkinNote})`,
    arrivalSkinGraded&&(!skinPaintedEarly||first.skin<0.99));
  }
  await page.waitForTimeout(name==='phone'?450:500);
  const after=await state(page);
  // THE OWNER'S ASSERTION, SETTLED, ON EVERY VIEWPORT. The menu's last frame and the panel's
  // settled frame are the same pixels: nothing slides home after the light comes up either, and
  // the first visit is no longer the only one measured (see the repeat cycles below).
  const settledTiles=await tilePoints(page);
  check(`${name}: NO JUMP: every own tile is on its menu pixel in the settled panel (max ${tileDelta(menuTiles,settledTiles)}px)`,tilesStill(menuTiles,settledTiles),JSON.stringify({menu:menuTiles,settled:settledTiles}));
  const after0=await page.evaluate(()=>{const svg=document.querySelector('.world-map-svg')!;const grid=document.getElementById('online-world-grid')!;const vb=(svg.getAttribute('viewBox')??'').split(/\s+/).map(Number);const r=svg.getBoundingClientRect(),g=grid.getBoundingClientRect();return {box:vb,rect:[r.x,r.y,r.width,r.height],gridRect:[g.x,g.y,g.width,g.height]};});
  if(name==='phone'){
   await page.evaluate(()=>(window as any).__livingFramesDone);
   const frames=await page.evaluate(()=>(window as any).__livingFrames as {at:number;box:string;opacity:number;visible:boolean;same:boolean;material:number|null;anim:number;duration:number|null;easing:string|null;colour:number|null;from:string[]|null;skin:number;ty:number}[]);
   const material0=before.material![0]!;
   const stable=frames.length>2&&frames.every(f=>f.same&&f.visible&&f.material!==null&&Math.abs(f.material-material0)<0.0005);
   check(`every transition frame retains the one map at the same tile scale${stable?'':' '+JSON.stringify({before:before.box,frames})}`,stable);
   // THE CROP IS NEVER SEEN AT FULL LIGHT (2026-11-02). Until the handoff has actually landed (the
   // map is still translated by a visible amount), the panel's window and the map's paint box do not
   // coincide; the map must still be dim then, or the difference reads as the window snapping. 2px
   // of a 102px travel is the point where the framing is indistinguishable, so that is the gate.
   // This assertion bites: the old eager 150ms brightening was already at ~0.6 opacity while 57px
   // of travel remained.
   const bright=frames.filter(f=>Math.abs(f.ty)>=2&&f.opacity>0.35);
   check(`while the map is still moving it stays dim (${bright.length} bright frame(s): ${JSON.stringify(bright.slice(0,3))})`,bright.length===0);
   // Same shape as the arrival's colour: the START of the skin is the transition's declaration (and,
   // when the engine was caught running it, its 0 -> 1 keyframes); the END is a real painted frame at
   // rest. Read as "first frame < 1" this check was defeated by the same late capture — the 130ms
   // transition is long finished by 400ms.
   check(`the frame's skin fades in on the same beat (vignette ${firstFrame?.skin} -> ${frames.at(-1)!.skin}; ${arrivalSkinNote})`,
    arrivalSkinGraded&&frames.at(-1)!.skin>=0.99&&(!skinPaintedEarly||(firstFrame?.skin??1)<0.99));
   // THE MAPPING IS UNCHANGED, PROVEN FROM GEOMETRY (not from a sampled animation frame): project
   // real tiles through both surfaces' own `meet` mappings and require the same screen pixel. The
   // old panel re-fitted itself to its width/centre, so the panel point was tens of pixels away —
   // the owner's "drop". This does not call `anchoredView`: it re-derives the browser's mapping.
   const beforeBox=(before.box??'').split(/\s+/).map(Number);
   const project=(box:number[],rect:number[],wx:number,wy:number)=>{
    const k=Math.min(rect[2]!/box[2]!,rect[3]!/box[3]!);
    const ox=(rect[2]!-box[2]!*k)/2,oy=(rect[3]!-box[3]!*k)/2;
    return [rect[0]!+ox+(wx-box[0]!)*k,rect[1]!+oy+(wy-box[1]!)*k];
   };
   const points=['-2,-4','-1,-4','-2,-3'].map(id=>{
    const [q,r]=id.split(',').map(Number);const at=cellXY(q!,r!);
    const a=project(beforeBox,before.rect!,at.x,at.y),b=project(after0.box,after0.rect,at.x,at.y);
    return {id,menu:[+a[0]!.toFixed(3),+a[1]!.toFixed(3)],panel:[+b[0]!.toFixed(3),+b[1]!.toFixed(3)]};
   });
   // A sub-pixel layout rounding (WebKit reports 0.007px here) is not a jump: the invariant is "no
   // visible movement", and one CSS pixel is the smallest thing the screen can show. The DOM rect
   // proof above is the strict one (0.007px on both axes); this independent projection check keeps a
   // generous but still sub-pixel gate so it does not fail on an engine's layout rounding.
   check(`NO JUMP: every world point keeps its screen pixel in the panel ${JSON.stringify(points)}`,
     points.every(p=>Math.abs(p.menu[0]!-p.panel[0]!)<=0.05&&Math.abs(p.menu[1]!-p.panel[1]!)<=0.05));
   check(`NO JUMP: the panel keeps the menu's tile scale (${before.material![0]} = ${after.material![0]})`,
     Math.abs(before.material![0]!-after.material![0]!)<=1e-6);
   check(`the tiles’ colour comes up on the colour-in token (${INTERFACE_MOTION.colourIn}ms, not the ${INTERFACE_MOTION.open}ms surface beat)`,
     frames.some(f=>f.colour===INTERFACE_MOTION.colourIn),
     JSON.stringify(frames.filter(f=>f.anim>0).slice(0,1)));
   check('clarity transition reaches full contrast',frames.at(-1)!.opacity>.99);
   // THE OWNER'S SECOND, PINNED STRUCTURALLY (2026-11-02: "make it the color of tiles fade in in
   // like 1 second or so"). Why this cannot be a frame-sampling check: on CI's software-rendered
   // WebKit the document timeline stops advancing and the beat completes in ONE rendering update
   // (measured: currentTime 17 -> 300 with playState `finished` in a single frame after ~400ms of
   // wall time). currentTime AND the painted opacity then both read the END state, which is exactly
   // how a correct fade was reported as "0ms 0.2344 -> 295ms 1 -> 1046ms 1". The Web Animations API
   // still describes the whole beat: keyframes and timing are the author's declaration, not a
   // renderer's opinion, so they cannot be defeated by a stalled paint.
   await page.evaluate(()=>(window as any).__colourFramesDone);
   const colour=await page.evaluate(()=>(window as any).__colourFrames as {at:number;opacity:number;duration:number|null;t:number|null;raf:number;timeline:number|null}[]);
   const structure=await page.evaluate(()=>(window as any).__colourStructure as {id:string;duration:number|string;easing:string;fill:string;
    keyframes:{offset:number;computedOffset:number;easing:string;opacity:number|null}[];currentTime:number|null;playState:string;timeline:number|null}|null);
   // The dip's OFFSET is re-derived from the source's own formula (`COLOUR_DIP_AT`, hoisted above),
   // never a typed literal. The dip's VALUE is an internal floor the source does not export, so it
   // is pinned by meaning: strictly darker than the menu's light and never a blink out. A missing
   // middle keyframe, a two-keyframe 0 -> 1 ramp or a shorter/longer duration all fail this.
   const kfs=(structure?.keyframes??[]).filter(k=>k.opacity!==null);
   const offsets=kfs.map(k=>k.offset),ops=kfs.map(k=>k.opacity!);
   const dip=ops.length?Math.min(...ops):null,dipAt=dip===null?-1:ops.indexOf(dip);
   const graded=!!structure
    &&structure.id==='living-colour-in'
    &&structure.duration===INTERFACE_MOTION.colourIn
    &&kfs.length>=3
    &&offsets.every((o,i)=>i===0?Math.abs(o)<=1e-9:o>offsets[i-1]!+1e-9)
    &&Math.abs(offsets.at(-1)!-1)<=1e-9
    &&Math.abs(ops[0]!-MENU_MAP_OPACITY)<=1e-9
    &&Math.abs(ops.at(-1)!-1)<=1e-9
    &&dip!==null&&dip>=0.02&&dip<MENU_MAP_OPACITY
    &&Math.abs(offsets[dipAt]!-COLOUR_DIP_AT)<=1e-6
    &&ops.slice(dipAt).every((o,i)=>i===0||o>ops[dipAt+i-1]!+1e-9);
   check(`the arrival is a real graded colour fade, not an instant flip (${structure?`${structure.duration}ms, ${kfs.length} keyframes ${JSON.stringify(offsets.map((o,i)=>[+o.toFixed(4),ops[i]]))}`:'the colour-in beat was never created'})`,
     graded,JSON.stringify(structure));
   // THE SAME FACT ON THE WALL CLOCK, HONEST ABOUT A NON-PAINTING ENGINE. The endpoints are always
   // real: the first sample is a microtask at the end of the click task (the arrival's first
   // instant, before any timer can be delayed), and the last tick reads the panel's rest. What the MIDDLE can
   // prove depends on the renderer. (a) A painting engine shows at least one sample strictly between
   // the endpoints and below full. (b) A renderer that provably did not paint intermediate frames
   // is not judged on those samples: that is DETECTED from evidence (rendered-frame count, distinct
   // document-timeline values, or one animation-clock step spanning most of the beat), never
   // assumed. The branch is printed.
   const firstWall=colour[0]!,lastWall=colour.at(-1)!;
   const between=colour.slice(1,-1).filter(f=>f.opacity<0.999);
   const timed=colour.filter(f=>f.t!==null);
   const maxJump=timed.slice(1).reduce((most,f,i)=>Math.max(most,Math.abs(f.t!-timed[i]!.t!)),0);
   const paintedFrames=Math.max(0,...colour.map(f=>f.raf??0));
   const timelineValues=new Set(colour.filter(f=>f.timeline!==null).map(f=>f.timeline)).size;
   const stalled=paintedFrames<8||timelineValues<4||maxJump>=INTERFACE_MOTION.colourIn*0.6;
   const branch=between.length?`painting engine: ${between.length} intermediate sample(s) below full`
    :stalled?`stalled renderer: ${paintedFrames} rendered frame(s), ${timelineValues} document-timeline value(s), one animation-clock step spanned ${Math.round(maxJump)}ms of ${INTERFACE_MOTION.colourIn}ms`
    :`no intermediate sample and no evidence of a paint stall`;
   check(`the tiles’ colour RISES on the wall clock too (first ${firstWall.opacity} at ${Math.round(firstWall.at)}ms, last ${lastWall.opacity} at ${Math.round(lastWall.at)}ms; ${branch})`,
     Math.abs(firstWall.opacity-MENU_MAP_OPACITY)<=0.03&&lastWall.opacity>=0.999&&(between.length>0||stalled));
   check(`the colour reaches the panel's own rest light by the end (${lastWall.opacity} at ${Math.round(lastWall.at)}ms)`,
     lastWall.opacity>=.99);
   check(`the colour-in beat is the colour-in token (${INTERFACE_MOTION.colourIn}ms), not a literal`,
     structure?.duration===INTERFACE_MOTION.colourIn,JSON.stringify(structure?{duration:structure.duration}:null));
   const gaps=frames.slice(1).map((f,i)=>f.at-frames[i]!.at).sort((a,b)=>a-b);console.log('INFO transition frame p95 ms',gaps[Math.floor(gaps.length*.95)]);
  }
  const afterUnstretched=!!after.material&&Math.abs(after.material[0]!/after.material[1]!-1)<0.002;
  check(`${name}: opening keeps one surface and an unstretched tile${after.same&&afterUnstretched?'':' '+JSON.stringify({after})}`,after.same&&afterUnstretched);
  // THE NEW INVARIANT (owner, 2026-11-03: "the panel's frame acts as a CROP"). The MAP's own canvas
  // — its rect and its viewBox — is byte-identical on both surfaces; only the visible WINDOW (the
  // grid) shrinks to the panel. This is what makes a tile's absolute screen rect identical by
  // construction: there is no second view to derive.
  const sameBox=!!after.box&&!!before.box&&(()=>{
    const a=after.box!.split(/\s+/).map(Number),b=before.box!.split(/\s+/).map(Number);
    return a.length===4&&b.length===4&&a.every((v,i)=>Math.abs(v-b[i]!)<1e-6);
  })();
  // The canvas is the same physical box. WebKit reports the menu's grid as 843.984375px and the
  // fixed canvas as the integer 844px, a 0.016px layout rounding; the TILE proof above is the strict
  // one (0.007px), so half a CSS pixel here is still "the same box, not re-fitted".
  const sameCanvas=!!after.rect&&!!before.rect
    &&Math.abs(after.rect[0]!-before.rect[0]!)<0.5&&Math.abs(after.rect[1]!-before.rect[1]!)<0.5
    &&Math.abs(after.rect[2]!-before.rect[2]!)<0.5&&Math.abs(after.rect[3]!-before.rect[3]!)<0.5
    &&sameBox;
  const cropped=!!after.gridRect&&!!before.gridRect
    &&after.gridRect[2]!<before.gridRect[2]!&&after.gridRect[3]!<before.gridRect[3]!;
  check(`${name}: the panel is a CROP of the menu's own canvas (same ${JSON.stringify(before.rect)} rect and viewBox; window ${JSON.stringify(before.gridRect)} -> ${JSON.stringify(after.gridRect)}; box ${JSON.stringify(before.box)} -> ${JSON.stringify(after.box)}, sameBox ${sameBox})`,sameCanvas&&cropped);
  if(name==='phone'){
   check('known menu wallet avoids a first-open tile rebuild',await page.evaluate(()=>document.querySelector('.world-hex')===(window as any).__livingTile));
   check(`known identity private metadata is fetched once on entry (${walletReads-walletBefore})`,walletReads-walletBefore===1);
   check('entry still replaces the known wallet with its fresh server balance',await page.evaluate(()=>document.querySelector('.world-seeds')?.textContent?.replace(/\D/g,'')==='1750'));
  }
  check(`${name}: the map keeps true hexagons on both surfaces (no stretch)`,!!before.material&&!!after.material&&Math.abs(before.material[0]!/before.material[1]!-1)<.002&&Math.abs(after.material[0]!/after.material[1]!-1)<.002);
  // THE ARTIFACT IS OF THE RESTING PANEL: the tiles' colour takes the owner's full second, so a
  // screenshot at 500ms would show a half-lit map that no player ever sits on.
  if(name!=='phone')await page.waitForFunction(()=>{const s=document.querySelector<SVGSVGElement>('.world-map-svg');return !s||Number(getComputedStyle(s).opacity)>=.99;},undefined,{timeout:6000});
  await page.screenshot({path:`${shots}/territory-${name}.png`});
  // THE RETURN JOURNEY (owner: "going back to main menu from territory too"). Sample every frame of
  // the way out: the panel's window must not become the full-bleed one while the map is bright, or
  // the way back is the same hard cut in reverse.
  if(name==='phone')await page.evaluate(()=>{
   const frames:any[]=[];(window as any).__backFrames=frames;
   let finish!:()=>void;(window as any).__backFramesDone=new Promise<void>(r=>{finish=r;});
   let start=0;const watchdog=setTimeout(finish,6000);
   document.getElementById('online-world-back')!.addEventListener('click',()=>{
    // The clock starts AT THE CLICK, not at setup, and the window is generous: on CI's software-
    // rendered WebKit the whole return (dim, re-frame, light up) runs well past 420ms, and a window
    // that closes first yields ONE frame and `swap -1` — which is what made this look like a hard
    // cut when nothing had even happened yet.
    start=performance.now();
    // Exposed so the suite can time the retreat from the click itself (the owner's 300ms).
    (window as any).__backStart=start;
    let sinceMenu=0,stopped=false;
    const stop=()=>{stopped=true;clearTimeout(watchdog);finish();};
    const sample=()=>{
     const svg=document.querySelector<SVGSVGElement>('.world-map-svg');
     const grid=document.getElementById('online-world-grid');
     const out=svg?.getAnimations().find(a=>a.id==='living-colour-out');
     // THE RETREAT'S SHAPE, FROM THE WEB ANIMATIONS API (same reason as the arrival: a stalled
     // renderer paints no intermediate dim, so its samples cannot prove the beat). Captured once
     // while the beat exists; `getKeyframes()` is a snapshot that survives its cancellation.
     if(out&&!(window as any).__colourOutStructure){
      const effect=out.effect as KeyframeEffect;
      const timing=effect.getTiming();
      (window as any).__colourOutStructure={id:out.id,
       // ONE beat, not a stack of them: the retreat must be the single colour-out track.
       beats:svg!.getAnimations().filter(a=>a.id==='living-colour-out').length,
       duration:typeof timing.duration==='number'?timing.duration:String(timing.duration),
       easing:timing.easing,fill:timing.fill,
       keyframes:effect.getKeyframes().map(k=>({offset:k.offset??k.computedOffset,computedOffset:k.computedOffset,
        easing:k.easing,opacity:'opacity' in k?Number(k.opacity):null}))};
     }
     if(!svg||!grid){frames.push({at:performance.now(),width:0,opacity:0,out:null,t:null,start:null,leaving:false,mode:null});}
     else frames.push({at:performance.now(),width:+grid.getBoundingClientRect().width.toFixed(2),
      opacity:+Number(getComputedStyle(svg).opacity).toFixed(4),
      out:(out?.effect?.getTiming().duration as number|undefined)??null,
      // The retreat's own clock, so a late first frame cannot be read as an early finish.
      t:(out?.currentTime as number|undefined)??null,
      // The beat's timeline start, on the same clock as `performance.now()`: minus the swap's wall
      // time it is the exact length of the retreat, with no sampling gap to guess.
      start:(out?.startTime as number|undefined)??null,
      leaving:document.getElementById('online-world-screen')!.classList.contains('living-leaving'),
      mode:document.getElementById('online-world-screen')!.dataset.livingTerritory});
     // Keep sampling for a few frames AFTER the framing swaps, so the light coming back up is
     // measured too, then stop. Two and a half seconds is far beyond any engine's return.
     sinceMenu=document.getElementById('online-world-screen')!.dataset.livingTerritory==='menu'?sinceMenu+1:0;
     if(sinceMenu>=8||performance.now()-start>2500)stop();
    };
    // TWO INDEPENDENT CHAINS, ONE SAMPLE EACH (2026-11-02). A timer so a starved engine that paints
    // rarely is still sampled (CI's rAF fell to ~1/second), and rAF so a frame-accurate browser is
    // measured on the frame itself. They must NOT each schedule the next sample of the other: that
    // doubles every pass and produced 28,000 style reads in 0.8s on a stalled engine — enough work
    // on this thread to starve the very paint the suite is trying to observe.
    const tick=()=>{if(stopped)return;sample();setTimeout(tick,10);};
    const frame=()=>{if(stopped)return;sample();requestAnimationFrame(frame);};
    setTimeout(tick,0);requestAnimationFrame(frame);
   },{once:true,capture:true});
  });
  await page.click('#online-world-back');await page.waitForSelector('#menu:not([hidden])');
  if(name==='phone'){
   await page.evaluate(()=>(window as any).__backFramesDone);
   const frames=await page.evaluate(()=>(window as any).__backFrames as {at:number;width:number;opacity:number;out:number|null;t:number|null;start:number|null;leaving:boolean;mode:string}[]);
   const swap=frames.findIndex(f=>f.mode==='menu');
   const backStart=await page.evaluate(()=>(window as any).__backStart as number);
   const swapAt=swap>=0?frames[swap]!.at-backStart:Number.NaN;
   const note=(f:{at:number;opacity:number;out:number|null;t:number|null;leaving:boolean;mode:string})=>({at:Math.round(f.at-backStart),t:f.t===null?null:Math.round(f.t),opacity:f.opacity,out:f.out,leaving:f.leaving,mode:f.mode});
   // THE RETREAT'S SHAPE, FROM ITS DECLARATION, JUDGED BEFORE ANY PAINTED SAMPLE (2026-11-03, CI
   // `living-territory-ios` run 41556406218). The previous version asked the beat's own `startTime`
   // for the length of the retreat, but an animation that never received a start frame (CI's
   // software WebKit leaves the colour-out PENDING) has `startTime === null`. That made `beatStart`
   // null, `swapT` NaN and `beatRan` false, so a correct product was reported as a "hard cut". The
   // declaration cannot be defeated that way: id, duration and keyframes are the author's data. It
   // is asserted first because the painted evidence below may only substitute for a clock when the
   // declaration holds.
   const outStructure=await page.evaluate(()=>(window as any).__colourOutStructure as {id?:string;beats?:number;duration:number|string;easing:string;fill:string;
    keyframes:{offset:number;computedOffset:number;easing:string;opacity:number|null}[]}|null);
   const outKfs=(outStructure?.keyframes??[]).filter(k=>k.opacity!==null);
   const outOffsets=outKfs.map(k=>k.offset),outOps=outKfs.map(k=>k.opacity!);
   const landing=outKfs.findIndex(k=>Math.abs(k.offset-.9)<=1e-6);
   // ONE colour-out beat, on the owner's retreat token, whose opacity track starts at (or above) the
   // menu's own backdrop light, descends STRICTLY into the dim floor at its 90% landing keyframe,
   // and ends on the menu's own rest light. The first keyframe is the map's PRESENT colour (an
   // interrupted arrival can be anywhere on its climb), so the start is pinned by meaning — never
   // darker than the place it returns to — not to a literal. A hard cut (one keyframe, two from
   // bright to rest, a framing swapped before this beat runs) fails this.
   const retreatGraded=!!outStructure
    &&outStructure.id==='living-colour-out'
    &&(outStructure.beats??0)===1
    &&outStructure.duration===INTERFACE_MOTION.colourOut
    &&outKfs.length>=3
    &&outOffsets.every((o,i)=>i===0?Math.abs(o)<=1e-9:o>outOffsets[i-1]!+1e-9)
    &&Math.abs(outOffsets.at(-1)!-1)<=1e-9
    &&outOps[0]!>=MENU_MAP_OPACITY-1e-9
    &&landing>=0
    &&outOps.slice(0,landing+1).every((o,i)=>i===0||o<outOps[i-1]!)
    &&outOps[landing]!<=0.35
    &&Math.abs(outOps.at(-1)!-MENU_MAP_OPACITY)<=1e-9;
   check(`the retreat is one real graded colour-out, not an instant flip (${outStructure?`${outStructure.duration}ms, ${outStructure.beats??'?'} beat(s), ${outKfs.length} keyframes ${JSON.stringify(outOffsets.map((o,i)=>[+o.toFixed(4),outOps[i]]))}`:'the colour-out beat was never created'})`,
    retreatGraded,JSON.stringify(outStructure));
   // THE CLOCK, WHEN THE ENGINE HAS ONE. `startTime` is on the same origin as `performance.now()`,
   // so the swap's wall time minus it is exactly how long the retreat took — immune to sample
   // spacing, and still short if the product ever swapped the framing early. It is only meaningful
   // while the beat has a start frame; a pending animation's `startTime` is null by definition,
   // which is a cold start of the engine, not a statement about the product.
   const started=[...frames].reverse().find(f=>f.start!==null);
   const beatStart=started?started.start:null;
   const clockAdvancing=beatStart!==null;
   const largestPaintGap=Math.max(0,...frames.slice(1).map((frame,index)=>frame.at-frames[index]!.at));
   const swapT=beatStart!==null&&swap>=0?frames[swap]!.at-beatStart:Number.NaN;
   // The samples past the landing keyframe (offset .9, where the map is at DIP and can only be dim).
   // An empty set means the engine painted nothing between the tap and the swap, not that the map
   // was bright.
   const landed=frames.slice(0,Math.max(swap,0)).filter(f=>f.t!==null&&f.t>=INTERFACE_MOTION.colourOut*.9);
   const dimBefore=landed.some(f=>f.opacity<=.35);
   const frozen=landed.length===0;
   const brightAtMenuWidth=frames.filter(f=>f.mode==='menu'&&f.opacity>MENU_MAP_OPACITY+0.02);
   // THE ONE CLOCK EVERY ENGINE HAS: the page's own wall clock since the click. The beat is created
   // inside the click handler, so a correct retreat cannot swap the framing sooner than its 300ms,
   // whether or not the document timeline ever advanced. This is what still catches an immediate
   // swap when the animation is PENDING (proof run: a 5ms swap left no start frame, painted nothing
   // between, and looked exactly like the CI stall until this floor was added).
   const tooQuick=swap>=0&&swapAt<INTERFACE_MOTION.colourOut;
   // WHICH BRANCH, IN WORDS — printed in every message so a CI log explains itself.
   const pendingNote='no measured beat clock (pending animation on this engine); the retreat\'s shape is asserted from its keyframes';
   const clockNote=clockAdvancing
    ?`measured beat clock: the framing swapped ${Math.round(swapT)}ms after the beat began`
    :`${pendingNote}; ${frozen?'the engine painted no landing frame between':'the engine painted a landing frame, and it is dim'}`;
   check(`the way back is not a hard cut: the framing changes only after the colour-out has run (frame ${swap}, ${Math.round(swapAt)}ms after the click, floor ${INTERFACE_MOTION.colourOut}ms; ${clockNote}; beat ${clockAdvancing?Math.round(swapT):'?'}ms of ${INTERFACE_MOTION.colourOut}ms, ${frozen?'no landing frame was painted':`${landed.length} landing sample(s), ${landed.filter(f=>f.opacity<=.35).length} dim`}: ${JSON.stringify(frames.slice(Math.max(0,swap-1),swap+2).map(note))})`,
    // The swap frame is dim on every engine (engine-independent; it measured 0.2344 on CI), every
    // landing frame that WAS painted is dim, and the framing never swaps before the retreat's own
    // 300ms could have elapsed since the click. Only the beat-clock LENGTH needs a live beat clock;
    // a pending one falls back to the declaration above, with the "nothing painted" fact stated.
    swap>0&&frames[swap]!.opacity<=.35&&(dimBefore||frozen)&&!tooQuick
     &&(clockAdvancing?swapT>=INTERFACE_MOTION.colourOut:retreatGraded));
   check(`the map is never bright in the menu's framing (${brightAtMenuWidth.length} bright frame(s))`,
    brightAtMenuWidth.length===0);
   // KEEP THE PAINTED EVIDENCE WHEN THERE IS SOME, AND SAY SO WHEN THE ENGINE PAINTED NONE. An empty
   // `landed` set used to make `every()` pass vacuously; now the declaration is the substitute, and
   // the branch is printed.
   check(`the retreat has dimmed by its landing keyframe (${landed.length?`${landed.length} sample(s) past 90%: ${JSON.stringify(landed.slice(0,3).map(note))}`:`${pendingNote}; no landing frame was painted`})`,
    landed.length?landed.every(f=>f.opacity<=.35):(retreatGraded&&frozen));
   check('the way back lands the backdrop on the menu\'s own rest light',
    frames.at(-1)!.opacity<=MENU_MAP_OPACITY+0.01);
   // THE RETREAT IS 300ms, NOT THE ARRIVAL'S SECOND (owner, 2026-11-02: "and 0.3s when going back
   // to main menu"). On a live clock the swap is timed against the beat; on a pending one the
   // declared duration is the evidence. Both say the same thing, and both are printed.
   check(`the retreat clears in one colour-out beat (${clockAdvancing?`${Math.round(swapT)}ms measured on the beat's own clock ≈ ${INTERFACE_MOTION.colourOut}ms, not the ${INTERFACE_MOTION.colourIn}ms arrival; largest painted gap ${Math.round(largestPaintGap)}ms`:`${pendingNote}; the framing still swapped ${Math.round(swapAt)}ms after the click, so the declared ${INTERFACE_MOTION.colourOut}ms colour-out token — not the ${INTERFACE_MOTION.colourIn}ms arrival — is the beat`})`,
    swap>0&&!tooQuick&&(clockAdvancing?(swapT>=INTERFACE_MOTION.colourOut&&swapT<INTERFACE_MOTION.colourIn):retreatGraded));
   check(`the retreat runs the colour-out token duration (${INTERFACE_MOTION.colourOut}ms), not a literal`,
    frames.some(f=>f.out===INTERFACE_MOTION.colourOut));
  }
  await page.waitForTimeout(450);
  const back=await state(page);
  // THE RETURN IS THE SAME RULE (owner: "going back ... too"): the menu's own tiles must be back on
  // the exact pixels the panel showed them at. Not "dimmed while it settles" — the same pixels.
  const backTiles=await tilePoints(page);
  check(`${name}: NO JUMP: the menu returns every own tile to the panel's pixels (max ${tileDelta(settledTiles,backTiles)}px)`,tilesStill(settledTiles,backTiles),JSON.stringify({panel:settledTiles,back:backTiles}));
  const backSame=back.same&&back.mode==='menu'&&!!back.material&&Math.abs(back.material[0]!/back.material[1]!-1)<0.002;
  check(`${name}: return retains the one map as a true, unstretched hex field`,backSame,JSON.stringify({after,back}));
  check(`${name}: returning restores keyboard focus`,await page.evaluate(()=>document.activeElement?.id==='menu-world'));
  check(`${name}: no horizontal page overflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  check(`${name}: every visible menu key fits`,await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('#menu button')].filter(e=>e.offsetWidth&&e.offsetHeight).every(e=>{const r=e.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1;})));
  // THE VISITS THE OWNER ACTUALLY MAKES (owner, 2026-11-02: the anchor "works once and then
  // stops"). Only the FIRST visit was ever measured, and on a device with a saved camera the first
  // was the one that worked. Boot seeded the exact record `1528bc3` left behind (a usable frame, no
  // `manual` flag) and an automatic frame is never overwritten now, so every one of these opens
  // reads a remembered camera and must STILL inherit the menu's pixels.
  for(const visit of [2,3]){
   // A NEW SESSION, WHICH IS THE PATH THAT BROKE (owner, 2026-11-02: the anchor "works once and
   // then stops"). `preview` only reads the camera record at boot (or a new world version), so a
   // within-session return would never exercise the promotion that made this bug live. Reload:
   // that is the owner's next app launch, with the frame the last close wrote still in storage.
   await page.reload({waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>(window as any).__severgrow?.ready?.());
   await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');
   await page.waitForFunction(()=>!!document.querySelector('.world-hex.mine'));
   await page.waitForFunction(()=>!(document.getElementById('menu-world') as HTMLButtonElement).disabled);
   await page.waitForTimeout(300);
   const menuAt=await tilePoints(page);
   await page.click('#menu-world');
   await page.waitForSelector('#online-world-screen:not([hidden])');
   await page.waitForTimeout(450);
   const panelAt=await tilePoints(page);
   check(`${name}: visit ${visit} anchors every own tile to the menu pixel (max ${tileDelta(menuAt,panelAt)}px)`,tilesStill(menuAt,panelAt),JSON.stringify({menu:menuAt,panel:panelAt}));
   await page.click('#online-world-back');
   await page.waitForSelector('#menu:not([hidden])');
   await page.waitForTimeout(450);
  }
  if(name==='phone'){
   // Interrupt the actual shared exit (before its onDone), then rapidly reopen/return repeatedly.
   for(let i=0;i<5;i++){
    await page.evaluate(()=>{document.getElementById('menu-world')!.click();document.getElementById('online-world-back')!.click();});
   }
   await page.waitForTimeout(250);check('rapid navigation never hides the returned menu',await page.evaluate(()=>!document.getElementById('menu')!.hidden&&!document.getElementById('menu')!.inert));
   // THE COLOUR MUST NOT BE CAUGHT MID-FADE (owner, 2026-11-02, same evening): an open then an
   // immediate Back must land the backdrop at its own rest light — never a stuck half-lit map.
   check('rapid navigation leaves the menu map at its rest colour, never half-faded',await page.evaluate((rest:number)=>{
    const s=document.querySelector<SVGSVGElement>('.world-map-svg');
    return !!s&&Math.abs(Number(getComputedStyle(s).opacity)-rest)<=0.01;
   },MENU_MAP_OPACITY));
   // AN IMPATIENT SECOND BACK, DETERMINISTICALLY. The loop above only catches the swallowed-Back bug
   // when the two presses land inside the same exit beat, which is timing-dependent. This one presses
   // Back, waits 20ms (well inside the 100ms dim), and presses it again: the second journey must
   // COMPLETE the first, not be dropped. Before the fix that left `leaving` set and the menu hidden —
   // a stuck screen for a player who taps twice.
   await page.click('#menu-world');await page.waitForTimeout(120);
   await page.click('#online-world-back');await page.waitForTimeout(20);
   await page.click('#online-world-back').catch(()=>undefined);
   await page.waitForTimeout(350);
   check('a second Back mid-exit completes the journey instead of a stuck screen',
     await page.evaluate(()=>{const m=document.getElementById('menu')!;return !m.hidden&&!m.inert;}));
   check('rapid navigation keeps one renderer', (await state(page)).count===1);
   await page.click('#menu-world');await page.waitForTimeout(200);
   const rect=await page.locator('.world-map-svg').boundingBox();assert.ok(rect);
   await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.wheel(0,-180);await page.waitForTimeout(200);
   const panned=await state(page);check('existing zoom still works',panned.box!==after.box);
   await page.click('#online-world-back');await page.waitForTimeout(200);await page.click('#menu-world');await page.waitForTimeout(200);
   const reopened=await state(page);
   const near=(a:string|null|undefined,b:string|null|undefined)=>!!a&&!!b&&a.split(/\s+/).every((v,i)=>Math.abs(Number(v)-Number(b.split(/\s+/)[i]))<1e-3);
   check('deliberate camera survives re-entry',near(reopened.box,panned.box??null),JSON.stringify({panned:panned.box,reopened:reopened.box}));
   // A real newly claimed tile, followed by return and the menu's existing fresh read.
   await store.claim(me.player.id,'-3,-3','new-claim-menu',Date.now());await page.click('#online-world-back');
   await page.waitForFunction(()=>document.querySelector('.world-hex[data-cell-id="-3,-3"]')?.classList.contains('mine'));
   check('menu reflects a new authoritative claim',true);
   await page.emulateMedia({reducedMotion:'reduce'});await page.click('#menu-world');
   check('reduce motion: the map opens with no settle and no transform',await page.evaluate(()=>{
    const s=document.querySelector<SVGSVGElement>('.world-map-svg');
    return !!s&&s.getAnimations().length===0&&getComputedStyle(s).transform==='none';
   }));
   check('reduce motion: no staggered head and no leaving class',await page.evaluate(()=>{
    const head=document.querySelector('.online-head');
    const grid=document.getElementById('online-world-grid')!;
    return (!head||head.getAnimations().length===0)&&!document.getElementById('online-world-screen')!.classList.contains('living-leaving')
     &&getComputedStyle(grid,'::after').opacity==='1';
   }));
   await page.click('#online-world-back');
   check('reduced motion returns immediately',await page.evaluate(()=>!document.getElementById('menu')!.hidden));
   const stillReturn=await page.evaluate(()=>{
    const s=document.querySelector<SVGSVGElement>('.world-map-svg');
    const screen=document.getElementById('online-world-screen')!;
    return {anims:s?s.getAnimations().map(a=>[...((a.effect as KeyframeEffect)?.getKeyframes?.()??[])].map(k=>Object.keys(k).join('+'))):null,
     opacity:s?+Number(getComputedStyle(s).opacity).toFixed(4):null,
     leaving:screen.classList.contains('living-leaving'),mode:screen.dataset.livingTerritory};
   });
   // "Instant" is the behaviour, not the property list: on the very next frame the map is already
   // at the menu's own rest light, in the menu's framing, with nothing script-driven running.
   check(`reduced motion: the return has no animation either ${JSON.stringify(stillReturn)}`,
    !!stillReturn.anims&&stillReturn.anims.length===0&&!stillReturn.leaving&&stillReturn.mode==='menu'
     &&stillReturn.opacity!==null&&Math.abs(stillReturn.opacity-MENU_MAP_OPACITY)<=0.001);
   await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);
   check('rotation keeps finite camera',(await state(page)).box!.split(/\s+/).every(v=>Number.isFinite(Number(v))));
   await page.click('#menu-play');await page.waitForSelector('#play-menu:not([hidden])');
   check('the map never paints over the Play submenu',await page.evaluate(()=>getComputedStyle(document.getElementById('online-world-screen')!).display==='none'));
   await page.click('#play-back');await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');
  }
  // Whole discovered coast in the actual panel crop, on Chromium AND WebKit.
  if(['phone','small','tablet','desktop'].includes(name)){
   if(await page.locator('#online-world-screen').evaluate(e=>(e as HTMLElement).hidden))await page.click('#menu-world');
   await page.waitForSelector('#online-world-screen:not([hidden])');
   await page.evaluate(()=>{
    const p=document.getElementById('online-world-grid')!.getBoundingClientRect();
    for(let i=0;i<32;i++)document.querySelector('.world-map-svg')!.dispatchEvent(new WheelEvent('wheel',{deltaY:100,clientX:p.x+p.width/2,clientY:p.y+p.height/2,bubbles:true,cancelable:true}));
   });
   await page.waitForFunction(()=>!document.getElementById('online-world-grid')!.classList.contains('moving'));
   const fit=await page.evaluate(()=>{
    const p=document.getElementById('online-world-grid')!.getBoundingClientRect();
    const cells=[...document.querySelectorAll('.world-hex')].map(e=>e.getBoundingClientRect());
    return cells.length>0&&cells.every(r=>r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1);
   });
   check(`${name}: maximum zoom reveals the entire discovered coast inside the actual panel`,fit);
  }
  await context.close();
 }
 if(!process.env.BASELINE_ROOT){
  for(const scenario of [{name:'cached-offline',cached:true,fail:true},{name:'uncached-offline',fail:true},{name:'slow',delay:1600},{name:'anonymous',anonymous:true},{name:'auth-unavailable',anonymous:true,failAuth:true},{name:'empty',empty:true},{name:'cached-empty',empty:true,cached:true},{name:'stale-camera',cached:true,wideCache:true,delay:1600},{name:'bootstrap',delayCode:1600},{name:'inflight-claim'}]){
   if(process.env.LIVING_CASE&&process.env.LIVING_CASE!==scenario.name)continue;
   const context=await browser.newContext({viewport:{width:390,height:844}});await playedBefore(context);const page=await context.newPage();await boot(page,scenario);
   check(`${scenario.name}: menu stays immediately usable`,await page.locator('#menu-world').isEnabled());
   if((!('empty' in scenario)||!scenario.empty)&&(!scenario.fail||scenario.cached))await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');
   if(scenario.fail&&!scenario.cached)check('failure never fabricates territory',await page.locator('.world-map-svg').count()===0);
   if('wideCache' in scenario&&scenario.wideCache){
    await page.waitForFunction(()=>!document.querySelector('.world-hex[data-cell-id="100,0"]'));
    check('fresh coast clamps an obsolete remembered camera without a blank map',await page.evaluate(()=>{
     const r=document.querySelector('.world-map-svg')!.getBoundingClientRect();
     return [...document.querySelectorAll('.world-hex')].some(e=>{const b=e.getBoundingClientRect();return b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom;});
    }));
   }
   await page.screenshot({path:`${shots}/${scenario.name}.png`});
   await page.click('#menu-world');await page.waitForTimeout(300);
   if(process.env.LIVING_DEBUG){console.log('DEBUG after opening',scenario.name,await state(page),await page.evaluate(()=>{
    const s=document.getElementById('online-world-screen')!,b=document.getElementById('online-world-back')!;return {hidden:s.hidden,inert:s.inert,visibility:getComputedStyle(b).visibility,menu:document.getElementById('menu')!.hidden};
   }));await page.screenshot({path:`${shots}/debug-open.png`});}
   await page.click('#online-world-back');await page.waitForTimeout(150);
   check(`${scenario.name}: navigation remains recoverable`,await page.locator('#menu-world').isEnabled());
   if('empty' in scenario&&scenario.empty){
    await page.unroute(/\/v1\/world(\?|$)/);
    // The menu reads once at a time: shown again while the pass before still waits for the Seeds wallet, it asks for nothing new
    // (GitHub, 2026-12-30: a slow run, one event, no map for 30 s). So come back to the menu until the later map is read.
    const until=Date.now()+30_000;
    while(Date.now()<until&&await page.locator('[data-living-territory="menu"] .world-map-svg').count()===0){await page.evaluate(()=>window.dispatchEvent(new Event('futasaku:menu')));await page.waitForTimeout(500);}
    await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');
    check(`${scenario.name}: a later valid map recovers one surface`,await page.locator('.world-map-svg').count()===1);
   }
   if(scenario.name==='inflight-claim'){
    await page.waitForSelector('#menu-world-tiles:not([hidden])');
    const countBefore=Number((await page.locator('#menu-world-tiles-value').textContent())!.replace(/\D/g,''));
    await page.click('#menu-world');await page.waitForTimeout(250);
    let release!:()=>void,reached!:()=>void;
    const pending=new Promise<void>(r=>{reached=r;}),gate=new Promise<void>(r=>{release=r;});
    await page.route('**/v1/world/claims',async route=>{reached();await gate;await route.continue();});
    await page.focus('.world-hex[data-cell-id="2,-4"]');await page.keyboard.press('Enter');
    await page.click('#online-world-selection .world-claim-button');await page.click('#online-world-selection .world-claim-button');
    await pending;
    const oldRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/v1/world');
    await page.click('#online-world-back');await oldRead;await page.waitForTimeout(150);
    release();
    await page.waitForFunction(()=>document.querySelector('.world-hex[data-cell-id="2,-4"]')?.classList.contains('mine'),undefined,{timeout:5000});
    check('a claim completing after Back updates the living menu',true);
    await page.waitForFunction(n=>Number(document.getElementById('menu-world-tiles-value')!.textContent!.replace(/\D/g,''))===n+1,countBefore,{timeout:5000});
    check('late mutation also refreshes the menu read-outs',true);
   }
   await context.close();
  }
 }
 if(!process.env.BASELINE_ROOT){
  for(const kind of ['one','scattered','fresh'] as const){
   if(process.env.LIVING_CASE)continue;
   const player=await guest();await store.adminAdjustSeeds({playerId:player.player.id,delta:1000,reason:'e2e',actorId:'e2e',requestId:`fund-${kind}`,now:Date.now()});await store.acknowledgeInvitation(player.player.id);
   const payload=await(await fetch(`${base}/v1/world`)).json();
   const free=payload.world.cells.filter((c:any)=>!payload.world.claims.some((v:any)=>v.cellId===c.id));
   const claims=kind==='fresh'?[]:kind==='one'?[free[0]]:[free[0],free[free.length-1]];
   for(const [i,c] of claims.entries())await store.claim(player.player.id,c.id,`${kind}-${i}`,Date.now());
   const context=await browser.newContext({viewport:{width:390,height:844}});await playedBefore(context);const page=await context.newPage();
   await boot(page,{rawIdentity:JSON.stringify({token:player.token,playerId:player.player.id,kind:player.player.kind})});
   await page.waitForSelector('[data-living-territory="menu"] .world-map-svg');await page.waitForTimeout(200);
   check(`${kind}: current ownership drawn honestly`,await page.locator('.world-hex.mine').count()===claims.length);
   if(claims.length)check(`${kind}: at least one actual holding is visible`,await page.evaluate(()=>{
    const r=document.querySelector('.world-map-svg')!.getBoundingClientRect();return [...document.querySelectorAll('.world-hex.mine')].some(e=>{const b=e.getBoundingClientRect();return b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom;});
   }));
   await page.screenshot({path:`${shots}/${kind}-holdings.png`});await context.close();
  }
  check(`no uncaught browser errors${browserErrors.length?': '+browserErrors.join(' | '):''}`,browserErrors.length===0);
 }
 console.log(`PASS ${checks} living Territory checks`);
 }catch(error){
 const detail=error instanceof Error?error.message:String(error);
 if(process.env.GITHUB_ACTIONS)console.error(`::error title=Living Territory browser failure::${detail.replace(/%/g,'%25').replace(/\r/g,'%0D').replace(/\n/g,'%0A')}`);
 if(activePage)await (activePage as Page).screenshot({path:`${shots}/failure.png`}).catch(()=>undefined);
 throw error;
}finally{await browser.close();await web.close();api.closeAllConnections();await new Promise<void>(r=>api.close(()=>r()));}
