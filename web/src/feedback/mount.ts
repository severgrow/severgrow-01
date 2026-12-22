// Report a problem — the DOM side, mounted once from main.ts. Adds "Report a problem" to the pause
// menu, Settings and the menu's version line, and reports crashes silently.
// It only reads the page (the existing read-only `window.__severgrow` hooks); it never changes the
// game, and a failure here can never break play (every path is caught).
import { FEEDBACK } from '../../../src/strings.js';
import { DUEL_CLIENT_VERSION, browserStorage } from '../../../server/src/client.js';
import { CURRENT_RULES_VERSION } from '../../../src/engine/index.js';
import { duelApiUrl, duelRegion } from '../online/config.js';
import { getOnlineSession } from '../online/duel-runtime.js';
import { IDENTITY_STORAGE_KEY } from '../online/identity.js';
import { glassBaseCss } from '../player/glass-base.js';
import { buildContext, cleanStack, createCrashGate, createQueue, iosVersion, safePath } from './core.js';
import type { FeedbackKind, FeedbackPayload, ScreenFit } from './core.js';
import { paintBetaLine, replayEarlyTap } from './beta-line.js';
import { ICONS } from '../ui/icons.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import { speedSummary } from '../platform/speed-watch.js';
import { enterSurface, exitSurface } from '../ui/interface-motion.js';
import { growFromKey, leaveToKey, pressedKey } from '../ui/key-grow.js';

declare const __CHANNEL__: string;

type Hooks = {
  state?: () => { phase?: string; turnNumber?: number; actor?: number; turnPlayer?: number; deck?: unknown[] } | null;
  online?: () => Record<string, unknown> | null;
  settings?: () => Record<string, unknown>;
  animLog?: () => { ev?: string; t?: number }[];
};
const hooks = (): Hooks => ((window as unknown as { __severgrow?: Hooks }).__severgrow ?? {});

const started = performance.now();
const crashMessages: string[] = [];

/** The release this page is: the hashed main script name changes with every build. */
const buildId = (): string | null => {
  const s = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"], script[type="module"][src*="assets/"]');
  const name = s?.src.split('/').pop() ?? null;
  return name ? `${name} · ${DUEL_CLIENT_VERSION} · ${CURRENT_RULES_VERSION}` : `${DUEL_CLIENT_VERSION} · ${CURRENT_RULES_VERSION}`;
};

const visibleScreen = (): string => {
  for (const id of ['game', 'menu', 'levels']) {
    const el = document.getElementById(id);
    if (el && !el.hidden) return id;
  }
  if (document.querySelector('[id^="online-"]:not([hidden]).screen, #online-hub:not([hidden])')) return 'online';
  return 'other';
};

const context = (): Record<string, unknown> => {
  const h = hooks();
  let game = null;
  try {
    const st = h.state?.() ?? null;
    // Only the position (step and turn). Never the hand, the deck order or the seed.
    if (st) game = { phase: st.phase, turnNumber: st.turnNumber, actor: st.actor, turnPlayer: st.turnPlayer, deckCount: st.deck?.length };
  } catch {
    game = null;
  }
  let duel: Record<string, unknown> | null = null;
  let matchId: string | null = null;
  try {
    duel = h.online?.() ?? null;
    matchId = getOnlineSession()?.driver.snapshot().matchId ?? null;
  } catch {
    duel = null;
  }
  let recent: unknown[] = [];
  try {
    recent = (h.animLog?.() ?? []).slice(-15).map((m) => ({ ev: m.ev, t: Math.round(m.t ?? 0) }));
  } catch {
    recent = [];
  }
  // How the game has felt in this session (the speed recorder), so a "it lagged" report has numbers.
  let speed: unknown = null;
  try { speed = speedSummary(); } catch { speed = null; }
  return { ...buildContext({
    channel: typeof __CHANNEL__ !== 'undefined' ? __CHANNEL__ : '',
    path: safePath(location.pathname),
    screen: visibleScreen(),
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio || 1, ...screenFit() },
    standalone: matchMedia?.('(display-mode: standalone)').matches ?? false,
    touch: 'ontouchstart' in window || navigator.maxTouchPoints > 0,
    lang: navigator.language,
    online: navigator.onLine,
    settings: (() => {
      try {
        return h.settings?.() ?? null;
      } catch {
        return null;
      }
    })(),
    game,
    duel,
    matchId,
    recent,
    errors: crashMessages,
    uptimeMs: performance.now() - started,
  }), speed };
};

