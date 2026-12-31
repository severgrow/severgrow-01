/** Real browser + real account router; only Supabase mail/token delivery is faked. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium, webkit } from 'playwright-core';
import { preview } from 'vite';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { SCREEN_GROW } from '../src/ui/screen-grow.js';
import { RECORDER, arrivalOver, centre, settledBox, stillPoint, takeGrows } from './helpers/grow-recorder.js';
import { createHttpServer } from '../../server/src/http.js';
import { MatchService } from '../../server/src/service.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import { createAccountsRouter, MemoryIdentityLinkStore, supabaseAuthProvider } from '../../server/src/accounts/accounts.js';
import { buildPage } from './helpers/build-page.js';

const port = (server: ReturnType<typeof createServer>) => (server.address() as AddressInfo).port;
let mailRequests=0, enabled=true, loseExchange=false, googleOn=false;
const consumed=new Set<string>();
const tokens = new Map<string,string>();
let holdExchange=false, releaseExchange:(()=>void)|null=null, reachedExchange:(()=>void)|null=null;
const mail = createServer((req,res)=>{
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'apikey,authorization,content-type','content-type':'application/json'};
  const reply=(status:number,body:unknown)=>{res.writeHead(status,headers);res.end(JSON.stringify(body));};
  if(req.method==='OPTIONS')return reply(200,{});
  const path=new URL(req.url!,'http://local').pathname;
  if(path==='/auth/v1/settings')return reply(200,{external:{email:true,google:googleOn}});
  if(path==='/auth/v1/user'){
    const email=tokens.get((req.headers.authorization??'').replace('Bearer ',''));
    return email?reply(200,{id:email,email,email_confirmed_at:new Date().toISOString(),app_metadata:{providers:['email']}}):reply(401,{});
  }
  if(path.startsWith('/auth/v1/admin/users/'))return reply(200,{});
  if(path==='/auth/v1/logout')return reply(200,{});
  let body=''; req.on('data',chunk=>body+=String(chunk));req.on('end',()=>{
    const data=JSON.parse(body||'{}') as {email?:string;token?:string};
    if(path==='/auth/v1/otp'){consumed.delete(data.email!);mailRequests++;return reply(200,{});}
    if(path==='/auth/v1/verify'){
      if(data.token!=='12345678'||consumed.has(data.email!))return reply(403,{message:'Invalid or expired'});
      consumed.add(data.email!);
      const token=`verified-${randomUUID()}`;tokens.set(token,data.email!);return reply(200,{access_token:token});
    }
    return reply(404,{});
  });
});
await new Promise<void>(r=>mail.listen(0,'127.0.0.1',r));
const supabase=`http://127.0.0.1:${port(mail)}`;
const storage=new MemoryStorage(),service=new MatchService({storage,config:{...DEFAULT_SERVER_CONFIG,corsOrigins:['*']}});
const links=new MemoryIdentityLinkStore((p,k,n)=>storage.revokeTokensOfPlayer(p,k,n));
const router=createAccountsRouter({storage,links,emailEnabled:true,auth:supabaseAuthProvider({url:supabase,anonKey:'local',serviceRoleKey:'sb_secret_local'}),authenticate:t=>service.authenticate(t),now:Date.now});
const api=createHttpServer({service,config:{...DEFAULT_SERVER_CONFIG,corsOrigins:['*']},live:async(req,path)=>{
  if(path==='/v1/auth/methods'&&!enabled)return {status:404,body:{}};
  const result=await router(req,path);
  if(path==='/v1/auth/email'&&holdExchange){holdExchange=false;await new Promise<void>(resolve=>{releaseExchange=resolve;reachedExchange?.();});}
  if(path==='/v1/auth/email'&&loseExchange){loseExchange=false;return {status:503,body:{code:'INTERNAL'}};}
  return result;
}});
await new Promise<void>(r=>api.listen(0,'127.0.0.1',r));
const apiBase=`http://127.0.0.1:${port(api)}`;
await buildPage({ CHANNEL:'futa05',VITE_DUEL_API_URL:apiBase,VITE_SUPABASE_URL:supabase,VITE_SUPABASE_ANON_KEY:'local',VITE_ACCOUNTS:'on' });
const server=await preview({configFile:'web/vite.config.ts',preview:{host:'127.0.0.1',port:0},logLevel:'silent'});
const origin=`http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
const browser=process.env.ACCOUNTS_WEBKIT==='1'
  ? await webkit.launch()
  : await chromium.launch({executablePath:process.env.PW_CHROMIUM??'/usr/bin/chromium',args:['--no-sandbox']});
let checks=0;const check=(name:string,condition:unknown)=>{assert(condition,name);console.log(`PASS ${name}`);checks++;};
const guest=await service.createGuest(),friend=await service.createGuest();
const match=await service.createMatch(await service.authenticate(guest.token));
await service.joinMatch(await service.authenticate(friend.token),match.match.inviteCode);
try {
  const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  await context.addInitScript(({guest})=>{
    if(!localStorage.getItem('futa05:severgrow.duel.identity.v1')) localStorage.setItem('futa05:severgrow.duel.identity.v1',JSON.stringify({token:guest.token,playerId:guest.player.id,displayName:guest.player.displayName,kind:'guest'}));
  },{guest});
  // THE FIRST OPENING EVER, WITH NO CONNECTION (2026-12-31, seen on the Android emulator): SIGN IN stood on the
  // menu, then went for the whole visit and the keys jumped. Nobody had said no; nobody had answered.
  {
    const dark=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
    let reachable=false;
    for(const base of [apiBase,supabase])await dark.route(`${base}/**`,(r)=>reachable?r.continue():r.abort('internetdisconnected'));
    const p=await dark.newPage();p.setDefaultTimeout(15000);await p.goto(origin);
    await p.waitForSelector('#menu-login:not([hidden])');await p.waitForTimeout(1500);
    const at=()=>p.evaluate(()=>{const k=document.getElementById('menu-login')!,r=k.getBoundingClientRect();return{seen:!k.hidden&&r.width>0,text:k.textContent};});
    const before=await at();
    check(`opened for the first time with no connection, SIGN IN stays on the menu (${JSON.stringify(before)})`,before.seen&&before.text==='SIGN IN');
    await p.locator('#menu-login').tap();await p.waitForSelector('.acct-toast:not([hidden])');
    const said=await p.locator('.acct-toast').innerText();
    check(`a press says why nothing opens (${said})`,/offline|did not answer/i.test(said)&&(await at()).seen);
    reachable=true;await p.locator('#menu-login').tap();
    check('with the connection back, the next press opens sign-in',await p.waitForSelector('#acct-email:not([hidden])').then(()=>true,()=>false));
    const again=await dark.newPage();reachable=false;await again.goto(origin);await again.waitForSelector('#menu-login:not([hidden])');reachable=true;
    await again.evaluate(()=>window.dispatchEvent(new Event('online')));
    check('and the connection coming back is noticed without a press',await again.waitForSelector('#menu-login[data-owned="1"]').then(()=>true,()=>false));
    await dark.close();
  }
  await context.addInitScript(RECORDER);
  const page=await context.newPage();page.setDefaultTimeout(15000);await page.goto(origin);await page.waitForSelector('#menu-login[data-owned="1"]');
  // THE BACKDROP FADES WITH THE SHEET (0.9 polish, 2026-12-04): opening and closing the sign-in sheet
  // fades its dark backdrop instead of switching it in one frame; it is hidden once the fade ends.
  // Driven from inside the page so the timing does not depend on round trips.
  const backdrop=await page.evaluate(`(async()=>{const wait=(ms)=>new Promise((d)=>setTimeout(d,ms));
    document.getElementById('menu-login').click();
    const panel=document.getElementById('acct-email');const scrim=panel&&panel.previousElementSibling;
    if(!scrim||!scrim.classList.contains('acct-scrim'))return{error:'no backdrop beside the sheet'};
    const opening={hidden:scrim.hidden,fading:scrim.getAnimations().length>0};
    await wait(500);const open={hidden:scrim.hidden,opacity:+getComputedStyle(scrim).opacity};
    panel.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    const closing={hidden:scrim.hidden,fading:scrim.getAnimations().length>0};
    await wait(500);return{opening,open,closing,closed:scrim.hidden,panelClosed:panel.hidden};})()`) as {error?:string;opening:{hidden:boolean;fading:boolean};open:{hidden:boolean;opacity:number};closing:{hidden:boolean;fading:boolean};closed:boolean;panelClosed:boolean};
  const fadesIn=!backdrop.error&&!backdrop.opening.hidden&&backdrop.opening.fading&&!backdrop.open.hidden&&backdrop.open.opacity===1;
  const fadesOut=!backdrop.error&&!backdrop.closing.hidden&&backdrop.closing.fading&&backdrop.closed&&backdrop.panelClosed;
  check(`the sign-in backdrop fades in with the sheet${fadesIn?'':` ${JSON.stringify(backdrop)}`}`,fadesIn);
  check(`…and fades out with it, then hides${fadesOut?'':` ${JSON.stringify(backdrop)}`}`,fadesOut);
  // THE SIGN-IN SHEET GROWS OUT OF THE KEY THAT OPENED IT, AND FOLDS BACK INTO IT (ui/key-grow.ts).
  // Measured here because this is the suite where a signed-out press opens a sheet; it is also the
  // case arithmetic alone gets wrong: the sheet is centred with its own transform. Where it grows
  // from is read out of the game's own animation (helpers/grow-recorder.ts).
  {
    await page.waitForTimeout(400);await takeGrows(page);
    const key=centre(await settledBox(page,'#menu-login'));
    await page.locator('#menu-login').tap();await page.waitForSelector('#acct-email:not([hidden])');
    const arrived=(await takeGrows(page)).filter((g)=>g.entering&&g.id==='acct-email');
    const at=arrived.length===1?stillPoint(arrived[0]!):null;
    const from=at?`scale ${at.scale.toFixed(4)}; key ${key.x.toFixed(1)}, ${key.y.toFixed(1)}; still point ${at.x.toFixed(1)}, ${at.y.toFixed(1)}`:`${arrived.length} grow(s)`;
    check(`the sign-in sheet grows once, at ${SCREEN_GROW} of its size, out of the SIGN IN key (${from})`,
      !!at&&arrived[0]!.mark==='1'&&Math.abs(at.scale-SCREEN_GROW)<0.003&&Math.hypot(at.x-key.x,at.y-key.y)<=1.5);
    await arrivalOver(page,'#acct-email');await page.waitForTimeout(60);
    await page.touchscreen.tap(8,8); // a press beside the sheet closes it
    await page.waitForSelector('#acct-email',{state:'hidden'});
    const left=(await takeGrows(page)).filter((g)=>!g.entering&&g.id==='acct-email');
    const to=left.length===1?stillPoint(left[0]!):null;
    check(`…and folds back into the same key (${to?`still point ${to.x.toFixed(1)}, ${to.y.toFixed(1)}`:`${left.length} fold(s)`})`,
      !!to&&Math.hypot(to.x-key.x,to.y-key.y)<=1.5);
    await page.waitForTimeout(120);
    const after=await page.evaluate(()=>{const el=document.getElementById('acct-email')!;return{mark:el.dataset.grow??null,origin:el.style.transformOrigin,anims:el.getAnimations().length,inert:el.hasAttribute('inert')};});
    check(`closed, nothing of the grow is left on the sheet (${JSON.stringify(after)})`,after.mark===null&&after.origin===''&&after.anims===0&&!after.inert);
  }
  await page.click('#menu-login');await page.waitForSelector('#acct-email:not([hidden])');
  check('email-only project exposes account creation without Google',await page.locator('#acct-email').isVisible()&&!(await page.locator('[data-acct="email-google"]').isVisible()));
  await page.fill('#acct-email-address','test@example.com');await page.click('[data-acct="email-submit"]');await page.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  check('code requested once',mailRequests===1);
  mkdirSync('/tmp/account-polish-shots',{recursive:true});
  await page.screenshot({path:'/tmp/account-polish-shots/email-code-phone-ready.png'});
  await page.click('#acct-email button:has-text("Resend code")');check('rapid resend blocked',mailRequests===1);
  await page.fill('#acct-email-code','99999999');await page.click('[data-acct="email-submit"]');await page.waitForSelector('#acct-email .acct-status[data-tone="bad"]');
  check('bad code preserves address and draft',await page.inputValue('#acct-email-address')==='test@example.com'&&await page.inputValue('#acct-email-code')==='99999999');
  mkdirSync('/tmp/account-polish-shots',{recursive:true});
  await page.screenshot({path:'/tmp/account-polish-shots/email-code-phone.png'});
  const fit=await page.locator('#acct-email').boundingBox();check('phone panel stays inside screen',fit&&fit.x>=0&&fit.y>=0&&fit.x+fit.width<=393&&fit.y+fit.height<=852);
  await page.evaluate(()=>{
    (window as any).__savedViewport=window.visualViewport;
    Object.defineProperty(window,'visualViewport',{configurable:true,value:{height:340,offsetTop:80}});
    window.dispatchEvent(new Event('resize'));
  });
  const keyboard=await page.locator('#acct-email').boundingBox();
  check('email sheet fits the visible viewport above a phone keyboard',keyboard&&keyboard.y>=80&&keyboard.y+keyboard.height<=420);
  check('the code remains a native autofill field',await page.locator('#acct-email-code').getAttribute('autocomplete')==='one-time-code');
  await page.evaluate(()=>{Object.defineProperty(window,'visualViewport',{configurable:true,value:(window as any).__savedViewport});window.dispatchEvent(new Event('resize'));});
  await page.fill('#acct-email-code','12345678');loseExchange=true;
  await page.click('[data-acct="email-submit"]');await page.waitForSelector('#acct-email .acct-status[data-tone="bad"]');
  check('failed server exchange remains retryable',await page.inputValue('#acct-email-code')==='12345678');
  await page.click('[data-acct="email-submit"]');await page.waitForSelector('#acct-nickname:not([hidden])');
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('severgrow.duel.identity.v1')!) as {playerId:string;kind:string;token:string});
  const signed=await read();check('guest upgraded in place after retry',signed.playerId===guest.player.id&&signed.kind==='account');
  check('existing match preserved',(await service.listMyMatches(await service.authenticate(signed.token))).some(m=>m.matchId===match.match.matchId));
  check('no duplicate identity after lost response',links.rows.length===1);
  await page.fill('#acct-nickname input','Fern');await page.click('[data-acct="nickname-save"]');await page.waitForSelector('#acct-nickname',{state:'hidden'});
  await context.close();
  const second=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true});
  await second.goto(origin);await second.waitForSelector('#menu-login[data-owned="1"]');await second.click('#menu-login');await second.fill('#acct-email-address','test@example.com');await second.click('[data-acct="email-submit"]');await second.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  const narrow=await second.locator('#acct-email').boundingBox();
  check('320px panel stays inside the viewport',narrow&&narrow.x>=0&&narrow.x+narrow.width<=320&&narrow.y>=0&&narrow.y+narrow.height<=568);
  check('text fields do not trigger iOS focus zoom',await second.locator('#acct-email-code').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16));
  await second.screenshot({path:'/tmp/account-polish-shots/email-code-320.png'});
  await second.fill('#acct-email-code','12345678');await second.click('[data-acct="email-submit"]');
  await second.waitForFunction(()=>document.querySelector('#menu-login')?.textContent?.includes('Fern'));
  const recovered=await second.evaluate(()=>JSON.parse(localStorage.getItem('severgrow.duel.identity.v1')!) as {playerId:string});
  check('second phone recovers same account and nickname',recovered.playerId===guest.player.id);
  check('returning account is not asked for nickname again',!(await second.locator('#acct-nickname').isVisible()));
  enabled=false;await second.reload();await second.waitForSelector('#menu-login[data-owned="1"]');
  check('existing account remains manageable when new email sign-ins are disabled',await second.locator('#menu-login').isVisible()&&(await second.locator('#menu-login').textContent())?.includes('Fern'));
  enabled=true;await second.close();
  const fresh=await browser.newPage({viewport:{width:393,height:852}});
  await fresh.goto(origin);await fresh.waitForSelector('#menu-login[data-owned="1"]');await fresh.click('#menu-login');
  await fresh.fill('#acct-email-address','new@example.com');await fresh.click('[data-acct="email-submit"]');
  await fresh.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');await fresh.fill('#acct-email-code','１２３４ ５６７８');
  loseExchange=true;await fresh.click('[data-acct="email-submit"]');await fresh.waitForSelector('#acct-email .acct-status[data-tone="bad"]');
  await fresh.click('[data-acct="email-submit"]');await fresh.waitForSelector('#acct-nickname:not([hidden])');
  check('first signup without a guest still gets its nickname after a lost response',await fresh.locator('#acct-nickname').isVisible());
  const freshPlayer = () => fresh.evaluate(() => {
    const raw = localStorage.getItem('severgrow.duel.identity.v1');
    return raw ? JSON.parse(raw) as { playerId: string; kind: string } : null;
  });
  const pendingPlayer = await freshPlayer();
  await fresh.click('[data-acct="nickname-guest"]');
  await fresh.waitForSelector('#acct-nickname', { state: 'hidden' });
  check('leaving nickname setup after email returns to guest play', (await freshPlayer())?.kind !== 'account');
  await fresh.click('#menu-settings');
  await fresh.click('[data-acct="settings-email"]');
  await fresh.fill('#acct-email-address', 'new@example.com');
  await fresh.click('[data-acct="email-submit"]');
  await fresh.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  await fresh.fill('#acct-email-code', '12345678');
  await fresh.click('[data-acct="email-submit"]');
  await fresh.waitForSelector('#acct-nickname:not([hidden])');
  check('email sign-in resumes nickname setup on the same account', !!pendingPlayer && (await freshPlayer())?.playerId === pendingPlayer.playerId);
  await fresh.fill('#acct-nickname input', 'Maple');
  await fresh.click('[data-acct="nickname-save"]');
  await fresh.waitForSelector('#acct-nickname', { state: 'hidden' });
  await fresh.waitForSelector('#sheet-settings:not([hidden])');
  check('saving the name returns to Settings', (await fresh.locator('#acct-settings').innerText()).includes('Maple'));
  await fresh.close();
  const typo=await browser.newPage();await typo.goto(origin);await typo.waitForSelector('#menu-login[data-owned="1"]');await typo.click('#menu-login');
  const mailsBefore=mailRequests;
  await typo.fill('#acct-email-address','typo@example.com');await typo.click('[data-acct="email-submit"]');await typo.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  await typo.click('#acct-email button:has-text("Use another email")');await typo.fill('#acct-email-address','correct@example.com');await typo.click('[data-acct="email-submit"]');
  await typo.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  check('correcting an email typo does not inherit another address cooldown',mailRequests===mailsBefore+2);
  await typo.click('#acct-email button:has-text("Use another email")');await typo.fill('#acct-email-address','typo@example.com');await typo.click('[data-acct="email-submit"]');
  await typo.waitForSelector('#acct-email .acct-status[data-tone="bad"]');
  check('switching addresses cannot reset their individual resend cooldown',mailRequests===mailsBefore+2);
  await typo.close();
  const dismiss=await browser.newPage();await dismiss.goto(origin);await dismiss.waitForSelector('#menu-login[data-owned="1"]');await dismiss.click('#menu-login');
  await dismiss.locator('#acct-email-address').dispatchEvent('keydown',{key:'Escape',isComposing:true,keyCode:229,bubbles:true});
  check('IME Escape keeps the account form open',await dismiss.locator('#acct-email').isVisible());
  await dismiss.fill('#acct-email-address','dismiss@example.com');await dismiss.click('[data-acct="email-submit"]');await dismiss.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');
  await dismiss.fill('#acct-email-code','12345678');holdExchange=true;
  const reached=new Promise<void>(resolve=>{reachedExchange=resolve;});
  // "Cannot reload or switch": no new document loads and this one survives. A same-address history
  // step is allowed: since the phone's Back closes sheets (owner, 2026-12-04), closing the sheet
  // drops its Back guard with one same-document step, which Playwright also reports as navigated.
  let reloads=0;dismiss.on('load',()=>{reloads++;});
  await dismiss.evaluate(()=>{(window as Window&{__sameDocument?:boolean}).__sameDocument=true;});
  await dismiss.click('[data-acct="email-submit"]');await reached;
  check('Close stays usable while sign-in is pending',!(await dismiss.locator('[data-acct="email-close"]').isDisabled()));
  await dismiss.click('[data-acct="email-close"]');await dismiss.waitForSelector('#acct-email',{state:'hidden'});
  releaseExchange!();await dismiss.waitForTimeout(400);
  check('a dismissed sign-in cannot reload or switch this device',reloads===0&&await dismiss.evaluate(()=>(window as Window&{__sameDocument?:boolean}).__sameDocument===true&&location.pathname==='/'&&localStorage.getItem('futasaku.account.v1')===null));
  await dismiss.close();
  // FROM INSIDE THE FIRST GAME (owner, 2026-12-31: "player who has an account isn't forced to do levels 1-3 ... just
  // isn't logged in"). A new device's PLAY starts game 1 at once; SIGN IN is under the corner mark there, and the
  // account's own level (12 here) takes the player out of the lesson to PLAY, with their name in the same place.
  {
    const known=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    // (the new start is /test/'s: the same page is answered there)
    await known.route(`${origin}/test/**`,(r)=>r.continue({url:r.request().url().replace('/test/','/')}));
    await known.route('**/v1/players/me/campaign',async(r)=>{const res=await r.fetch();const headers={...res.headers()};delete headers['content-length'];await r.fulfill({status:200,headers:{...headers,'content-type':'application/json','access-control-allow-origin':'*'},body:JSON.stringify({campaign:{highestLevel:12}})});});
    const door=await known.newPage();const seen:string[]=[];door.on('request',(r)=>{if(/campaign/.test(r.url()))seen.push(r.url());});
    await door.goto(`${origin}/test/`);await door.waitForSelector('#menu-login[data-owned="1"]');
    check('the main menu has its own SIGN IN and none in the corner',!(await door.locator('#corner-account').isVisible()));
    await door.click('#menu-play');await door.waitForFunction(()=>document.documentElement.dataset.first!==undefined);
    const corner=door.locator('#corner-account');await corner.waitFor();
    check('game 1 offers SIGN IN under the corner mark',(await corner.innerText()).trim()==='SIGN IN');
    const [markBox,keyBox]=[(await door.locator('#hud-brand').boundingBox())!,(await corner.boundingBox())!];
    check(`…a full target, its right edge on the mark's (${JSON.stringify(keyBox)})`,keyBox.height>=44&&keyBox.width>=44&&Math.abs(keyBox.x+keyBox.width-markBox.x-markBox.width)<=1);
    await corner.tap();await door.waitForSelector('#acct-email:not([hidden])');
    await door.fill('#acct-email-address','known@example.com');await door.click('[data-acct="email-submit"]');
    await door.waitForSelector('#acct-email-code:not([hidden]):not(:disabled)');await door.fill('#acct-email-code','12345678');await door.click('[data-acct="email-submit"]');
    await door.waitForSelector('#acct-nickname:not([hidden])');await door.fill('#acct-nickname input','Fern');await door.click('[data-acct="nickname-save"]');
    await door.waitForSelector('#play-menu:not([hidden])').catch(()=>{throw new Error(`still in game 1; asked ${JSON.stringify(seen)}`);});
    check('signed in, the lesson lets go and PLAY offers the account\'s own level',/13/.test(await door.locator('#menu-campaign').innerText()));
    await door.waitForFunction(()=>document.querySelector('#corner-account')?.textContent==='Fern');
    check('…with the player\'s name under the mark',await corner.isVisible());
    await door.screenshot({path:'/tmp/account-polish-shots/corner-name.png'});
    await corner.tap();await door.waitForSelector('#sheet-profile:not([hidden])');
    check('the name opens the profile',true);
    await known.close();
  }
  googleOn=true;
  const desktop=await browser.newPage({viewport:{width:1280,height:800}});
  await desktop.goto(origin);await desktop.waitForSelector('#menu-login[data-owned="1"]');await desktop.click('#menu-login');
  check('Google remains an alternative next to email',await desktop.locator('[data-acct="email-google"]').isVisible());
  await desktop.screenshot({path:'/tmp/account-polish-shots/email-desktop.png'});
  await desktop.keyboard.press('Escape');await desktop.waitForSelector('#acct-email',{state:'hidden'});
  check('Escape closes and restores keyboard focus',await desktop.locator('#menu-login').evaluate(e=>e===document.activeElement));
  await desktop.close();
  // INSIDE THE APPS (owner 2026-12-14): Google is on for the website, yet an iPhone or Android app
  // shell offers the email code only, and never invites itself onto the Home Screen.
  const shell=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  // A string, not a function: the test runner's compiled functions call a helper the page lacks.
  await shell.addInitScript("window.Capacitor={isNativePlatform:function(){return true},getPlatform:function(){return 'ios'}};");
  const inApp=await shell.newPage();await inApp.goto(origin);await inApp.waitForSelector('#menu-login[data-owned="1"]');await inApp.click('#menu-login');
  check('in the app: sign-in is the email code, with no Google button',await inApp.locator('#acct-email').isVisible()&&!(await inApp.locator('[data-acct="email-google"]').isVisible())&&(await inApp.locator('.acct-google:visible').count())===0);
  await inApp.keyboard.press('Escape');await inApp.waitForSelector('#acct-email',{state:'hidden'});
  await inApp.click('#menu-settings');
  check('in the app: Settings offers email, not Google',await inApp.locator('[data-acct="settings-email"]').isVisible().catch(()=>false)&&!(await inApp.locator('[data-acct="settings-google"]').isVisible()));
  await shell.close();googleOn=false;
  enabled=false;const old=await browser.newPage();await old.goto(origin);
  await old.waitForFunction(()=>document.querySelector('#menu-login')?.getAttribute('data-owned')==='1');
  check('old server hides unavailable email option',!(await old.locator('#menu-login').isVisible()));
  await old.close();console.log(`${checks} email browser checks passed`);
} finally {
  await browser.close();await server.close();await new Promise<void>(r=>api.close(()=>r()));await new Promise<void>(r=>mail.close(()=>r()));
}
