// Two actual authenticated browser clients + the real local API/Postgres adapter.
// Realtime frames are delivered through Playwright's Supabase wire simulator; no live quota.
// CHAT_TEST_DATABASE_URL=postgres://...localhost... PW_CHROMIUM=/usr/bin/chromium npx tsx web/e2e/match-chat.ts
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { chromium, type Page, type WebSocketRoute } from 'playwright-core';
import { servePreview } from './helpers/preview-port.js';
import { openMenuEntry } from './helpers/menu-nav.js';
import { createHttpServer } from '../../server/src/http.js';
import { MatchService } from '../../server/src/service.js';
import { DEFAULT_SERVER_CONFIG } from '../../server/src/config.js';
import { MemoryStorage } from '../../server/src/storage/memory.js';
import {
  postgresStorage,
  type PgPool,
} from '../../server/src/storage/postgres.js';
import { memoryChatStore } from '../../server/src/chat/memory.js';
import { postgresChatStore } from '../../server/src/chat/postgres.js';
import { createChatRouter } from '../../server/src/chat/router.js';
import { MemoryFeedbackStore } from '../../server/src/feedback/feedback.js';
import { newId } from '../../server/src/ids.js';
import type { MatchBroadcaster } from '../../server/src/broadcast.js';
import { playedBefore } from './helpers/played-before.js';
const out = process.env.SHOTS ?? '/tmp/futasaku-chat-shots';
mkdirSync(out, { recursive: true });
let passed = 0;
const check = (label: string, value: unknown) => {
  assert.ok(value, label);
  console.log(`PASS ${label}`);
  passed++;
};
const db = process.env.CHAT_TEST_DATABASE_URL;
if (db && !['localhost', '127.0.0.1'].includes(new URL(db).hostname))
  throw new Error('Use only an isolated local database.');
const pool = db ? new Pool({ connectionString: db, max: 5 }) : null;
const storage = pool
  ? postgresStorage(pool as unknown as PgPool)
  : new MemoryStorage();
const feedback = new MemoryFeedbackStore();
const chat = pool
  ? postgresChatStore(pool as unknown as PgPool)
  : memoryChatStore(storage as MemoryStorage, feedback);
let now = Date.now();
const wires = new Map<WebSocketRoute, Set<string>>();
let opponentPresence: 'online' | 'offline' = 'online';
let joins = 0,
  connects = 0;
const joinedTopics: string[] = [];
const broadcast = (event: string): MatchBroadcaster => ({
  async publish(matchId, ping) {
    for (const [ws, topics] of wires)
      if (topics.has(`realtime:${matchId}`))
        ws.send(
          JSON.stringify({
            topic: `realtime:${matchId}`,
            event: 'broadcast',
            payload: { event, payload: ping },
          }),
        );
  },
});
const config = {
  ...DEFAULT_SERVER_CONFIG,
  corsOrigins: ['*'],
  rateLimits: {
    ...DEFAULT_SERVER_CONFIG.rateLimits,
    guestPerIpPerHour: 10000,
    createPerIpPerHour: 10000,
  },
};
const service = new MatchService({
  storage,
  config,
  now: () => now,
  broadcaster: broadcast('ping'),
});
const server = createHttpServer({
  service,
  config,
  live: createChatRouter({
    store: chat,
    service,
    storage,
    notifier: broadcast('chat'),
  }),
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const a = await service.createGuest(),
  b = await service.createGuest();
const m = await service.createMatch(await service.authenticate(a.token));
await service.joinMatch(
  await service.authenticate(b.token),
  m.match.inviteCode,
);
const id = m.match.matchId;
await new Promise<void>((resolve, reject) => {
  const p = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'build',
      '--config',
      'web/vite.config.ts',
    ],
    {
      env: {
        ...process.env,
        CHANNEL: 'futa05',
        VITE_DUEL_API_URL: base,
        VITE_SUPABASE_URL: base,
        VITE_SUPABASE_ANON_KEY: 'local-test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let log = '';
  p.stdout.on('data', (b) => (log += b));
  p.stderr.on('data', (b) => (log += b));
  p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(log))));
});
const preview = await servePreview(0, { logLevel: 'error' });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM ?? '/usr/bin/chromium',
  args: ['--no-sandbox'],
});
const errors: string[] = [];
/**
 * THE CHAT PANEL OF ITS OWN: tablets and phones held sideways. A phone held upright has the chat inside the
 * match window (web/e2e/hand-window.ts checks it on both engines, four sizes), a computer in the desk window.
 */