/** The page against the physical screen: what iOS reports, for the "does the game fill the screen" case. */
const screenFit = (): ScreenFit | Record<string, never> => {
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
    document.body.append(probe);
    const cs = getComputedStyle(probe);
    const insetTop = Math.round(parseFloat(cs.paddingTop) || 0);
    const insetBottom = Math.round(parseFloat(cs.paddingBottom) || 0);
    probe.remove();
    const vv = window.visualViewport;
    return {
      screenW: screen.width,
      screenH: screen.height,
      vvH: vv ? Math.round(vv.height) : null,
      vvTop: vv ? Math.round(vv.offsetTop) : null,
      insetTop,
      insetBottom,
      appH: document.documentElement.style.getPropertyValue('--futasaku-app-height') || null,
      homeApp: document.documentElement.classList.contains('home-screen-app'),
      ios: iosVersion(navigator.userAgent),
    };
  } catch {
    return {};
  }
};

const token = (): string | null => {
  try {
    const raw = browserStorage()?.get(IDENTITY_STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as { token?: unknown }) : null;
    return typeof v?.token === 'string' ? v.token : null;
  } catch {
    return null;
  }
};

const send = async (api: string, p: FeedbackPayload): Promise<'ok' | 'retry' | 'drop'> => {
  if (!navigator.onLine) return 'retry';
  const region = duelRegion();
  const url = `${api}/v1/feedback${region ? `?forceFunctionRegion=${encodeURIComponent(region)}` : ''}`;
  const t = token();
  try {
    const res = await fetch(url, {
      method: 'POST',
      keepalive: true,
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-futasaku-client-version': DUEL_CLIENT_VERSION,
        'x-futasaku-rules-version': CURRENT_RULES_VERSION,
        ...(t ? { authorization: `Bearer ${t}` } : {}),
      },
      body: JSON.stringify(p),
    });
    if (res.ok) return 'ok';
    // Refused for good (bad input) or rate limited: never retry in a loop.
    return res.status >= 500 ? 'retry' : 'drop';
  } catch {
    return 'retry';
  }
};

