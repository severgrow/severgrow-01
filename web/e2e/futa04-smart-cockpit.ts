/** Current Futasaku 0.4 cockpit: real game actions, geometry and visual states. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import type { Page } from 'playwright-core';
import { hexDistance, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import { desktopInstrument } from '../src/logic/layout.js';
import type { State, Tile } from '../../src/engine/index.js';
import { hexCenter } from './drawing.js';
import { positionSave } from './position.js';
import { assertDistChannel } from './helpers/dist-channel.js';
import { contextKind, pressContext } from './helpers/context-key.js';
import { hueDistance, hueOf, outerGlow, peakColour, peakGlow, reachOf } from './helpers/card-light.js';

// The page is served on a FREE port (helpers/preview-port.ts) so this suite can run in two
// worktrees at once without fighting over a hardcoded number.
const served = process.env.FUTA04_URL ? null : await servePreview(4198, { logLevel: 'silent' });
const BASE = process.env.FUTA04_URL ?? served!.url;
const server = served?.server ?? null;
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath:process.env.PW_CHROMIUM } : {}), args:['--no-sandbox'] });
const dir = '/tmp/futasaku-smart-cockpit'; mkdirSync(dir,{recursive:true});
let checks = 0;
const check = (value:unknown,label:string) => { assert(value,label); checks++; };
/** The hand card's painted light plus its opacity. The ink is no longer read: the hand is lit in one
    house amber for every card (owner, 2026-11-15), so `--suit` cannot affect the glow any more. */
const handLight = (page:Page,selector:string) => page.locator(selector).first().evaluate(el => {
  const style=getComputedStyle(el);
  return { shadow:style.boxShadow, suit:style.getPropertyValue('--suit').trim(), opacity:Number(style.opacity) };
});
const waitPhase = (page:Page,value:string) => page.waitForFunction(want => (window as any).__severgrow?.state().phase===want && !(window as any).__severgrow.busy(),value);
/** Wait for any running opacity TRANSITIONS on the matching nodes to land (the hand fades between
    steps on --dur-quick). Only transitions are awaited: the hand's own breath is an infinite CSS
    animation and must not block. */
const settleOpacity = (page:Page,selector:string) => page.evaluate(want => {
  const transitions = [...document.querySelectorAll(want)].flatMap(el => el.getAnimations()
    .filter(animation => (animation as CSSTransition).transitionProperty === 'opacity'));
  return Promise.all(transitions.map(animation => animation.finished));
}, selector).catch(() => undefined);
const near=(a:number,b:number)=>Math.abs(a-b)<.7;
const rects = (page:Page) => page.evaluate(() => {
  const r = (id:string) => document.getElementById(id)!.getBoundingClientRect();
  const panel=r('smart-panel'), led=r('smart-led'), context=r('smart-context');
  const undo=r('tool-undo'), tips=r('futa04-help-button'), sort=r('hand-sort');
  const piles=['deck','discard'].map(id=>({ pile:r(id), card:document.querySelector(`#${id} .pile-card`)!.getBoundingClientRect(), count:r(`${id}-count`) }));
  return { panel,led,context,undo,tips,sort,piles,box:r('futa04-box') };
});
const aligned = (r:Awaited<ReturnType<typeof rects>>,label:string) => {
  const [width,height] = label.split(' ')[0]!.split('x').map(Number) as [number,number];
  // THE DESKTOP INSTRUMENT (2026-12-16): on laptops, desktops and a sideways iPad the cockpit grows
  // with the screen (logic/layout.ts desktopInstrument), no longer in one step at 1500 px. Phones
  // and the portrait iPad keep the 44 px cockpit exactly.
  const quad = !(width > height && height <= 560) && width >= 1000 && height >= 650;
  const size = quad ? desktopInstrument({ w:width, h:height }).control : 44;
  // Small phones since 2027-01-01 (owner: "I'd rather make the buttons, display and discard piles a bit smaller to fit the
  // bloom icon in middle. but also margins on sides could be micro"): the keys close up; each keeps 44px to press.
  const between = width <= 345 ? 0 : width <= 374 ? 2 : 4;
  check(near(r.led.y,r.context.y)&&near(r.undo.y,r.tips.y)&&near(r.tips.y,r.sort.y),`${label}: exactly two aligned rows`);
  // OWNER CHANGED THE ROW (2026-12-31 and 2027-01-01): the bulb on the outer edge, undo beside it, both under the display;
  // the sorting key under the round key.
  const [low,high] = [r.undo,r.tips].sort((a,b)=>a.x-b.x) as [DOMRect,DOMRect];
  check(near(r.led.width,low.width+high.width+(high.x-low.right))&&near(r.context.width,r.undo.width),`${label}: LED spans two buttons`);
  check(near(r.led.width,2*size+between)&&near(r.led.height,size)&&near(r.context.width,size)&&near(r.context.height,size),`${label}: supplied shells fit their responsive coded footprints`);
  check([r.context,r.undo,r.tips,r.sort].every(b=>b.width>=44&&b.height>=44),`${label}: four 44px targets`);
  // Right hand (default): tools on the left, piles on the right, the bulb on the outer left. Left hand: the mirror.
  const leftHand = / left\b/.test(label);
  check(leftHand ? r.tips.x>r.undo.x && r.undo.x>r.sort.x && r.piles[1]!.pile.right<r.panel.left : r.tips.x<r.undo.x && r.undo.x<r.sort.x && r.piles[0]!.pile.x>r.panel.right,
    `${label}: ${leftHand?'piles left, tools right, bulb outer right':'piles right, tools left, bulb outer left'}`);
  check(near(r.context.x,r.sort.x)&&near(r.led.x,low.x)&&near(r.led.right,high.right),`${label}: fixed three-column grid`);
  check(r.piles.every(({card,count})=>near(card.x+card.width/2,count.x+count.width/2)),`${label}: meters centred under visible top cards`);
  check(r.panel.left>=r.box.left-1&&r.panel.right<=r.box.right+1,`${label}: panel remains inside cockpit`);
};