const PANEL = { width: 768, height: 1024 };
const open = async (identity: typeof a) => {
  const ctx = await browser.newContext({
    viewport: PANEL,
    isMobile: true,
    hasTouch: true,
  });
  await ctx.routeWebSocket('**/realtime/v1/websocket*', (ws) => {
    connects++;
    wires.set(ws, new Set());
    ws.onMessage((raw) => {
      const frame = JSON.parse(String(raw));
      if (frame.event === 'phx_join') {
        if (frame.topic === `realtime:${id}`) joins++;
        joinedTopics.push(frame.topic);
        wires.get(ws)?.add(frame.topic);
        ws.send(
          JSON.stringify({
            topic: frame.topic,
            event: 'phx_reply',
            ref: frame.ref,
            payload: { status: 'ok', response: {} },
          }),
        );
      }
      if (frame.event === 'phx_leave') wires.get(ws)?.delete(frame.topic);
    });
    ws.onClose(() => wires.delete(ws));
  });
  // Feed the EXISTING live-button status loop; chat must not issue another presence request.
  await ctx.route('**/v1/matches/*/live', async route => {
    const matchId = new URL(route.request().url()).pathname.split('/').at(-2);
    await route.fulfill({ json: { live: {
      matchId, status: 'active', live: false, serverNow: Date.now(),
      opponent: { name: 'Opponent', presence: opponentPresence, inLive: false, available: true, reconnecting: false },
      me: { liveMatchId: null, challengesEnabled: true },
      pending: null, block: null, rematchBlock: null, limitMs: 60000,
    } } });
  });
  await playedBefore(ctx); // (the menus of a player who has played)
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(
    ({ identity, id }) => {
      localStorage.setItem(
        'futa05:severgrow.duel.identity.v1',
        JSON.stringify({
          token: identity.token,
          playerId: identity.player.id,
          displayName: identity.player.displayName,
          kind: 'guest',
        }),
      );
      localStorage.setItem(
        `futa05:severgrow.duel.starterRevealed.v1.${id}`,
        '1',
      );
      localStorage.setItem(
        'futa05:severgrow.settings.v1',
        JSON.stringify({
          sound: false, soundOn: false, soundChosenAt: 4102444800000,
          music: false,
          coach: false,
          speed: 'skip',
          reduceMotion: true,
          eyeCandy: false,
        }),
      );
    },
    { identity, id },
  );
  await page.goto(preview.origin);
  await openMenuEntry(page, 'menu-online');
  await page.locator('#online-hub:not([hidden])').waitFor();
  if (await page.locator('#online-first-ok').isVisible())
    await page.locator('#online-first-ok').click();
  await openMatchRow(page, id);
  await page.locator('#match-chat-toggle').waitFor();
  return page;
};
const input = (p: Page) => p.locator('.match-chat-form input');
const checkTurnRim = async (page: Page, label: string) => {
  const state = await page.evaluate(() => {
    const online = (window as any).__severgrow.online();
    return { rim: document.body.dataset.turn, expected: online.serverTurnPlayer === online.seat ? 'you' : 'opponent' };
  });
  check(label, state.rim === state.expected);
};
/** The lobby's "Your matches" list is a closed disclosure by default; open it before a row tap. */
const openMatchRow = async (page: Page, id: string) => {
  const row = page.locator(`#online-matches li[data-match-id="${id}"]`);
  if (!(await row.isVisible()))
    await page.locator('#online-matches-toggle').click();
  await row.click();
};
try {
  const pa = await open(a),
    pb = await open(b);
  await pa.waitForTimeout(200);
  console.log('Realtime diagnostics', { connects, joins, joinedTopics });
  check(
    'one shared Realtime connection and join per match/client',
    joins === 2 &&
      [...wires.values()].filter((t) => t.has(`realtime:${id}`)).length === 2,
  );
  const match = (await storage.matchById(id))!;
  const sender = match.state.actor === 0 ? pb : pa,
    receiver = match.state.actor === 0 ? pa : pb;
  const senderIdentity = match.state.actor === 0 ? b : a,
    receiverIdentity = match.state.actor === 0 ? a : b;
  await checkTurnRim(pa, 'seat A rim follows authoritative turn ownership');
  await checkTurnRim(pb, 'seat B rim follows authoritative turn ownership');
  await sender.locator('#match-chat-toggle').click();
  await input(sender).waitFor({ state: 'visible' });
  await sender.waitForFunction(
    () =>
      !(document.querySelector('.match-chat-form input') as HTMLInputElement)
        .disabled,
  );
  check('empty chat has a disabled Send control',await sender.locator('.match-chat-send').isDisabled());
  await input(sender).fill('   ');
  check('whitespace-only chat has a disabled Send control',await sender.locator('.match-chat-send').isDisabled());
  await input(sender).dispatchEvent('keydown',{key:'Escape',isComposing:true,keyCode:229,bubbles:true});
  check('IME Escape preserves the open match chat',await input(sender).isVisible());
  await sender.evaluate(()=>document.documentElement.classList.remove('reduce-motion'));
  const phraseKey=sender.locator('.match-chat-phrase-toggle');
  // Observe on the click's own turn of the event loop. A 150ms effect can finish before a
  // cross-process getAnimations() query returns on a busy software-rendered CI machine.
  await phraseKey.evaluate(e=>e.addEventListener('click',()=>{
    e.setAttribute('data-test-finite-nod',String(e.querySelector('svg')!.getAnimations().some(a=>a.effect?.getTiming().iterations===1)));
  },{once:true}));
  const phraseBox=(await phraseKey.boundingBox())!;
  await sender.mouse.move(phraseBox.x+phraseBox.width/2,phraseBox.y+phraseBox.height/2);await sender.mouse.down();await sender.waitForTimeout(180);
  const keyPress=await phraseKey.evaluate(e=>{const s=getComputedStyle(e);return {transform:s.transform,scale:s.scale,translate:s.translate,pressed:e.getAttribute('data-pressed'),style:e.getAttribute('style'),reduce:document.documentElement.classList.contains('reduce-motion'),hit:document.elementFromPoint(e.getBoundingClientRect().x+e.getBoundingClientRect().width/2,e.getBoundingClientRect().y+e.getBoundingClientRect().height/2)?.outerHTML.slice(0,180)};});
  if(!(keyPress.transform==='none'&&Math.abs(Number(keyPress.scale)-.97)<.002))console.error('Chat press diagnostic',keyPress);
  check('chat keys use one native press depth without stacked compression',keyPress.transform==='none'&&Math.abs(Number(keyPress.scale)-.97)<.002);
  await sender.mouse.up();
  check('the phrase glyph gives a finite playful nod',await phraseKey.getAttribute('data-test-finite-nod')==='true');
  // Wait for actual effect cleanup; a fixed 200ms sleep can run before the renderer starts
  // its 150ms animation on software-rendered CI. The finite-duration assertion above stays.
  await sender.waitForFunction(()=>document.querySelector('.match-chat-phrase-toggle svg')!.getAnimations().length===0,undefined,{timeout:2000});
  check('the phrase glyph rests without retained animations',await phraseKey.locator('svg').evaluate(e=>e.getAnimations().length===0));
  await sender.keyboard.press('Escape');
  await sender.evaluate(()=>document.documentElement.classList.add('reduce-motion'));
  await phraseKey.dispatchEvent('keydown',{key:'Enter',isComposing:true,keyCode:229,bubbles:true});
  check('IME confirmation does not create a visual button press',await phraseKey.getAttribute('data-pressed')===null);
  await sender.mouse.move(phraseBox.x+phraseBox.width/2,phraseBox.y+phraseBox.height/2);await sender.mouse.down();await sender.waitForTimeout(180);
  check('reduced motion keeps native key geometry still',await phraseKey.evaluate(e=>{const s=getComputedStyle(e);return s.transform==='none'&&(s.scale==='none'||Number(s.scale)===1);}));
  await sender.mouse.up();
  check('reduced motion suppresses the playful glyph nod',await phraseKey.locator('svg').evaluate(e=>e.getAnimations().length===0));
  await sender.keyboard.press('Escape');
  await sender.evaluate(()=>document.documentElement.classList.remove('reduce-motion'));
  await sender.mouse.move(phraseBox.x+phraseBox.width/2,phraseBox.y+phraseBox.height/2);await sender.mouse.down();
  await sender.mouse.move(phraseBox.x+phraseBox.width/2+18,phraseBox.y+phraseBox.height/2);await sender.waitForTimeout(180);
  check('a cancelled drag cannot revive a legacy CSS button press',await phraseKey.evaluate(e=>{const s=getComputedStyle(e);return !e.hasAttribute('data-pressed')&&s.transform==='none'&&(s.scale==='none'||Number(s.scale)===1);}));
  await sender.mouse.up();await sender.keyboard.press('Escape');
  await sender.evaluate(()=>document.documentElement.classList.add('reduce-motion'));



  await input(sender).fill('Remember after reload');
  await sender.reload();
  await openMenuEntry(sender, 'menu-online');
  await openMatchRow(sender, id);
  await sender.locator('#match-chat-toggle').click();
  await input(sender).waitFor({ state: 'visible' });
  check(
    'a real page reload restores the match draft without sending',
    (await input(sender).inputValue()) === 'Remember after reload' &&
      (
        await chat.execute(
          senderIdentity.player.id,
          id,
          { kind: 'history' },
          now,
        )
      ).messages.length === 0,
  );
  await input(sender).fill('');
  const motionChecks = await sender.evaluate(async () => {
    const root = document.documentElement,
      panel = document.querySelector<HTMLElement>('.match-chat-panel')!,
      key = document.querySelector<HTMLButtonElement>('#match-chat-toggle')!;
    root.classList.remove('reduce-motion');
    key.click();
    const exit = panel.getAnimations()[0]!;
    const immediateRelease =
      panel.inert &&
      panel.getAttribute('aria-hidden') === 'true' &&
      getComputedStyle(panel).pointerEvents === 'none' &&
      !panel.hidden;
    exit.pause();
    exit.currentTime = 40;
    const opacity = parseFloat(getComputedStyle(panel).opacity);
    key.click();
    const seamless =
      Math.abs(parseFloat(getComputedStyle(panel).opacity) - opacity) < 0.04 &&
      exit.playState === 'idle';
    await Promise.all(panel.getAnimations().map((a) => a.finished));
    for (let i = 0; i < 6; i++) {
      key.click();
      key.click();
    }
    await Promise.all(panel.getAnimations().map((a) => a.finished));
    const survived =
      !panel.hidden &&
      !panel.inert &&
      key.getAttribute('aria-expanded') === 'true';
    const phrase = document.querySelector<HTMLButtonElement>(
      '.match-chat-phrase-toggle',
    )!;
    phrase.click();
    const picker = document.querySelector<HTMLElement>('.match-chat-phrases')!;
    const pickerAnimated = picker.getAnimations().length === 1;
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await Promise.all(picker.getAnimations().map((a) => a.finished));
    root.classList.add('reduce-motion');
    key.click();
    const reducedClose = panel.hidden && panel.getAnimations().length === 0;
    key.click();
    const reducedOpen = !panel.hidden && panel.getAnimations().length === 0;
    return {
      immediateRelease,
      seamless,
      survived,
      pickerAnimated,
      reducedClose,
      reducedOpen,
      settled:
        document.querySelectorAll('.match-chat-line').length === 0 &&
        panel.getAnimations().length === 0,
    };
  });
  check(
    'closing releases input immediately while the glass settles',
    motionChecks.immediateRelease,
  );
  check(
    'interrupted closing reverses without an opacity jump',
    motionChecks.seamless,
  );
  check(
    'rapid open-close sequences settle into the correct state',
    motionChecks.survived,
  );
  check(
    'quick phrases have a finite opening transition',
    motionChecks.pickerAnimated,
  );
  check(
    'reduced motion opens and closes immediately without retained effects',
    motionChecks.reducedClose &&
      motionChecks.reducedOpen &&
      motionChecks.settled,
  );
  await sender.emulateMedia({ reducedMotion: 'reduce' });
  const systemReduced = await sender.evaluate(() => {
    document.documentElement.classList.remove('reduce-motion');
    const key =
        document.querySelector<HTMLButtonElement>('#match-chat-toggle')!,
      panel = document.querySelector<HTMLElement>('.match-chat-panel')!;
    key.click();
    const closed = panel.hidden && panel.getAnimations().length === 0;
    key.click();
    document.documentElement.classList.add('reduce-motion');
    return closed && !panel.hidden && panel.getAnimations().length === 0;
  });
  check(
    'operating-system reduced motion also bypasses chat effects',
    systemReduced,
  );
  await sender.emulateMedia({ reducedMotion: 'no-preference' });
  await receiver.evaluate(() => {
    document.documentElement.classList.remove('reduce-motion');
    const seen = new Set<string>();
    const observer = new MutationObserver(() => {
      for (const a of document.getAnimations()) {
        const target = (a.effect as KeyframeEffect)
          ?.target as HTMLElement | null;
        if (target)
          for (const name of [
            'match-chat-dot',
            'match-chat-preview',
            'match-chat-line',
          ])
            if (target.classList.contains(name)) seen.add(name);
      }
    });
    observer.observe(document.querySelector('#game')!, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden'],
    });
    (window as unknown as { __chatMotionProbe: unknown }).__chatMotionProbe = {
      seen,
      observer,
    };
  });
  check(
    'composer is visibly blank and retains an accessible name',
    await input(sender).evaluate(
      (e) =>
        !(e as HTMLInputElement).placeholder &&
        e.getAttribute('aria-label') === 'Message',
    ),
  );
  check(
    `ready chat has no redundant availability caption (${await sender.locator('.match-chat-status').evaluate((e) => (e as HTMLElement).hidden ? 'none' : e.textContent)})`,
    await sender.locator('.match-chat-status').isHidden(),
  );
  // ENTER SENDS EVEN WHILE THE CHAT CATCHES UP (2026-12-06). Opening the chat (and every message
  // that arrives) reads the history again; the Send key used to be disabled for that read, and a
  // browser ignores Enter in a form whose Send key is disabled, so a message typed at once was
  // silently kept back (extra regression checks failed here on 2026-12-04 and 2026-12-06, ~1 run
  // in 3). The opening read is held until Enter has been pressed.
  let releaseRead = () => {};
  const readHeld = new Promise<void>((done) => { releaseRead = done; });
  const isRead = (url: URL) => /\/v1\/matches\/[^/]+\/chat$/.test(url.pathname);
  await receiver.route(isRead, async (route) => {
    if (route.request().method() === 'GET') await readHeld;
    await route.continue();
  });
  const reading = receiver.waitForRequest((r) => r.method() === 'GET' && isRead(new URL(r.url())));
  await receiver.locator('#match-chat-toggle').click();
  await reading;
  check(
    'on your own turn the composer and every quick phrase stay available',
    !(await input(receiver).isDisabled()) &&
      (await receiver.locator('.match-chat-phrases button:enabled').count()) ===
        3,
  );
  // The rule the owner deleted: a message sent on the player's OWN turn must be accepted.
  now += 2000;
  await input(receiver).fill('Sent on my own turn');
  const posted = receiver
    .waitForRequest((r) => r.method() === 'POST' && isRead(new URL(r.url())), { timeout: 5000 })
    .then(() => true, () => false);
  await input(receiver).press('Enter');
  check('Enter sends while the chat is still reading its history', await posted);
  releaseRead();
  // Let the held read finish before the route goes (removing it mid-call answered that read twice).
  await receiver.unrouteAll({ behavior: 'wait' });
  await sender
    .locator('.match-chat-log')
    .getByText('Sent on my own turn', { exact: true })
    .waitFor();
  check('a message sent on your own turn is delivered to the opponent', true);
  await receiver.keyboard.press('Escape');
  await input(sender).fill('Hello across the board 🌲');
  await input(sender).press('Enter');
  await receiver.locator('.match-chat-dot:not([hidden])').waitFor();
  check(
    'live closed-state unread dot and restrained preview',
    await receiver.locator('.match-chat-preview').isVisible(),
  );
  await receiver.screenshot({ path: `${out}/closed-preview.png` });
  await receiver.locator('#match-chat-toggle').click();
  await receiver
    .locator('.match-chat-log')
    .getByText('Hello across the board 🌲', { exact: true })
    .waitFor();
  check(
    'both actual authenticated clients receive persisted messages',
    (await sender.locator('.match-chat-line').count()) === 2 &&
      (await receiver.locator('.match-chat-line').count()) === 2,
  );
  check(
    'open chat clears unread',
    !(await receiver.locator('.match-chat-dot').isVisible()),
  );
  check(
    'reopening unread chat marks where new messages begin',
    (await receiver.locator('.match-chat-unread').count()) === 1,
  );
  now += 2000;
  check(
    'quick phrases stay hidden until requested',
    !(await sender.locator('.match-chat-phrases').isVisible()),
  );
  await sender
    .getByRole('button', { name: 'Quick phrases', exact: true })
    .click();
  await sender.screenshot({ path: `${out}/quick-phrases.png` });
  await sender.keyboard.press('Escape');
  check(
    'Escape closes only the phrase picker and restores its trigger',
    (await sender.locator('.match-chat-panel').isVisible()) &&
      !(await sender.locator('.match-chat-phrases').isVisible()) &&
      (await sender
        .locator('.match-chat-phrase-toggle')
        .evaluate((e) => e === document.activeElement)),
  );
  await sender
    .getByRole('button', { name: 'Quick phrases', exact: true })
    .click();
  await sender.locator('.match-chat-phrases button').first().click();
  check(
    'choosing a quick phrase dismisses the picker',
    !(await sender.locator('.match-chat-phrases').isVisible()),
  );
  await receiver
    .locator('.match-chat-log')
    .getByText('Good luck!', { exact: true })
    .waitFor();
  check('quick phrase ID renders naturally for both clients', true);
  check(
    'consecutive messages share one visible speaker and timestamp',
    (await receiver.locator('.match-chat-line').count()) === 3 &&
      (await receiver.locator('.match-chat-meta:not([hidden])').count()) === 2,
  );
  const incomingMotion = await receiver.evaluate(() => {
    const probe = (
      window as unknown as {
        __chatMotionProbe: { seen: Set<string>; observer: MutationObserver };
      }
    ).__chatMotionProbe;
    probe.observer.disconnect();
    document.documentElement.classList.add('reduce-motion');
    return [...probe.seen];
  });
  check(
    'new messages animate once in the transcript and cue the closed cockpit key',
    ['match-chat-dot', 'match-chat-preview', 'match-chat-line'].every((name) =>
      incomingMotion.includes(name),
    ),
  );

  // A committed message whose HTTP response is deliberately lost: retry must return its row.
  now += 2000;
  await sender.route('**/chat', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fetch();
      await route.abort('failed');
      await sender.unroute('**/chat');
    } else await route.continue();
  });
  await input(sender).fill('Lost response, one message');
  await input(sender).press('Enter');
  await sender
    .locator('.match-chat-log')
    .getByText('Lost response, one message', { exact: true })
    .waitFor();
  await sender.locator('.match-chat-outgoing').waitFor({ state: 'hidden' });
  check(
    'lost-response history recovery creates exactly one database message',
    (
      await chat.execute(senderIdentity.player.id, id, { kind: 'history' }, now)
    ).messages.filter((m) => m.text === 'Lost response, one message').length ===
      1,
  );
  // Script-like input must be text, never executable HTML.
  now += 2000;
  await input(sender).fill('<img src=x onerror=alert(1)>');
  await input(sender).press('Enter');
  await receiver
    .locator('.match-chat-log')
    .getByText('<img src=x onerror=alert(1)>', { exact: true })
    .waitFor();
  check(
    'untrusted text never creates an HTML element',
    (await receiver.locator('.match-chat-log img').count()) === 0,
  );
  // The ··· drawer is gone: the mute is a direct key in the chat header.
  check(
    'the chat header has a direct mute key and no ··· drawer',
    (await receiver.locator('.match-chat-mute').count()) === 1 &&
      (await receiver.locator('.match-chat-controls').count()) === 0,
  );
  check(
    'the mute key is a full 44px target',
    await receiver.locator('.match-chat-mute').evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44;
    }),
  );
  await receiver
    .getByRole('button', { name: 'Mute chat', exact: true })
    .click();
  // The mute is a round-trip: the key flips only once the server has recorded it (it must survive a
  // reload and a second device, so the local state follows the response, not the tap). Poll for the
  // settled state instead of asserting on the click's own frame.
  await receiver
    .locator('#match-chat-toggle[data-muted="true"]')
    .waitFor({ state: 'attached', timeout: 5_000 });
  check(
    'muting marks the cockpit chat key and names the state',
    (await receiver
      .locator('#match-chat-toggle')
      .getAttribute('data-muted')) === 'true' &&
      (await receiver
        .locator('#match-chat-toggle')
        .getAttribute('aria-label')) === 'Chat muted for this match' &&
      (await receiver
        .locator('.match-chat-mute')
        .getAttribute('aria-pressed')) === 'true',
  );
  await receiver.keyboard.press('Escape');
  now += 2000;
  await input(sender).fill('Muted message');
  await input(sender).press('Enter');
  await receiver.waitForTimeout(250);
  check(
    'mute suppresses dot and preview',
    !(await receiver.locator('.match-chat-dot').isVisible()) &&
      !(await receiver.locator('.match-chat-preview').isVisible()),
  );
  await receiver.locator('#match-chat-toggle').click();
  await receiver
    .locator('.match-chat-log')
    .getByText('Muted message', { exact: true })
    .waitFor();
  check('muting preserves readable history', true);
  await receiver
    .getByRole('button', { name: 'Unmute chat', exact: true })
    .click();
  // Same round-trip as muting: the key only clears once the server has recorded the change.
  await receiver
    .locator('#match-chat-toggle[data-muted="false"]')
    .waitFor({ state: 'attached', timeout: 5_000 });
  check(
    'the same key unmutes and clears the cockpit mark',
    (await receiver
      .locator('#match-chat-toggle')
      .getAttribute('data-muted')) === 'false' &&
      (await receiver
        .locator('.match-chat-mute')
        .getAttribute('aria-pressed')) === 'false',
  );
  await receiver.locator('.match-chat-presence[data-presence="online"]').waitFor();
  check('chat reuses the real-time button status for its green opponent dot', true);
  opponentPresence = 'offline';
  await receiver.locator('.match-chat-presence[data-presence="away"]').waitFor();
  check('existing heartbeat marks an offline opponent red', true);
  opponentPresence = 'online';
  await receiver.locator('.match-chat-presence[data-presence="online"]').waitFor();
  check('report actions are hidden until the message menu opens',
    !(await receiver.locator('.match-chat-report').first().isVisible()));
  await receiver.locator('.match-chat-message-actions summary').first().click();
  check('message menu has a comfortable touch target',
    await receiver.locator('.match-chat-message-actions summary').first().evaluate(e => {
      const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44;
    }));
  await receiver.keyboard.press('Escape');
  check('Escape closes message actions without closing chat',
    await receiver.locator('.match-chat-panel').isVisible() &&
    !(await receiver.locator('.match-chat-report').first().isVisible()));
  await receiver.locator('.match-chat-message-actions summary').first().click();
  await receiver.locator('.match-chat-report').first().click();
  check(
    'reporting asks for a reason and offers Report and mute / Cancel',
    (await receiver
      .locator('.match-chat-report-form select')
      .isVisible()) &&
      (await receiver
        .locator('.match-chat-report-form')
        .getByRole('button', { name: 'Report and mute', exact: true })
        .isVisible()) &&
      (await receiver
        .locator('.match-chat-report-form')
        .getByRole('button', { name: 'Cancel', exact: true })
        .isVisible()),
  );
  await receiver
    .locator('.match-chat-report-form')
    .getByRole('button', { name: 'Report and mute', exact: true })
    .click();
  await receiver
    .getByText('Report sent for review. Chat muted.', { exact: true })
    .waitFor();
  check(
    'reporting mutes in the same response, with no second round-trip',
    (await receiver
      .locator('.match-chat-mute')
      .getAttribute('aria-pressed')) === 'true' &&
      (await receiver
        .locator('#match-chat-toggle')
        .getAttribute('data-muted')) === 'true',
  );
  check(
    'no Block key under the conversation: it lives in the message menu',
    (await receiver.locator('.match-chat-status-row button, .match-chat-foot > button').count()) === 0,
  );
  // Block lives in an opponent message's ⋯ menu (owner, 2026-10-27).
  await receiver.locator('.match-chat-message-actions > summary').last().click();
  await receiver
    .getByRole('button', { name: 'Block chat with opponent', exact: true })
    .click();
  await sender.waitForFunction(
    () =>
      (document.querySelector('.match-chat-form input') as HTMLInputElement)
        .disabled,
  );
  check('block notification disables the other client', true);
  // Block lives in an opponent message's ⋯ menu (owner, 2026-10-27).
  await receiver.locator('.match-chat-message-actions > summary').last().click();
  await receiver
    .getByRole('button', { name: 'Unblock opponent', exact: true })
    .click();
  await sender.waitForFunction(
    () =>
      !(document.querySelector('.match-chat-form input') as HTMLInputElement)
        .disabled,
  );
  // Turn changes while an unsent draft is open.
  await input(sender).fill('Keep this draft');
  const actor = await service.authenticate(receiverIdentity.token);
  for (let n = 0; n < 5; n++) {
    const v = await service.viewPayload(actor, id);
    if (v.actor !== v.seat) break;
    const action =
      v.legalActions.find((a) => a.t === 'Draw') ??
      v.legalActions.find((a) => a.t === 'EndAct') ??
      v.legalActions.find((a) => a.t === 'Discard');
    assert.ok(action);
    await service.submitAction(actor, id, {
      action,
      expectedRevision: v.revision,
      requestId: newId(),
    });
  }
  // The turn is now the sender's. The composer must NOT close (owner, 2026-10-26), the draft must
  // survive, and a message sent on this own turn must arrive.
  await sender.waitForFunction(
    () =>
      (
        document.querySelector('#duel-hud [data-duel-turn]')?.textContent ?? ''
      ).includes('Your turn'),
  );
  check(
    'a turn change keeps the composer available and keeps the unsent draft',
    !(await input(sender).isDisabled()) &&
      (await input(sender).inputValue()) === 'Keep this draft',
  );
  now += 2000;
  await input(sender).press('Enter');
  await receiver
    .locator('.match-chat-log')
    .getByText('Keep this draft', { exact: true })
    .waitFor();
  check('a message sent on the newly started own turn is delivered', true);
  await checkTurnRim(sender, 'turn handoff updates the sender rim without a queued announcement');
  await checkTurnRim(receiver, 'turn handoff updates the opponent rim independently of replay');
  // Reconnect the real production channel protocol path and restore missed persisted data.
  for (const ws of [...wires.keys()])
    ws.close({ code: 1001, reason: 'local reconnect test' });
  now += 2000;
  await chat.execute(
    receiverIdentity.player.id,
    id,
    {
      kind: 'send',
      content: { text: 'Stored while disconnected', phrase: null },
      requestId: newId(),
      turnRevision: (await storage.matchById(id))!.turnStartRevision,
    },
    now,
  );
  await sender
    .locator('.match-chat-log')
    .getByText('Stored while disconnected', { exact: true })
    .waitFor();
  check('Realtime reconnect restores offline persisted history', connects >= 4);
  now += 2000;
  await input(receiver).fill('That was a lovely move.');
  await input(receiver).press('Enter');
  await receiver
    .locator('.match-chat-log')
    .getByText('That was a lovely move.', { exact: true })
    .waitFor();

  await receiver.keyboard.press('Escape');
  await sender.keyboard.press('Escape');
  const visual = receiver;
  // THE DESK WINDOW (owner, 2026-12-18): on a computer the open chat is the CHAT pane of the window
  // above the cockpit. Escape there only lets go of the message line (it never shuts a pane); another
  // pane's key puts the chat away. Everywhere else Escape shuts it, as before.
  const putAway = async () => {
    const desk = await visual.evaluate(`document.querySelector('.match-chat')?.dataset.desk === 'true'`);
    if (desk) await input(visual).focus();
    await visual.keyboard.press('Escape');
    if (desk) {
      await visual.waitForTimeout(120);
      check(`${visual.viewportSize()?.width}: Escape in the message line lets go of it, and leaves the chat pane and the game as they were`,
        await visual.evaluate(`document.documentElement.dataset.deskPane === 'chat' && !document.querySelector('.match-chat-panel').hidden
          && !document.querySelector('.match-chat').contains(document.activeElement) && !document.querySelector('#sheet-menu:not([hidden])')`) === true);
      await visual.locator('#desk-window .dw-key:not([data-pane="chat"])').first().click();
    }
  };
  for (const [width, height] of [
    [768, 1024],
    [820, 1180],
    [844, 390],
    [1024, 768],
    [1280, 720],
    [1280, 800],
    [1440, 900],
    [1920, 1080],
  ]) {
    await visual.setViewportSize({ width: width!, height: height! });
    // A RESIZE SETTLES BEFORE IT IS MEASURED. The cockpit and the docked panel follow a new window
    // size over a few frames (the layout re-measures and the panel re-docks to the cockpit's new box);
    // a fixed 150 ms wait measured mid-move on a slow CI machine, so this check passed or failed by
    // luck. Wait until the panel, the cockpit and the key hold still for three frames in a row (at
    // most 3 s), then measure exactly as before: the rules below are unchanged.
    // The layout also settles on its own timers after a resize (app/layout.ts layoutSoon: passes at
    // 80, 250, 600 and 1200 ms). Three still frames can fall between two of those passes, and the next
    // pass can still re-dock the panel (CI 7a5df42c, 1024x768: measured undocked, docked a moment
    // later). So stillness only counts once the last pass has run: 1300 ms, at most 4 s in all.
    // (A string, so the runner's name helpers never reach the page.)
    // On a computer the desk window can come up during the settle and open its CHAT pane by
    // itself (a duel opens on its chat): the chat key is pressed only if the chat is still shut.
    const settle = () => visual.evaluate<number>(`new Promise((done) => {
      const t0 = performance.now();
      const read = () => ['.match-chat-panel', '#futa04-box', '#match-chat-toggle', '#desk-window'].map((s) => {
        const r = document.querySelector(s)?.getBoundingClientRect();
        return r ? [r.left, r.top, r.width, r.height].map(Math.round).join(',') : '-';
      }).join('|');
      let last = read(), still = 0;
      const tick = () => {
        const now = read();
        still = now === last ? still + 1 : 0;
        last = now;
        const since = performance.now() - t0;
        if ((still >= 3 && since >= 1300) || since > 4000) done(Math.round(since));
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`);
    await settle();
    if (
      (await visual
        .locator('#match-chat-toggle')
        .getAttribute('aria-expanded')) !== 'true'
    )
      await visual.locator('#match-chat-toggle').click();
    await visual.locator('.match-chat-panel').waitFor({ state: 'visible' });
    const settledMs = await settle();
    if (process.env.CHAT_SETTLE_LOG) console.log('settled', width, height, settledMs, 'ms');
    const geometry = await visual.evaluate(() => {
      const p = document
          .querySelector('.match-chat-panel')!
          .getBoundingClientRect(),
        t = document
          .querySelector('#match-chat-toggle')!
          .getBoundingClientRect(),
        context = document
          .querySelector('#smart-context')!
          .getBoundingClientRect(),
        led = document.querySelector('#smart-led')!.getBoundingClientRect();
      const gap = parseFloat(
        getComputedStyle(document.querySelector('#smart-panel')!).rowGap,
      );
      const buttons = [
        ...document.querySelectorAll<HTMLButtonElement>(
          '.match-chat-panel button',
        ),
      ].filter((b) => b.offsetWidth && b.offsetHeight);
      const docked =
        document.querySelector<HTMLElement>('.match-chat')!.dataset
          .desktopDocked === 'true';
      const box = document
        .querySelector('#futa04-box')!
        .getBoundingClientRect();
      // In the desk window the panel IS the CHAT pane's screen, edge to edge.
      const win = document.getElementById('desk-window');
      const deskShown = !!win && !win.hidden && win.dataset.fit === '1';
      const desk = document.querySelector<HTMLElement>('.match-chat')!.dataset.desk === 'true';
      const pane = document.getElementById('dw-pane-chat')?.getBoundingClientRect();
      const deskFill = !!pane && desk && !!win?.contains(document.querySelector('.match-chat'))
        && Math.abs(p.left - pane.left) < 1 && Math.abs(p.top - pane.top) < 1 && Math.abs(p.width - pane.width) < 1 && Math.abs(p.height - pane.height) < 1;
      return {
        desktopAligned:
          innerWidth < 1000 ||
          document.documentElement.dataset.layout !== 'side' ||
          (desk ? deskFill : docked &&
            Math.abs((p.left + p.right - box.left - box.right) / 2) < 1 &&
            Math.abs(box.top - p.bottom - 8) < 1 &&
            p.width <= box.width + 1),
        reading:
          // The reading panel fills the space above the entire cockpit. Short desktops retain
          // a usable 180px panel instead of falling back across the board; in the desk window it is
          // the pane, whose window keeps 180px (DESK_MIN_HEIGHT) less its key row.
          p.height >= (desk ? 116 : docked ? 180 : Math.min(500, innerHeight - 80)) &&
          parseFloat(
            getComputedStyle(document.querySelector('.match-chat-text')!)
              .fontSize,
          ) === 14,
        triggerHidden:
          getComputedStyle(document.querySelector('#match-chat-toggle')!)
            .visibility === 'hidden',
        frameless:
          getComputedStyle(document.querySelector('.match-chat-panel')!)
            .borderTopWidth === '0px',
        phrasesHidden: (
          document.querySelector('.match-chat-phrases') as HTMLElement
        ).hidden,
        bounds:
          p.left >= 0 &&
          p.right <= innerWidth + 1 &&
          p.bottom <= innerHeight + 1,
        scroll: document.documentElement.scrollWidth <= innerWidth,
        // Above the DISPLAY, on its left edge, a key's size (owner, 2026-11-13).
        cockpitKey:
          Math.abs(t.left - led.left) < 1 &&
          Math.abs(t.width - context.width) < 1 &&
          Math.abs(t.height - context.height) < 1 &&
          Math.abs(led.top - t.bottom - gap) < 1,
        // No key frame: just the icon (owner, 2026-11-13).
        hardware:
          getComputedStyle(document.querySelector('#match-chat-toggle')!, '::before').backgroundImage === 'none' &&
          getComputedStyle(document.querySelector('#match-chat-toggle')!).backgroundColor === 'rgba(0, 0, 0, 0)',
        // The owner's rule is 44x44, not "about 44 tall": the quick-phrase key was 36x44 and passed
        // this check because it only ever measured HEIGHT. Measure both sides of every chat key.
        targets: buttons.every((b) => {
          const r = b.getBoundingClientRect();
          return r.width >= 44 && r.height >= 44;
        }),
        // In the desk window the glass is the window's own (one surface, no second tint).
        glass: getComputedStyle(desk && win ? win : document.querySelector('.match-chat-panel')!)
          .backgroundColor,
        desk,
        // Where the desk window shows, the open chat is its CHAT pane, never a second sheet beside
        // or over it; where it does not (a phone, a short screen), the chat is not lent to it.
        deskShown,
        deskRight: deskShown ? desk && deskFill : !desk,
      };
    });
    // (deskShown and desk are false wherever no window belongs, a phone among them: not failures.)
    if (Object.entries(geometry).some(([k, v]) => k !== 'deskShown' && k !== 'desk' && v === false)) {
      console.log('CHAT_GEOMETRY', width, height, geometry);
      await visual.screenshot({
        path: `${out}/alignment-failure-${width}.png`,
      });
      console.log(
        await visual.evaluate(() => ({
          layout: document.documentElement.dataset.layout,
          box: document
            .querySelector('#futa04-box')!
            .getBoundingClientRect()
            .toJSON(),
          panel: document
            .querySelector('.match-chat-panel')!
            .getBoundingClientRect()
            .toJSON(),
          key: document
            .querySelector('#match-chat-toggle')!
            .getBoundingClientRect()
            .toJSON(),
          vars: document.querySelector<HTMLElement>('.match-chat')!.style
            .cssText,
        })),
      );
    }
    check(
      `${width}×${height}: expanded reading panel, compact message text, hidden phrases and accessible controls`,
      geometry.triggerHidden &&
        geometry.desktopAligned &&
        geometry.frameless &&
        geometry.reading &&
        geometry.phrasesHidden &&
        geometry.bounds &&
        geometry.scroll &&
        geometry.cockpitKey &&
        geometry.hardware &&
        geometry.targets,
    );
    check(
      `${width}×${height}: where the desk window shows, the open chat is its CHAT pane${width === 1920 ? ' (the window shows here)' : ''}`,
      geometry.deskRight && (width !== 1920 || (geometry.deskShown && geometry.desk)),
    );
    check(
      `${width}×${height}: actual shared dark-glass recipe${geometry.desk ? ' (the desk window\'s)' : ''}`,
      geometry.glass === (geometry.desk ? 'rgba(10, 13, 11, 0.74)' : 'rgba(8, 10, 10, 0.42)'),
    );
    await visual.screenshot({ path: `${out}/chat-${width}x${height}.png` });
    await putAway();
    await visual.locator('.match-chat-panel').waitFor({ state: 'hidden' });
    if (width === PANEL.width)
      check(
        'cockpit chat focus uses a quiet glow without a bright outline',
        await visual.locator('#match-chat-toggle').evaluate((e) => {
          const s = getComputedStyle(e);
          return (
            e === document.activeElement &&
            s.outlineStyle === 'none' &&
            getComputedStyle(e.querySelector('svg')!).filter !== 'none'
          );
        }),
      );
    await visual.screenshot({ path: `${out}/cockpit-${width}x${height}.png` });
  }
  // THE OWNER'S TWO CHAT-PANEL CHANGES (2026-10-26), measured on the real elements:
  //  1. the panel's own backdrop is 18% weaker than the shared dark glass (9px → 7.4px);
  //  2. the 44px close key can never sit under the corner badge — including a NOTCHED phone, where
  //     the safe area pushes the HUD's menu ink down and the badge (75→97) landed on the key (54→98).
  //     That case is the badge's own token moved to the box such a device produces, because a plain
  //     emulated viewport has no notch; the panel must follow the badge's MEASURED box, not the inset.
  const badgeCases = [
    [768, 1024, false],
    [820, 1180, false],
    [1280, 800, false],
    [844, 390, false],
    [768, 1024, true],
    [820, 1180, true],
  ] as const;
  const panelBlurs: string[] = [];
  const sharedBlurs: string[] = [];
  for (const [width, height, notched] of badgeCases) {
    await visual.setViewportSize({ width, height });
    await visual.waitForTimeout(120);
    await visual.evaluate((down) => {
      const id = 'chat-badge-probe';
      document.getElementById(id)?.remove();
      if (down) {
        // A rule beats the inline token the branding layer re-measures, so the badge stays at the
        // box a 59px safe area produces instead of being reset by the next resize.
        const style = document.createElement('style');
        style.id = id;
        style.textContent = 'html{--futasaku-logo-top:75px !important;}';
        document.head.append(style);
      }
      window.dispatchEvent(new Event('resize'));
    }, notched);
    await visual.waitForTimeout(200);
    if (
      (await visual
        .locator('#match-chat-toggle')
        .getAttribute('aria-expanded')) !== 'true'
    )
      await visual.locator('#match-chat-toggle').click();
    await visual.locator('.match-chat-panel').waitFor({ state: 'visible' });
    await visual.waitForTimeout(180);
    const clearance = await visual.evaluate(() => {
      const brand = document.querySelector<HTMLElement>('#hud-brand')!;
      const close = document.querySelector<HTMLElement>(
        '.match-chat-head-keys button:last-child',
      )!;
      const panel = document.querySelector<HTMLElement>('.match-chat-panel')!;
      const b = brand.getBoundingClientRect();
      const c = close.getBoundingClientRect();
      return {
        shown: b.width > 0 && getComputedStyle(brand).display !== 'none',
        gap: c.top - b.bottom,
        overlapX: Math.min(b.right, c.right) - Math.max(b.left, c.left),
        overlapY: Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top),
        closeW: c.width,
        closeH: c.height,
        closeName: close.getAttribute('aria-label'),
        panelTop: panel.getBoundingClientRect().top,
        badgeBottom: b.bottom,
        backdrop: getComputedStyle(panel).backdropFilter,
        shared: getComputedStyle(
          document.querySelector<HTMLElement>('.match-chat-phrases')!,
        ).backdropFilter,
        desk: document.querySelector<HTMLElement>('.match-chat')!.dataset.desk === 'true',
      };
    });
    // In the desk window the panel is a pane under the header, on the window's glass (no blur of
    // its own, no close key: another pane's key puts it away), so the corner badge is not in reach.
    if (!clearance.desk) panelBlurs.push(clearance.backdrop);
    sharedBlurs.push(clearance.shared);
    const clear = clearance.desk
      ? clearance.shown && clearance.panelTop >= clearance.badgeBottom + 8 && (clearance.backdrop === 'none' || clearance.backdrop === '')
      : clearance.shown &&
      (clearance.overlapX <= 0 || clearance.overlapY <= 0) &&
      clearance.gap >= 8 &&
      clearance.closeW === 44 &&
      clearance.closeH === 44 &&
      clearance.closeName === 'Close chat';
    if (!clear) console.log('CHAT_BADGE', width, height, notched, clearance);
    check(
      `${width}×${height}${notched ? ' with a notched safe area' : ''}: the 44px close key clears the corner badge`,
      clear,
    );
    await visual.screenshot({
      path: `${out}/badge-clear-${width}x${height}${notched ? '-notched' : ''}.png`,
    });
    await putAway();
    await visual.locator('.match-chat-panel').waitFor({ state: 'hidden' });
  }
  await visual.evaluate(() =>
    document.getElementById('chat-badge-probe')?.remove(),
  );
  // THE MARK IS NOT DRAWN YET WHEN THE CHAT OPENS (owner screenshot, 2026-11-16, iPhone: the mute and
  // close keys sat on the logo). The page adds `brand-mark` (which shows #hud-brand) after its first
  // layout; a panel laid out before that measured a 0-wide logo and skipped the clearance. Open with the
  // mark not yet drawn, then draw it: the close key must already clear where the mark appears.
  await visual.setViewportSize(PANEL);
  await visual.waitForTimeout(150);
  await visual.evaluate(() => {
    // A notched phone (as the cases above): the safe area puts the mark's top at ~75px.
    const style = document.createElement('style');
    style.id = 'chat-badge-late-probe';
    style.textContent = 'html{--futasaku-logo-top:75px !important;}';
    document.head.append(style);
    document.documentElement.classList.remove('brand-mark');
    window.dispatchEvent(new Event('resize'));
  });
  await visual.locator('#match-chat-toggle').click();
  await visual.locator('.match-chat-panel').waitFor({ state: 'visible' });
  await visual.waitForTimeout(180);
  await visual.evaluate(() => document.documentElement.classList.add('brand-mark'));
  await visual.waitForTimeout(120);
  const late = await visual.evaluate(() => {
    const b = document.querySelector<HTMLElement>('#hud-brand')!.getBoundingClientRect();
    const c = document.querySelector<HTMLElement>('.match-chat-head-keys button:last-child')!.getBoundingClientRect();
    return { shown: b.width > 0, gap: c.top - b.bottom, overlapX: Math.min(b.right, c.right) - Math.max(b.left, c.left) };
  });
  check(`${PANEL.width}×${PANEL.height} notched, the logo drawn after the chat opened: the close key still clears it ${JSON.stringify(late)}`,
    late.shown && (late.overlapX <= 0 || late.gap >= 8));
  await visual.evaluate(() => document.getElementById('chat-badge-late-probe')?.remove());
  await visual.keyboard.press('Escape');
  await visual.locator('.match-chat-panel').waitFor({ state: 'hidden' });
  check(
    "chat panel's own blur is 18% weaker than the shared dark-glass and nothing else moves",
    panelBlurs.every((value) => value === 'blur(7.4px) saturate(1.05)') &&
      sharedBlurs.every((value) => value === 'blur(9px) saturate(1.05)'),
  );

  // Maximum-length unbroken text must wrap on a narrow touch viewport.
  now += 2000;
  const longMessage = 'あ'.repeat(280);
  await receiver.setViewportSize({ width: 320, height: 568 });
  // A phone held upright now: the chat is a page of the match window, which opens on the page last used.
  await receiver.locator('#match-chat-toggle').click();
  await receiver.locator('#desk-window .dw-key[data-pane="chat"]').click();
  await input(receiver).fill(longMessage);
  await input(receiver).press('Enter');
  await receiver.locator('.match-chat-log').getByText(longMessage, { exact: true }).waitFor();
  check('maximum-length Unicode message wraps without horizontal mobile scrolling',
    await receiver.locator('.match-chat-text').last().evaluate(e =>
      e.scrollWidth <= e.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth));
  await receiver.screenshot({ path: `${out}/long-message-mobile.png` });
  await receiver.keyboard.press('Escape');
  await sender.setViewportSize(PANEL);
  if (
    (await sender
      .locator('#match-chat-toggle')
      .getAttribute('aria-expanded')) !== 'true'
  )
    await sender.locator('#match-chat-toggle').click();
  await sender.locator('.match-chat-panel').waitFor({ state: 'visible' });
  // Opening the panel pins the log to its reading start on the NEXT frame (unread divider or the
  // latest message). Let that settle first, so this check really starts from "already at the end".
  await sender.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );
  await sender.evaluate(() => {
    const v = visualViewport!;
    Object.defineProperty(v, 'height', { configurable: true, value: 430 });
    v.dispatchEvent(new Event('resize'));
  });
  check(
    'visualViewport keyboard resize keeps composer above keyboard',
    await sender.evaluate(
      () =>
        document.querySelector('.match-chat-form')!.getBoundingClientRect()
          .bottom <= 430,
    ),
  );
  check(
    'keyboard resizing keeps the latest message in view when already at the end',
    await sender.evaluate(() => {
      const log = document.querySelector('.match-chat-log')!;
      return log.scrollHeight - log.scrollTop - log.clientHeight < 44;
    }),
  );
  await sender.screenshot({ path: `${out}/keyboard-resize.png` });
  // Real browser offline/online events, preserving an existing draft; no pretend delivery.
  await input(sender).fill('Offline draft');
  await sender.context().setOffline(true);
  await sender.getByText('Offline · draft saved', { exact: true }).waitFor();
  check('offline status is quiet and retains the draft',
    await input(sender).inputValue() === 'Offline draft');
  await sender.context().setOffline(false);
  await sender.getByText('Offline · draft saved', { exact: true }).waitFor({ state: 'hidden' });
  await sender.evaluate(() => {
    const v = visualViewport!;
    Object.defineProperty(v, 'height', { configurable: true, value: 260 });
    Object.defineProperty(v, 'offsetTop', { configurable: true, value: 24 });
  });
  await sender.setViewportSize({ width: 844, height: 390 });
  await sender.evaluate(() => visualViewport!.dispatchEvent(new Event('resize')));
  await sender.waitForTimeout(100);
  check('landscape keyboard and viewport offset keep composer visible without page overflow',
    await sender.evaluate(() => {
      const r = document.querySelector('.match-chat-form')!.getBoundingClientRect();
      return r.top >= 24 && r.bottom <= 284 && document.documentElement.scrollWidth <= innerWidth;
    }));
  await sender.screenshot({ path: `${out}/keyboard-landscape.png` });
  await sender.evaluate(() => {
    delete (visualViewport as unknown as {height?: number}).height;
    delete (visualViewport as unknown as {offsetTop?: number}).offsetTop;
  });
  await sender.setViewportSize(PANEL);

  await sender.keyboard.press('Escape');
  check(
    'Escape restores focus to chat control',
    await sender
      .locator('#match-chat-toggle')
      .evaluate((e) => e === document.activeElement),
  );
  // Leave each match via the actual menu; the channel must release its last subscription/socket.
  const cancelledOnExit = await sender.evaluate(() => {
    document.documentElement.classList.remove('reduce-motion');
    const key =
        document.querySelector<HTMLButtonElement>('#match-chat-toggle')!,
      panel = document.querySelector<HTMLElement>('.match-chat-panel')!;
    key.click();
    key.click();
    const closing = panel.getAnimations()[0]!;
    closing.pause();
    document.getElementById('gm-main')!.click();
    return (
      closing.playState === 'idle' &&
      !document.querySelector('#match-chat-panel')
    );
  });
  check('leaving a match cancels an active closing animation', cancelledOnExit);
  for (const p of [receiver]) {
    await p.locator('#hud-menu').click();
    await p.locator('#gm-main').click();
  }
  await sender.waitForTimeout(150);
  check(
    'leaving both matches removes chat DOM and subscriptions',
    (await sender.locator('#match-chat-panel').count()) === 0 &&
      (await receiver.locator('#match-chat-panel').count()) === 0 &&
      [...wires.values()].every((t) => !t.has(`realtime:${id}`)),
  );
  check('no browser page exceptions', errors.length === 0);
  console.log(
    `${passed} match chat browser checks passed. Screenshots: ${out}`,
  );
} finally {
  await browser.close();
  await new Promise<void>((r) => preview.server.httpServer.close(() => r()));
  await new Promise<void>((r) => server.close(() => r()));
  await pool?.end();
}