const CSS = `
${glassBaseCss('.fb-glass')}
.fb-glass { z-index:95; left:50%; top:50%; transform:translate(-50%,-50%); box-sizing:border-box; width:min(var(--menu-glass-w,420px), 420px, calc(100vw - 20px));
  max-height:var(--dialog-max-h, calc(100dvh - 32px)); overflow:auto; padding:4px 16px 16px; display:flex; flex-direction:column; gap:12px; }
.fb-glass[hidden], .fb-scrim[hidden] { display:none !important; }
.fb-scrim { z-index:94; }
/* Words stand straight on it with the menu's big logo behind: a shade deeper than a sheet of keys. */
.fb-glass { background:rgba(8,10,10,.66); }
/* The head every window has: the title on the centre line, its cross in the corner. */
.fb-glass .fb-head { display:grid; grid-template-columns:44px minmax(0,1fr) 44px; align-items:center; min-height:52px; margin-inline:-10px; }
.fb-glass h2 { grid-column:2; margin:0; text-align:center; font:var(--w-display,700) var(--window-title,1.4rem)/1.15 var(--font-display,Georgia,serif); letter-spacing:-.012em; color:#f0e9dc; }
.fb-glass .fb-close { width:44px; height:44px; display:grid; place-items:center; padding:0; border:0; border-radius:9px; background:none; color:#cfc6ac; cursor:pointer; }
.fb-glass .fb-close svg { width:20px; height:20px; }
.fb-glass p { margin:0; color:#e2d4b4; line-height:1.45; }
.fb-glass .fb-small { font-size:12px; color:#b7a98a; }
.fb-glass textarea { width:100%; box-sizing:border-box; min-height:110px; resize:vertical; border-radius:10px; padding:12px;
  border:0; box-shadow:inset 0 1px 3px rgba(0,0,0,.5); background:rgba(242, 237, 228,.05); color:#f0e9dc;
  /* 16px is a FLOOR, not a style choice (owner, 2026-10-26: chat "zooms in awkwardly when
     entering text box ... should never happen on any phone"). iOS Safari zooms the whole page
     when a focused text field computes under 16px, and the page then stays zoomed after the
     keyboard closes. Every text-entry control in this app must therefore be at least 16px. */
  font:400 16px/1.4 var(--font-ui,'Fragment Mono',ui-monospace,monospace); }
.fb-glass textarea:focus-visible { outline:1px solid #e8ddc5a6; outline-offset:0; }
.fb-glass .fb-actions { display:grid; }
/* On a phone held sideways the form is taller than the screen and scrolls: its key stays in view at
   its foot (owner, 2026-12-12: a window's way out must never be hidden), the cross at its head. */
@media (max-height:520px) { .fb-glass .fb-actions { position:sticky; bottom:0; margin:-8px -16px -16px; padding:8px 16px 16px; background:#0b0d0d; } .fb-glass .fb-head { position:sticky; top:-4px; z-index:1; background:#0b0d0d; } }
.fb-glass .fb-status { text-align:center; color:#e8ddc5; }
.fb-glass .fb-status:empty { display:none; }
.fb-glass .fb-status[data-tone='bad'] { color:#e0735c; }
.large-text .fb-glass p, .large-text .fb-glass li { font-size:16px; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/** One glass sheet over a scrim; closes on Escape or a tap outside. */
const sheet = (id: string, label: string, onClose?: () => void) => {
  const scrim = el('div', 'scrim fb-scrim');
  const panel = el('section', 'fb-glass');
  panel.id = id;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', label);
  panel.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape
  scrim.hidden = panel.hidden = true;
  document.body.append(scrim, panel);
  let opener: HTMLElement | null = null;
  // What the player sees, not whether a fade has finished: a sheet on its way out is shut.
  let shown = false;
  const close = () => {
    if (!shown) return;
    shown = false;
    // It leaves the way every other sheet does (it used to blink off): the backdrop lifts with it,
    // and a sheet that grew out of a key folds back into it. A reopen mid-fade keeps both.
    exitSurface(scrim, { travel: 0, scale: 1, onDone: () => { if (!shown) scrim.hidden = true; } });
    leaveToKey(panel, { onDone: () => { if (!shown) panel.hidden = true; } });
    if (opener?.getClientRects().length) opener.focus({ preventScroll: true });
    opener = null;
    onClose?.();
  };
  scrim.addEventListener('click', close);
  panel.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
    if (e.key === 'Tab') {
      const controls = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled)')]
        .filter((control) => control.getClientRects().length);
      const first = controls[0];
      const last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  return {
    panel,
    open: () => {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      shown = true;
      scrim.hidden = panel.hidden = false;
      enterSurface(scrim, { travel: 0, scale: 1, duration: 150 });
      if (!growFromKey(panel, pressedKey())) enterSurface(panel);
    },
    close,
    isOpen: () => shown,
  };
};

let mounted = false;

export const mountFeedback = (): void => {
  if (mounted) return;
  mounted = true;
  const api = duelApiUrl();
  const queue = createQueue(browserStorage());
  const style = el('style');
  style.textContent = CSS;
  document.head.append(style);

  const submit = async (kind: FeedbackKind, message: string, extra: Record<string, unknown> = {}): Promise<'ok' | 'queued' | 'failed'> => {
    if (!api) return 'failed';
    const payload: FeedbackPayload = { kind, message, build: buildId(), context: { ...context(), ...extra } };
    const r = await send(api, payload);
    if (r === 'ok') return 'ok';
    if (r === 'retry') {
      queue.push(payload);
      return 'queued';
    }
    return 'failed';
  };

  // ---- crashes: silent, deduplicated, at most 5 per page load ----
  const gate = createCrashGate(5);
  const crash = (message: string, stack: string) => {
    try {
      if (!api || !gate(message, stack)) return;
      crashMessages.push(message.slice(0, 200));
      void submit('crash', message.slice(0, 500), { stack: cleanStack(stack, location.origin) });
    } catch {
      /* reporting must never cause a second error */
    }
  };
  window.addEventListener('error', (e) => crash(e.message || String(e.error ?? ''), (e.error as Error | undefined)?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: unknown; stack?: unknown } | undefined;
    crash(String(r?.message ?? r ?? 'unhandled rejection'), String(r?.stack ?? ''));
  });

  // Anything saved while offline goes out now and whenever the connection comes back.
  const flush = () => {
    if (api) void queue.flush((p) => send(api, p));
  };
  flush();
  window.addEventListener('online', flush);

  // ---- the beta line on the main menu (between the wordmark and the buttons) ----
  // The element is in the markup in source order (logo → beta line → PLAY …), so its seen, tab and
  // screen-reader order is right before any JS runs. It is a quiet version line, not a fourth button
  // (owner, 2026-10-20), on every channel. The menu's first layout has normally painted it already
  // (./beta-line.ts); this paints it through the same function if not, and gives the link its sheet.
  let betaLink = paintBetaLine(document.getElementById('menu-beta'));
  if (betaLink) betaLink.dataset.owned = '1';

  // ---- "Report a problem" ----
  if (!api) {
    // A build with no server (offline only) has nowhere to send a report: the line keeps only the
    // version (the beta tester guide this link once opened was retired at the launch, 2026-12-14).
    // The faint publish number (build-tag.ts) stays where it is.
    const text = [...(betaLink?.parentElement?.childNodes ?? [])].find((n) => n.nodeType === 3);
    if (betaLink && text) { text.textContent = FEEDBACK.versionOnly(FEEDBACK.betaVersion); betaLink.remove(); }
    return;
  }
  const report = sheet('fb-report', FEEDBACK.title);
  const status = el('p', 'fb-status');
  status.setAttribute('role', 'status');
  const area = el('textarea');
  area.maxLength = 2000;
  area.placeholder = FEEDBACK.placeholder;
  area.setAttribute('aria-label', FEEDBACK.prompt);
  const sendBtn = el('button', 'btn primary', FEEDBACK.send);
  const closeBtn = el('button', 'fb-close');
  closeBtn.setAttribute('aria-label', FEEDBACK.close);
  closeBtn.innerHTML = ICONS.close!;
  for (const b of [sendBtn, closeBtn]) b.type = 'button';
  sendBtn.dataset.fb = 'send';
  const actions = el('div', 'fb-actions');
  actions.append(sendBtn);
  const head = el('header', 'fb-head');
  head.append(el('h2', '', FEEDBACK.title), closeBtn);
  report.panel.append(head, el('p', '', FEEDBACK.prompt), area, el('p', 'fb-small', FEEDBACK.attached), status, actions);
  closeBtn.addEventListener('click', () => report.close());
  area.addEventListener('input', () => {
    if (status.dataset.tone === 'bad') {
      status.textContent = '';
      status.dataset.tone = '';
    }
  });
  let busy = false;
  sendBtn.addEventListener('click', () => {
    if (busy) return;
    const text = area.value.trim();
    if (!text) {
      status.dataset.tone = 'bad';
      status.textContent = FEEDBACK.empty;
      area.focus();
      return;
    }
    busy = true;
    sendBtn.disabled = true;
    status.dataset.tone = '';
    status.textContent = FEEDBACK.sending;
    void submit('report', text).then((r) => {
      busy = false;
      sendBtn.disabled = false;
      if (r === 'failed') {
        status.dataset.tone = 'bad';
        status.textContent = FEEDBACK.failed;
        return;
      }
      status.textContent = r === 'ok' ? FEEDBACK.sent : FEEDBACK.queued;
      area.value = '';
      window.setTimeout(() => {
        if (report.isOpen()) report.close();
      }, 1400);
    });
  });
  const openReport = () => {
    // Close whichever menu sheet we came from, so the dialog is on top of the game, not the menu.
    document.querySelector<HTMLElement>('.sheet:not([hidden]) [data-close]')?.click();
    status.textContent = '';
    report.open();
    area.focus({ preventScroll: true });
  };

  // Entry points: the main-menu beta line, the pause menu (in a game) and Settings (anywhere).
  if (betaLink) {
    const fresh = betaLink.cloneNode(true) as HTMLButtonElement;
    fresh.addEventListener('click', openReport);
    betaLink.replaceWith(fresh);
    betaLink = fresh;
  }
  replayEarlyTap(betaLink);
  const button = (id: string, cls: string) => {
    const b = el('button', cls, FEEDBACK.open);
    b.type = 'button';
    b.id = id;
    b.dataset.fb = 'open';
    b.addEventListener('click', openReport);
    return b;
  };
  // The pause panel's tool row (owner, 2026-10-23): a flag key with its word, placed BEFORE Settings,
  // which stays the panel's last control.
  const tools = document.querySelector('#sheet-menu .gm-tools');
  const reportKey = el('button', 'gm-tool', '');
  reportKey.type = 'button';
  reportKey.id = 'gm-report';
  reportKey.dataset.fb = 'open';
  reportKey.setAttribute('aria-label', FEEDBACK.open);
  reportKey.innerHTML = `<span class="i" data-icon="flag">${ICONS.flag}</span><span class="gm-tool-word"></span>`;
  reportKey.querySelector('.gm-tool-word')!.textContent = FEEDBACK.openShort;
  reportKey.addEventListener('click', openReport);
  if (tools) tools.insertBefore(reportKey, document.getElementById('gm-settings'));
  const settingsBody = document.querySelector('#sheet-settings .sheet-body');
  settingsBody?.append(button('settings-report', 'btn ghost'));
};