try {
  for (const [width,height,side] of [[360,640,'right'],[390,664,'right'],[390,664,'left'],[390,844,'right'],[430,932,'right'],[768,1024,'right'],[1280,800,'right'],[1440,900,'right'],[1600,980,'right'],[1920,1080,'right'],[390,844,'left']] as const) {
    const name=`${width}x${height} ${side}`, mobile=width<600;
    console.log('ITERATION', name);
    const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
    const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(which => {
      (window as any).__name=(fn:unknown)=>fn;
      localStorage.setItem('main2:severgrow-thumb',JSON.stringify({side:which}));
      localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true}));
    },side);
    await page.goto(`${BASE}?seed=2`); await page.waitForSelector('#deck.ready');
    await assertDistChannel(page);   // loud if the served dist was built for another channel
    await page.waitForFunction(()=>document.getElementById('smart-panel') && document.querySelector('#hand .card'));
    // DRAW! holds ~1.2s under Reduce Motion, then score rests until the 4s idle re-prompt.
    await page.waitForFunction(()=>document.getElementById('smart-led-text')?.textContent?.trim()==='0:0',undefined,{timeout:4000});
    await page.locator('#futa04-box > .piles').evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    let start=await rects(page); aligned(start,`${name} Draw`);
    // OWNER, 2026-11-20: "during DRAW the piles size up — make them size up a tiny bit more, like 8%
    // more, so it's even more tappable and obvious. unless it doesn't leave margin from the optional
    // bloom button in middle — can't overlayer it". So the drawn face must be measurably bigger
    // (58px was the old 1.16 swell) AND the cockpit must still reserve its margin to the middle
    // control column, where the Bloom button is laid out once the Draw is over. Draw's own travel
    // toward the hand is removed from the measurement: the reservation is what the next step
    // inherits, and the travel only ever happens into an empty middle.
    const drawn=await page.evaluate(()=>{
      const box=document.querySelector<HTMLElement>('#futa04-box')!;
      const style=getComputedStyle(box);
      const cols=style.gridTemplateColumns.split(' ').map(parseFloat);
      const gap=parseFloat(style.columnGap)||0;
      const pad=parseFloat(style.paddingLeft)||0;
      // (both are sums of other sizes now: read as the width they come to)
      const px=(name:string)=>{const ruler=box.appendChild(document.createElement('i'));ruler.style.cssText=`position:absolute;visibility:hidden;width:var(${name})`;const w=ruler.getBoundingClientRect().width;ruler.remove();return w;};
      const boxPiles=px('--box-piles'), pile=px('--box-pile');
      const frame=box.getBoundingClientRect();
      const piles=box.querySelector<HTMLElement>(':scope > .piles')!;
      const shift=parseFloat(getComputedStyle(piles).getPropertyValue('--futa04-draw-shift'))||0;
      const faces=[...document.querySelectorAll<HTMLElement>('#futa04-box .pile-card')].map(el=>el.getBoundingClientRect());
      const first=faces[0]!;
      const pilesLeft=Math.min(...faces.map(face=>face.left))-shift;
      const pilesRight=Math.max(...faces.map(face=>face.right))-shift;
      // The piles sit either side of the middle track depending on the hand (col 3 for a right
      // hand, col 1 for the mirrored one), so the reservation is the gap on the piles' own side.
      const middleLeft=cols.length===3?frame.left+pad+cols[0]!+gap:null;
      const middleRight=cols.length===3?middleLeft!+cols[1]!:null;
      return { pile, faceW:first.width, faceH:first.height,
        // Both readings of the same reservation: the slot's own arithmetic, and the measured pile.
        slotClearance:boxPiles-pile-18+6-first.width,
        rectClearance:middleRight===null?null:Math.max(pilesLeft-middleRight,middleLeft!-pilesRight),
        tappable:[...document.querySelectorAll<HTMLElement>('#futa04-box > .piles > .pile')].every(el=>{
          const r=el.getBoundingClientRect();
          return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.pile')===el;
        }) };
    });
    // (a small phone's piles are smaller since 2027-01-01, see `between`: they swell by as much)
    const swell = width < 375 ? { w:1.24*drawn.pile, h:1.24*1.42*drawn.pile } : { w:62, h:88 };
    check(drawn.faceW>=swell.w&&drawn.faceH>=swell.h,`${name}: Draw swells each pile 8% bigger than the old 58x82 swell (${drawn.faceW.toFixed(2)}x${drawn.faceH.toFixed(2)})`);
    // On a small phone the middle is given to the Bloom icon, which comes after the draw: the swell may lean into it while it is empty.
    check((width<375||drawn.slotClearance>=8)&&(drawn.rectClearance??0)>=8,
      `${name}: the drawn pile keeps its 8px margin to the middle control column (${drawn.slotClearance.toFixed(2)}px reserved, ${drawn.rectClearance?.toFixed(2)}px measured)`);
    check(drawn.tappable,`${name}: each drawn pile owns its own centre as a tap target`);
    check(await page.locator('#smart-led-text').innerText()==='0:0',`${name}: score rests in the LED during Draw`);
    check(await page.locator('#smart-led-cells').evaluate(el => (el as HTMLCanvasElement).width > 0),`${name}: phase text uses real LED cells`);
    const materials=await page.evaluate(()=>['hand-sort','deck-count','smart-led'].map(id=>getComputedStyle(document.getElementById(id)!,'::before').backgroundImage));
    check(materials[0]!.includes('button-frame-supplied.webp')&&materials[1]!.includes('counter-frame-supplied.webp')&&materials[2]!.includes('display-frame-supplied.webp'),`${name}: each coded control uses the supplied frame art`);
    check(await page.locator('#smart-led-cells').evaluate(el=>el.getBoundingClientRect().height)>=26,`${name}: LED uses full-height glyphs and scales up on large desktop`);
    check(await page.locator('#smart-led').evaluate(el=>getComputedStyle(el,'::before').backgroundSize)==='contain',`${name}: supplied display art keeps its proportions`);
    check(await page.locator('#deck-count').evaluate(el=>getComputedStyle(el,'::before').backgroundSize)==='contain',`${name}: supplied counter art keeps its proportions`);
    check(!await page.locator('#step-cue').isVisible(),`${name}: routine board prompt removed`);
    // OWNER CHANGED THE RULE (2026-12-31, "Build bulb and two keys"): with nothing to do the round key is not there (was: "?").
    check(await contextKind(page)===''&&!await page.locator('#smart-context').isVisible(),`${name}: no round key during Draw`);
    check(await page.locator('#tool-undo').isDisabled(),`${name}: Undo visible but unavailable at start`);
    check(await page.locator('#discard.futa04-bloom-draw').count()===0,`${name}: ordinary discard has no combo cue`);
    check(await page.locator('#discard .gd-fx').evaluate(el=>getComputedStyle(el).display)==='none',`${name}: no extra discard draw rectangle`);
    check(await page.locator('#deck .gd-fx').evaluate(el=>getComputedStyle(el).display)==='none',`${name}: no draw halo behind the deck`);
    await page.screenshot({path:`${dir}/${width}x${height}-${side}-draw.png`});
    const x=start.piles[0]!.pile.x;
    for(let i=0;i<4;i++) {
      await page.locator('#hand-sort').click();
      // Observe the settled card reorder rather than guessing a delay under a loaded CI runner.
      await page.locator('#hand').evaluate(el => Promise.all(el.getAnimations({ subtree: true })
        .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().iterations ?? Infinity))
        .map(animation => animation.finished)));
      const now=await rects(page);aligned(now,`${name} sort ${i+1}`);
      check(Math.abs(now.piles[0]!.pile.x-x)<1&&Math.abs(now.piles[1]!.pile.x-start.piles[1]!.pile.x)<1,`${name}: sorting keeps both piles anchored`);
    }
    // The sign's words are written down from BEFORE the draw, so the Grow check below reads what
    // happened instead of racing it. Measured 2026-12-14: GROW! lights 20-180 ms after the draw and
    // holds 1.2 s, the score rests for 2.2 s, then the idle re-prompt says GROW! again. The old
    // check waited for the score and then read it a second time: on a slow CI runner the wait could
    // see the score left over from Draw, or the second read could land on the re-prompt (CI, once).
    await page.evaluate(() => {
      const el = document.getElementById('smart-led-text')!;
      const seen: string[] = [el.textContent?.trim() ?? '']; (window as any).__ledSeen = seen;
      new MutationObserver(() => { const now = el.textContent?.trim() ?? ''; if (seen[seen.length - 1] !== now) seen.push(now); })
        .observe(el, { childList: true, characterData: true, subtree: true });
    });
    await page.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(page,'ACT');
    await page.locator('#futa04-box > .piles').evaluate(element=>Promise.all(element.getAnimations().map(animation=>animation.finished)));
    const grow=await rects(page);aligned(grow,`${name} Grow`);
    if(mobile && width/height>=.53) {
      const map=await page.evaluate(()=>{
        const cells=[...document.querySelectorAll<SVGPathElement>('#board-wrap .l-base path.hex')].map(el=>el.getBoundingClientRect());
        return {left:Math.min(...cells.map(r=>r.left)),right:Math.max(...cells.map(r=>r.right)),top:Math.min(...cells.map(r=>r.top)),bottom:Math.max(...cells.map(r=>r.bottom))};
      });
      const controlLeft=Math.min(grow.piles[0]!.pile.left,grow.piles[1]!.pile.left,grow.panel.left);
      const controlRight=Math.max(grow.piles[0]!.pile.right,grow.piles[1]!.pile.right,grow.panel.right);
      // (the controls of a small phone keep a 4px margin since 2027-01-01, two less than a board as tall as its room can reach)
      const apart = width < 375 ? 9 : 7;
      check(Math.abs(map.left-controlLeft)<apart&&Math.abs(map.right-controlRight)<apart,`${name}: map and cockpit controls share outer margins (${JSON.stringify({map,controlLeft,controlRight})})`);
      check(map.top>=-1&&map.bottom<=grow.panel.top+15,`${name}: enlarged map stays between header and controls`);
    }
    check(await page.locator('#deck-count,#discard-count').evaluateAll(nodes=>nodes.every(node=>{
      const style=getComputedStyle(node);return style.width==='34px'&&style.height==='18px';
    })),`${name}: counter shells keep the 34×18px coded footprint through Draw transitions`);
    // Asks for MORE than the old pair of reads: the step word must have shown, and the score must
    // have come back after it, inside the same four seconds.
    const restedAfterWord = () => { const seen = (window as any).__ledSeen as string[]; const word = seen.findIndex(value => value !== '0:0'); return word >= 0 && seen.indexOf('0:0', word) > word; };
    const ledRested = await page.waitForFunction(restedAfterWord,undefined,{timeout:4000}).then(()=>true,()=>false);
    check(ledRested,`${name}: score rests in the LED during Grow (${JSON.stringify(await page.evaluate(()=>(window as any).__ledSeen))})`);
    if (mobile && height >= 800) {
      // Owner, 2026-11-11: smaller side margins — the camera frames the board's DRAWN rim, so on a tall
      // phone the map reaches within a few px of both screen edges.
      const rim = await page.evaluate(() => { const r = document.querySelector('#board .planet-turn-line')?.getBoundingClientRect(); return r ? { l: r.left, r: innerWidth - r.right } : null; });
      if (rim) check(rim.l <= 8 && rim.r <= 8 && rim.l >= 0 && rim.r >= 0, `${name}: the map fills the width (${JSON.stringify(rim)})`);
    }
    // OWNER'S CARD-LIGHT RULE (2026-11-14): "the colors of cards when its time to tap them should be
    // more intense - and then dropping a lot when its time to throw". The tappable hand is lit in
    // ONE colour — the cockpit's near-white `--fa-light`; the same hand in Throw keeps a whisper.
    // Two later corrections from the owner, both in here: "shouldnt be so colorful ... just amber
    // classic glow" (it was mixed from each card's --suit) and "the glow is too intense now - make
    // it less intense and closer to white". So: one token, near-white, and a gentler peak.
    const LIGHT: readonly [number, number, number] = [0xf2, 0xed, 0xe0];
    // (a plainly playable card: the coached one wears its own cream halo, and by number it can be the first of the hand)
    const growLight=await handLight(page,'#hand .card.playable:not(.coach-glow):not(.dim)');
    const growPeak=peakGlow(growLight.shadow), growReach=reachOf(growLight.shadow);
    // OWNER, 2026-12-23 ("the light on cards is great, but maybe too strong?"): the lamp over the hand shows it
    // already, so the glow is a third quieter than it was (.5 to .78 until then).
    check(growPeak>=.36&&growPeak<=.5,`${name}: tappable hand is lit but not blooming (peak ${growPeak})`);
    check(growReach>=20&&growReach<=26,`${name}: the light reaches the card's neighbourhood, not the board (reach ${growReach}px)`);
    check(outerGlow(growLight.shadow).length>=3,`${name}: the lit hand has several soft outer layers`);
    check(hueDistance(hueOf(peakColour(growLight.shadow)),hueOf(LIGHT))<=26,`${name}: the light is the shared near-white, not a suit ink (peak ${JSON.stringify(peakColour(growLight.shadow))})`);
    // A rainbow hand is the bug, so prove it is not one: every plainly playable card must peak at the
    // amber. The only exceptions are deliberate and pre-existing — a card the coach is hinting at
    // wears the cream advice halo (`.coach-glow`, which opts out of the Grow light so one card never
    // wears two glows), and a dim card is not offering a play at all.
    const plain=await page.evaluate(()=>[...document.querySelectorAll('#hand .card.playable')]
      .filter(el=>!el.classList.contains('coach-glow')&&!el.classList.contains('dim'))
      .map(el=>getComputedStyle(el).boxShadow.replace(/\s+/g,'')));
    check(plain.every(s=>s&&s!=='none'),`${name}: every plainly playable card carries the amber light`);
    check(new Set(plain).size===1,`${name}: the whole hand is lit in ONE colour, not per suit (${new Set(plain).size} distinct shadows)`);
    const suitBleed=await page.evaluate(()=>[...document.querySelectorAll('#hand .card.playable')]
      .filter(el=>{
        const suit=getComputedStyle(el).getPropertyValue('--suit').trim();
        const m=/^#([\da-f]{6})$/i.exec(suit); if(!m) return false;
        const n=Number.parseInt(m[1]!,16), rgb=[(n>>16)&255,(n>>8)&255,n&255] as const;
        const hue=(c:readonly[number,number,number])=>{const max=Math.max(...c),min=Math.min(...c);if(max===min)return -1;
          const d=max-min;const h=max===c[0]?((c[1]-c[2])/d)%6:max===c[1]?(c[2]-c[0])/d+2:(c[0]-c[1])/d+4;return (h*60+360)%360;};
        const mine=hue(rgb);
        const shadows=[...el.ownerDocument.defaultView!.getComputedStyle(el).boxShadow.matchAll(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/g)]
          .map(x=>[Math.round(+x[1]!*255),Math.round(+x[2]!*255),Math.round(+x[3]!*255)] as const);
        return shadows.some(c=>{const h=hue(c);if(h<0)return false;const d=Math.abs(h-mine);return Math.min(d,360-d)<=20;});
      }).length);
    check(suitBleed===0,`${name}: no card is lit in its own suit ink (${suitBleed} card(s) still match --suit)`);
    check(await contextKind(page)==='skip',`${name}: Skip is the context key's one action in Grow`);
    await page.screenshot({path:`${dir}/${width}x${height}-${side}-grow.png`});
    await pressContext(page,'skip'); await waitPhase(page,'DISCARD');
    aligned(await rects(page),`${name} Throw`);
    // Read the value the wait actually observed. The old pair (a `waitForFunction`, then a second
    // independent `innerText()` read) raced: the LED can roll again between the two, so on a loaded
    // CI runner at 1920x1080 it reported a value it had just seen settle. Asserting the observed
    // value is stricter, not looser — a never-settling LED now fails here instead of throwing an
    // opaque timeout.
    const ledThrow = await page.waitForFunction(() => {
      const text = document.getElementById('smart-led-text')?.textContent?.trim() ?? '';
      return text === '0:0' ? text : false;
    }, undefined, { timeout: 8_000 }).then((h) => h.jsonValue()).catch(() => null);
    check(ledThrow === '0:0', `${name}: score rests in the LED during Throw (${JSON.stringify(ledThrow)})`);
    check(!await page.locator('#smart-led-cells').evaluate(el=>el.classList.contains('scrolling')),`${name}: short Throw message remains stationary`);
    // The step change animates the cards' opacity (--dur-quick); read it only once those transitions
    // have landed, or a loaded runner can sample a half-faded card and call the design wrong.
    await settleOpacity(page,'#hand .card');
    const throwLight=await handLight(page,'#hand .card:not(.futa04-throw-picked)');
    const throwPeak=peakGlow(throwLight.shadow), throwReach=reachOf(throwLight.shadow);
    // Throw stays quieter than Grow while the red halo identifies discard.
    const throwRatio=throwPeak/growPeak;
    // OWNER, 2026-11-15: "during throw ... make the colors less intense by 20%", which took the peak
    // from .36 to .29. The band's top is .34 so the previous .36 fails it, and its floor .28 keeps a
    // real light (the old .12 whisper still fails). Same shape, same reach.
    check(throwPeak>=.28&&throwPeak<=.34,`${name}: the throwing hand has a softer glow (peak ${throwPeak})`);
    check(Math.abs(throwReach-growReach)<=1,`${name}: the throw glow keeps Grow's reach (${throwReach} vs ${growReach}px)`);
    check(outerGlow(throwLight.shadow).length>=3,`${name}: the throw glow keeps Grow's three soft layers (${outerGlow(throwLight.shadow).length})`);
    check(throwRatio>=.4&&throwRatio<=.75,`${name}: Throw is still measurably quieter than Grow (${throwRatio.toFixed(2)}x)`);
    const throwColour = peakColour(throwLight.shadow);
    check(hueDistance(hueOf(throwColour), hueOf([255, 107, 74])) <= 12 && throwColour[0] > throwColour[1] * 1.5,
      `${name}: the Throw hand glows red (${JSON.stringify(throwColour)})`);
    // OWNER, 2026-11-15: "opacity is too low on all - increase by 12% and keep it like that
    // everywhere". .82 x 1.12 = .92, and the arrow is asserted both ways: the old .86 fails the
    // floor, and full opacity fails the ceiling (the hand still recedes a little while throwing).
    // OWNER RULE CHANGE (2026-11-17: "increase the hand cards opacity by 8% in all scenarios"): .92 + .08
    // = 1, so the hand is fully solid while throwing; the floor still catches the old lower values.
    check(throwLight.opacity>=.99,`${name}: the hand is fully solid while throwing (${throwLight.opacity})`);
    // OWNER, 2026-11-15: "use the same on draw pile during draw and on discard pile during throw".
    // The Throw pile's light must be that same near-white, not the old red ember.
    const discardLight=await page.evaluate(()=>{const h=document.querySelector('#futa04-box #discard .gd-halo');return h?getComputedStyle(h).boxShadow:'';});
    check(!!discardLight&&discardLight!=='none',`${name}: the Throw pile is lit as the throw target`);
    check(hueDistance(hueOf(peakColour(discardLight)),hueOf(LIGHT))<=26,`${name}: the Throw pile keeps its near-white target light (peak ${JSON.stringify(peakColour(discardLight))})`);
    check(await contextKind(page)===''&&!await page.locator('#smart-context').isVisible(),`${name}: no round key when throwing`);
    await page.screenshot({path:`${dir}/${width}x${height}-${side}-throw.png`});
    check(errors.length===0,`${name}: no browser errors: ${errors.join(' | ')}`);
    await page.close();
  }
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await page.goto(`${BASE}?seed=3`);await page.waitForSelector('#deck.ready');
  await page.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click());await waitPhase(page,'ACT');
  check(await page.locator('#smart-bloom-selector button').count()===1,'Bloom: one distinct recipe, independent of placement routes');
  check(await page.locator('#smart-bloom-button .futa04-combination .futa04-mini-card').count()===3,'Bloom: cockpit shows symbolic recipe cards');
  await page.locator('#smart-bloom-button').click();
  check(!await page.locator('#smart-bloom-selector').isVisible(),'Bloom: single recipe selects on one tap');
  const bloomView=viewFor(await page.evaluate(()=>(window as any).__severgrow.state()),0);
  const restingScore=`${bloomView.score}:${bloomView.opponentScore}`;
  await page.waitForFunction(expected=>document.getElementById('smart-led-text')?.textContent?.trim()===expected,restingScore,{timeout:6000});
  check(await page.locator('#smart-led-text').innerText()===restingScore,'Bloom: display returns to its resting score');
  await page.screenshot({path:`${dir}/390x844-bloom.png`});
  const beforeBloom = await page.evaluate(() => (window as any).__severgrow.state());
  const cards = [6,43,61];
  const bloomAction = legalActions(viewFor(beforeBloom,0)).find(action => action.t === 'Bloom' && action.cards.join(',') === cards.join(',') && hexDistance(action.hexes[0]!,action.hexes.at(-1)!)>1);
  check(!!bloomAction && bloomAction.t === 'Bloom','Bloom: selected set has a legal board route');
  if (bloomAction?.t === 'Bloom') {
    // Recipe pick leaves an empty shape + lit starts; player plants the first tile, then endpoint.
    check(await page.locator('#board .target.kind-bloom').count()>=1,'Bloom: recipe pick lights legal starts without pre-planting');
    check(await page.locator('#board .l-draw .ghost-tile').count()===0,'Bloom: no ghost tile until the player places one');
    for (const coord of [bloomAction.hexes[0]!,bloomAction.hexes.at(-1)!]) {
      const point = await hexCenter(page,`${coord.q},${coord.r}`);
      await page.touchscreen.tap(point.x,point.y);
    }
    await page.waitForFunction(previous => (window as any).__severgrow.state().history.length > previous && !(window as any).__severgrow.busy(),beforeBloom.history.length);
    check(await page.locator('#tool-undo').isEnabled(),'Bloom: endpoint shortcut commits and Undo is available');
    await page.locator('#tool-undo').click();
    await page.waitForFunction(previous => (window as any).__severgrow.state().history.length === previous && !(window as any).__severgrow.busy(),beforeBloom.history.length);
    check(await page.locator('#smart-bloom').isVisible(),'Bloom: Undo restores the available recipe');
    await page.evaluate(action=>(window as any).__severgrow.playFor(action,0),bloomAction);
    await page.waitForFunction(()=>/^\+\d+$/.test(document.querySelector('#smart-led-text')?.textContent??''));
    check(await page.locator('#smart-led').getAttribute('data-mode')==='green','LED: completed Bloom shows an actual green tile gain');
    await page.waitForFunction(()=>document.querySelector('#smart-led')?.getAttribute('data-mode')==='score');
    check(/^\d+:\d+$/.test(await page.locator('#smart-led-text').innerText()),'LED: result returns to live score');
  }
  // A real Bloom result owns the sign until its event → score sequence finishes.
  await page.waitForTimeout(2600);
  const longLed = 'THIS IS A LONG MESSAGE TO TEST THE MECHANICAL LED WINDOW';
  await page.evaluate(message=>{const banner=document.getElementById('banner')!;banner.textContent=message;},longLed);
  await page.waitForFunction(()=>document.querySelector('#smart-led-text')?.textContent?.startsWith('THIS IS A LONG'));
  check(await page.locator('#smart-led-cells').evaluate(el=>(el as HTMLCanvasElement).width/(window.devicePixelRatio||1)<76),'LED: reduced motion uses readable full-size static shorthand');
  check((await page.locator('#smart-led-cells').evaluate(el=>getComputedStyle(el).animationName))==='none','LED: reduced motion keeps long text still');
  await page.evaluate(()=>{document.documentElement.classList.remove('reduce-motion');window.dispatchEvent(new Event('resize'));});
  // `setText` clears `.scrolling` synchronously and re-adds it a frame later, and any repaint of the
  // strip (the reduce-motion flip does one) opens that one-frame gap again. Reading the class, the
  // canvas width and the computed animation in separate round trips could land in the gap and see
  // `animation-name: none` on a strip that was scrolling — the flake on ddc4d87, which passed on the
  // next commit. A flash message also only owns the sign for 2.2 s, so re-publish the long line to
  // start a fresh window, then wait for the REAL condition (long copy, a scrolling strip, full-width
  // cells) and assert the ONE frame that satisfied it. The animation assertion is unchanged.
  await page.evaluate(message=>{document.getElementById('banner')!.textContent=message;},longLed);
  const marquee = await page.waitForFunction(()=>{
    const cells=document.querySelector<HTMLCanvasElement>('#smart-led-cells');
    const text=document.querySelector('#smart-led-text')?.textContent??'';
    if(!cells||!text.startsWith('THIS IS A LONG')) return false;
    const width=cells.width/(window.devicePixelRatio||1);
    if(!cells.classList.contains('scrolling')||!(width>400)) return false;
    return {animation:getComputedStyle(cells).animationName,width};
  },undefined,{timeout:6000}).then(handle=>handle.jsonValue() as Promise<{animation:string;width:number}>);
  check(marquee.width>400,'LED: long copy uses full-width cells and repeated marquee');
  check(marquee.animation==='smart-led-scroll','LED: long text scrolls with motion enabled');
  await page.close();
  const discard=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await discard.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await discard.goto(`${BASE}?seed=14`); await discard.waitForSelector('#discard.ready');
  check(await discard.locator('#discard.futa04-bloom-draw').count()===1,'Draw: discard card creates a new Bloom combination');
  check(await discard.locator('#discard .gd-fx').evaluate(el=>getComputedStyle(el).display)==='none','Draw: old discard rectangle is removed');
  check((await discard.locator('#discard .pile-top').evaluate(el=>getComputedStyle(el).transform))!=='none','Draw: combo-relevant top card lifts within its own pile');
  await discard.screenshot({path:`${dir}/390x844-combo-discard.png`});
  await discard.close();
  const wells=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await wells.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await wells.goto(`${BASE}?seed=2`); await wells.waitForSelector('#deck.ready');
  await wells.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(wells,'ACT');
  await wells.locator('#hand .card.playable').first().click();
  const target=wells.locator('#board .target.kind-grow').first(); await target.waitFor();
  await wells.waitForTimeout(450); // placement entrance may replace overlay paths once
  check(await wells.locator('#board .receptive-well').count()===await wells.locator('#board .target.kind-grow').count(),'Grow: only legal empty targets receive wells');
  check(await wells.locator('#board .target.kind-grow').evaluateAll(nodes=>nodes.every(node=>!node.getAttribute('d')?.includes('Q'))),'Grow: every legal well uses the same straight hex geometry');
  const resting=Number(await target.evaluate(el=>getComputedStyle(el).fillOpacity));
  const key=await target.getAttribute('data-key');
  const point=await hexCenter(wells,key!);
  await target.evaluate((el,position)=>el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:position.x,clientY:position.y,pointerType:'touch'})),point);
  await wells.waitForTimeout(220);
  const awake=Number(await target.evaluate(el=>getComputedStyle(el).fillOpacity));
  const proximity=await target.evaluate(el=>el.style.getPropertyValue('--near'));
  check(awake>resting,`Grow: proximity strengthens the same receptive-well treatment (${resting} → ${awake}; near ${proximity})`);
  await wells.screenshot({path:`${dir}/390x844-legal-wells.png`});
  await wells.close();
  const branch=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await branch.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await branch.goto(`${BASE}?seed=4`); await branch.waitForSelector('#deck.ready');
  await branch.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(branch,'ACT');
  check(await branch.locator('#smart-bloom-selector button').count()>1,'Bloom: multiple recipes are listed separately');
  check(await branch.locator('#smart-bloom-button').evaluate(el=>getComputedStyle(el).backgroundImage)==='none','Bloom: centre recipe has no hardware frame');
  check(await branch.locator('#smart-bloom-button .futa04-mini-card').first().evaluate(el=>el.getBoundingClientRect().width)>=21,'Bloom: centre recipe is readable at phone scale');
  check(await branch.locator('#smart-bloom-button').evaluate(el=>{
    const rank=(node:Element)=>Math.max(...[...node.querySelectorAll('.c-num')].map(n=>Number(n.textContent)||0));
    return rank(el)===Math.max(...[...document.querySelectorAll('#smart-bloom-selector button')].map(rank));
  }),'Bloom: centre shows a recipe containing the highest card rank');
  await branch.locator('#smart-bloom-button').click();
  check(await branch.locator('#smart-bloom-selector').isVisible(),'Bloom: compact recipe drawer opens');
  const bloomDrawer = () => branch.evaluate(() => {
    const node=document.querySelector<HTMLElement>('#smart-bloom-selector')!;
    const drawer=node.getBoundingClientRect();
    const cockpit=document.querySelector<HTMLElement>('#futa04-box')!.getBoundingClientRect();
    return {left:drawer.left,right:drawer.right,width:drawer.width,cockpitLeft:cockpit.left,cockpitRight:cockpit.right,cockpitWidth:cockpit.width,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth};
  });
  const few=await bloomDrawer();
  check(few.width<few.cockpitWidth-12+0.5,'Bloom: a short recipe list hugs its recipe cards instead of filling the cockpit');
  check(Math.abs((few.left+few.right)/2-(few.cockpitLeft+few.cockpitRight)/2)<1.5,'Bloom: the hugging drawer stays centred in the cockpit');
  check(few.left>=few.cockpitLeft-1 && few.right<=few.cockpitRight+1,'Bloom: the hugging drawer stays inside the cockpit margins');
  // A crowded list grows upwards, in rows.
  await branch.locator('#smart-bloom-selector').evaluate(el=>{ for(let i=0;i<12;i++){const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.dataset.temp='1';b.textContent='×';el.append(b);} });
  const many=await bloomDrawer();
  check(many.width<=many.cockpitWidth-12+1.5,'Bloom: a crowded recipe list never outgrows the cockpit');
  // OWNER, 2026-12-22 ("covers the bloom combinations"): the list used to be one row that ran off the
  // side and scrolled. It now stands in rows: nothing is ever cut off sideways.
  check(many.scrollWidth<=many.clientWidth+1,'Bloom: a crowded recipe list stands in rows, nothing cut off at the side');
  check(many.left>=many.cockpitLeft-1 && many.right<=many.cockpitRight+1,'Bloom: a crowded drawer stays inside the cockpit margins');
  await branch.locator('#smart-bloom-selector [data-temp]').evaluateAll(nodes=>nodes.forEach(node=>node.remove()));
  check(await branch.locator('#smart-bloom-selector button').evaluateAll(buttons=>buttons.every(button=>getComputedStyle(button).borderWidth==='0px' && getComputedStyle(button).backgroundColor==='rgba(0, 0, 0, 0)')),'Bloom: recipes have no individual boxes');
  await branch.screenshot({path:`${dir}/390x844-bloom-selector.png`});
  await branch.keyboard.press('Escape');
  check(!await branch.locator('#smart-bloom-selector').isVisible(),'Bloom: Escape closes the recipe drawer');
  await branch.locator('#smart-bloom-button').click();
  await branch.locator('#smart-bloom-selector button[aria-label*="Dew 7"]').click();
  check(await branch.locator('#board .target.kind-bloom').count()>0,
    'Bloom: legal placement hexes use the same green flat-hex well as Strengthen');
  check(await branch.locator('#board .target.kind-bloom').evaluateAll(nodes=>nodes.every(node=>!node.getAttribute('d')?.includes('Q'))),
    'Bloom: placement wells keep straight, consistent hex geometry');
  const first=await hexCenter(branch,'-3,0'); await branch.touchscreen.tap(first.x,first.y);
  // ONE ACTION, ONE TAP (owner, 2026-12-22, replaces the small menu these lines used to open): the shape is
  // cleared first, then the Bloom is put back. It is reversed by tapping the card it should start with.
  check(await contextKind(branch)==='clear','Bloom: with a tile painted, the key clears it');
  await pressContext(branch,'clear');
  check(await branch.locator('#moves .draw-clear').count()===0,'Bloom: one tap clears');
  check(await contextKind(branch)==='cancel','Bloom: with nothing painted, the key puts the Bloom back');
  check(await branch.locator('#smart-selector').count()===0 && await branch.locator('#smart-context').getAttribute('aria-haspopup')===null,'Context: no menu behind the key');
  await branch.close();
  // The hexes being painted use the same flat hex and green ink as a legal well; each one pops
  // in as it joins the shape, and the ones already painted are never re-mounted (no flicker).
  const painted=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await painted.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:false})); });
  await painted.goto(`${BASE}?seed=4`); await painted.waitForSelector('#deck.ready');
  await painted.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(painted,'ACT');
  const kind=await painted.locator('#moves [data-kind^="bloom-"]').first().getAttribute('data-kind');
  check(!!kind,'Bloom: a Bloom recipe is offered while painting');
  await painted.evaluate(k=>(window as any).__severgrow.pickKind(k),kind);
  // Recipe pick lights starts only — player places the first painted hex.
  await painted.locator('#board .target.kind-bloom').first().waitFor();
  check(await painted.locator('#board .l-draw .ghost-tile').count()===0,'Bloom: recipe pick does not pre-plant a ghost');
  const startKey=await painted.locator('#board .target.kind-bloom').first().getAttribute('data-key');
  check(!!startKey,'Bloom: recipe pick lights a legal start');
  const startPt=await hexCenter(painted,startKey!);
  await painted.touchscreen.tap(startPt.x,startPt.y);
  await painted.waitForFunction(()=>document.querySelector('#board .l-draw .ghost-tile'));
  await painted.locator('#board .l-draw .ghost').first().evaluate(el=>el.setAttribute('data-probe','first'));
  const drawn=await painted.locator('#board .l-draw .ghost-tile').first().getAttribute('d');
  // After the first tile is planted, wells are the *next* hexes — compare flat geometry + ink family.
  const well=await painted.locator('#board .l-over .target.kind-bloom').first().getAttribute('d');
  check(!!drawn && !/[QqCcAa]/.test(drawn),'Bloom: the painted hex uses the same straight hex geometry as a legal well');
  check(!!well && drawn!.replace(/[-\d.]+/g,'0')===well.replace(/[-\d.]+/g,'0'),'Bloom: the painted hex matches a legal well exactly');
  const ink=await painted.evaluate(()=>{ const t=document.querySelector('#board .l-draw .ghost-tile')!; const cs=getComputedStyle(t); return `${cs.fill}|${cs.stroke}|${cs.strokeWidth}`; });
  const wellInk=await painted.evaluate(()=>{ const t=document.querySelector('#board .l-over .target.kind-bloom')!; const cs=getComputedStyle(t); return `${cs.fill}|${cs.stroke}|${cs.strokeWidth}`; });
  check(ink===wellInk,`Bloom: the painted hex uses the same green ink as a legal well (${ink} vs ${wellInk})`);
  check(await painted.locator('#board .l-draw .ghost-tile').first().evaluate(el=>getComputedStyle(el).animationName)==='none','Bloom: the painted hex keeps its ink steady (no legacy breathe)');
  check(await painted.locator('#board .l-draw .ghost').first().evaluate(el=>getComputedStyle(el).animationName)==='draw-hex-pop','Bloom: each painted hex pops in as it joins the shape');
  // Drag onward from the planted tile and prove the first hex was kept, not re-mounted.
  const from=await hexCenter(painted,startKey!);
  await painted.mouse.move(from.x,from.y);
  await painted.mouse.down();
  const growKey=await painted.locator(`#board .target.kind-bloom:not([data-key="${startKey}"])`).first().getAttribute('data-key');
  if(growKey){ const to=await hexCenter(painted,growKey); await painted.mouse.move(to.x,to.y,{steps:5}); await painted.waitForTimeout(120); }
  check(await painted.locator('#board .l-draw .ghost[data-probe="first"]').count()===1,'Bloom: a painted hex is kept as the shape grows (no flicker)');
  await painted.mouse.up();
  await painted.close();
  // Every overlay, badge, spotlight and glow must use the flat grid too (Futa04 paints flat
  // tiles), so nothing wears the wobbly organic silhouette next to a flat tile or legal well.
  const layers=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await layers.addInitScript(save=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.save.v7',save); localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); },(()=>{
    const g=newGame(2001); const board:Record<string,Tile|null>={...g.board};
    const put=(k:string,t:Tile)=>{board[k]=t;};
    put('-2,2',{owner:0,strength:0,root:true}); put('-2,1',{owner:0,strength:1}); put('-2,0',{owner:0,strength:2}); put('-2,-1',{owner:0,strength:3});
    put('2,-2',{owner:1,strength:0,root:true}); put('1,-1',{owner:1,strength:2}); put('0,0',{owner:1,strength:3}); put('-1,0',{owner:1,strength:4});
    put('-2,3',{owner:0,strength:9});
    const terrain={...g.terrain}; for(const k of ['-2,2','-2,1','-2,0','-2,-1','-2,3','2,-2','1,-1','0,0','-1,0'])terrain[k]='normal';
    const state:State={...g,board,terrain,phase:'ACT',actor:0,turnPlayer:0};
    return positionSave({state});
  })());
  await layers.goto(BASE);
  // Boot first: the fixture click must land after main.ts has bound the control, or CI's slower
  // runner clicks a button that is not wired yet.
  await layers.waitForFunction(() => (window as any).__severgrow?.ready?.() === true, undefined, { timeout: 20000 });
  // Owner decision (2026-10-19): the product main menu has NO Continue. This suite seeds a
  // classic save only as a fixture for the overlay-geometry checks, so it invokes the hidden
  // legacy control directly — it is not asserting that a player can reach it.
  await layers.evaluate(() => (document.getElementById('menu-continue') as HTMLButtonElement | null)?.click());
  await layers.waitForFunction(()=>document.getElementById('board')?.querySelector('.hex') && !(window as any).__severgrow.busy());
  await layers.waitForTimeout(700);
  const overlay=await layers.evaluate(()=>{
    const all=[...document.querySelectorAll('#board .badge path,#board .target,#board .l-draw .ghost-tile,#board defs clipPath path,#board .l-dim path,#board .focus')].map(el=>el.getAttribute('d')||'');
    return { total:all.length, curved:all.filter(d=>/[QqCcAa]/.test(d)) };
  });
  check(overlay.total>0,`Overlays: the crafted position draws at least one overlay (${overlay.total})`);
  check(overlay.curved.length===0,`Overlays: badges, targets, spotlights and clips all use the flat grid (curved: ${overlay.curved.length})`);
  // The ring round the number went with the owner's word on outlines (2026-12-31, "look too cheap 2d"): the number stands alone.
  check(await layers.locator('#board .badge .badge-text').count()>=1&&await layers.locator('#board .badge-ring').count()===0,'Overlays: the weak link says its number, with no ring round it');
  await layers.close();
  const skipBloom=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await skipBloom.addInitScript(()=>localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})));
  await skipBloom.goto(`${BASE}?seed=3`); await skipBloom.waitForSelector('#deck.ready');
  await skipBloom.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(skipBloom,'ACT');
  check(await skipBloom.evaluate(()=>(window as any).__severgrow.playFor({t:'Sprout',card:9,coord:{q:-3,r:2}},0)),'Grow: setup move succeeds');
  await skipBloom.waitForFunction(()=>!(window as any).__severgrow.busy());
  check(await skipBloom.locator('#smart-bloom').isVisible(),'Grow: Bloom remains optional after Sprout');
  // skip? ends optional Bloom (context slot mirrors the Skip control); then pick + tap the pile.
  await pressContext(skipBloom,'skip');
  check(await skipBloom.evaluate(()=>(window as any).__severgrow.state().phase==='DISCARD'),'Bloom skip: skip? enters Throw');
  const throwCard=await skipBloom.locator('#hand [data-card]').first().getAttribute('data-card');
  await skipBloom.locator(`#hand [data-card="${throwCard}"]`).click();
  check(await skipBloom.locator(`#hand [data-card="${throwCard}"].futa04-throw-picked`).count()===1,'Bloom skip: tapped card is selected for Throw');
  await skipBloom.locator(`#hand [data-card="${throwCard}"]`).click();
  check(await skipBloom.evaluate(()=>(window as any).__severgrow.state().phase==='DISCARD'),'Bloom skip: second card tap deselects, never throws');
  await skipBloom.locator(`#hand [data-card="${throwCard}"]`).click();
  await skipBloom.locator('#discard').click();
  check(await skipBloom.evaluate(()=>(window as any).__severgrow.state().phase!=='DISCARD'),'Bloom skip: tapping the Throw pile throws the picked card');
  await skipBloom.close();
  // OWNER, 2026-11-15: "glow when time to throw should be around the hand ... and then when selected
  // the glow should be on the discard pile". One page, three states, so the HAND-OFF is measured as
  // a single relation: Grow hand > Throw hand > yielded Throw hand, and the discard halo is the
  // brightest light only while a card is picked.
  const handoff=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await handoff.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn;
    localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await handoff.goto(`${BASE}?seed=2`); await handoff.waitForSelector('#deck.ready');
  await handoff.waitForFunction(()=>document.getElementById('smart-panel')&&document.querySelector('#hand .card'));
  await handoff.locator('#deck').evaluate(el=>(el as HTMLButtonElement).click()); await waitPhase(handoff,'ACT');
  await handoff.waitForTimeout(300);
  const growHand=await handLight(handoff,'#hand .card.playable');
  const growPeakH=peakGlow(growHand.shadow);
  await pressContext(handoff,'skip'); await waitPhase(handoff,'DISCARD');
  await handoff.waitForTimeout(300);
  const idleHand=await handLight(handoff,'#hand .card:not(.futa04-throw-picked)');
  const idlePeak=peakGlow(idleHand.shadow);
  const halo=async()=>handoff.evaluate(()=>{const h=document.querySelector<HTMLElement>('#futa04-box #discard .gd-halo')!;
    const s=getComputedStyle(h);return {shadow:s.boxShadow,opacity:Number(s.opacity)};});
  const idleHalo=await halo();
  const idleHaloEff=peakGlow(idleHalo.shadow)*idleHalo.opacity;
  check(idlePeak>idleHaloEff,`Handoff: while choosing, the light is on the hand (${idlePeak} > ${idleHaloEff.toFixed(2)})`);
  // Owner rule change (2026-11-17): the shared .92 rose 8 points to 1.
  check(idleHand.opacity>=.99,`Handoff: the throwable hand is fully solid, at the shared 1 (${idleHand.opacity})`);
  await handoff.locator('#hand [data-card]').first().click();
  await handoff.waitForSelector('#hand .futa04-throw-picked'); await handoff.waitForTimeout(500);
  const pickedHand=await handLight(handoff,'#hand .futa04-throw-picked');
  const yieldedHand=await handLight(handoff,'#hand .card:not(.futa04-throw-picked)');
  const yieldedPeak=peakGlow(yieldedHand.shadow);
  const selectedHalo=await halo();
  const selectedHaloEff=peakGlow(selectedHalo.shadow)*selectedHalo.opacity;
  check(outerGlow(pickedHand.shadow).length===0,`Handoff: the picked card gives up its light (${outerGlow(pickedHand.shadow).length} lit layers)`);
  check(yieldedPeak<=.1,`Handoff: the rest of the hand yields while a card is picked (peak ${yieldedPeak})`);
  // "keep it like that everywhere": the yielded cards are as solid as the unpicked throwable hand,
  // so the yield is a light drop only — one opacity across the whole Throw hand.
  check(yieldedHand.opacity===idleHand.opacity,`Handoff: the yielded hand keeps the same opacity (${yieldedHand.opacity} vs ${idleHand.opacity})`);
  check(pickedHand.opacity===1,`Handoff: the picked card stays fully solid as it leaves (${pickedHand.opacity})`);
  check(growPeakH>idlePeak&&idlePeak>yieldedPeak,`Handoff: Grow > Throw > selected Throw (${growPeakH} > ${idlePeak} > ${yieldedPeak})`);
  const targetColour=peakColour(selectedHalo.shadow);
  check(hueDistance(hueOf(targetColour),hueOf(peakColour(idleHand.shadow)))<=12 && targetColour[0]>targetColour[1]*1.5,
    `Handoff: the selected pile uses the same red as the throwable hand (${JSON.stringify(targetColour)})`);
  check(selectedHaloEff>=.38,`Handoff: the discard halo becomes the lit target (effective ${selectedHaloEff.toFixed(2)})`);
  check(selectedHaloEff>idleHaloEff*1.5,`Handoff: selection turns the pile's light up (${idleHaloEff.toFixed(2)} -> ${selectedHaloEff.toFixed(2)})`);
  check(selectedHaloEff>yieldedPeak*4,`Handoff: the pile is the brightest light in the cockpit (${selectedHaloEff.toFixed(2)} vs hand ${yieldedPeak})`);
  await handoff.screenshot({path:`${dir}/390x844-throw-selected.png`});
  await handoff.close();
  const cameraPage=await browser.newPage({viewport:{width:1280,height:800}});
  await cameraPage.addInitScript(()=>{ (window as any).__name=(fn:unknown)=>fn; localStorage.setItem('main2:severgrow.settings.v1',JSON.stringify({sound: false, soundOn: false, soundChosenAt: 4102444800000,music:false,coach:false,autoSkip:false,reduceMotion:true})); });
  await cameraPage.goto(`${BASE}?seed=2`); await cameraPage.waitForSelector('#deck.ready');
  const board=await cameraPage.locator('#board-wrap').boundingBox();
  check(!!board,'Camera: board has a visible viewport');
  if(board) { await cameraPage.mouse.move(board.x+board.width/2,board.y+board.height/2); await cameraPage.mouse.wheel(0,-600); }
  await cameraPage.waitForFunction(()=>!(document.querySelector('.cam-whole') as HTMLButtonElement).hidden);
  check(!await cameraPage.locator('.cam-whole').isVisible(),'Camera: no extra top-screen button');
  check(await contextKind(cameraPage)==='whole','Camera: Whole map enters the context slot after manual zoom');
  await pressContext(cameraPage,'whole');
  check(await contextKind(cameraPage)==='back','Camera: Back to play replaces Whole map in the same slot');
  await pressContext(cameraPage,'back');
  check(await contextKind(cameraPage)!=='back','Camera: context action restores play framing');
  await cameraPage.close();
  console.log(`${checks} smart cockpit checks passed; screenshots: ${dir}`);
} finally { await browser.close(); if(server) await new Promise<void>(resolve=>server.httpServer.close(()=>resolve())); }
