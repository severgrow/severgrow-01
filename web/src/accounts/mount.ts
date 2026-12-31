// ACCOUNTS — mounted once from main.ts (docs/online/ACCOUNTS.md and docs/online/EMAIL-ACCOUNTS.md). Email codes
// and Google where it helps: a one-time welcome before the first online visit, a line in the online hub for
// guests, and an Account block in Settings (sign out, delete my account). Offline play never sees any of it.
// Nothing shows until the Google provider is switched on in Supabase. A failure here can never break the game
// (every path is caught).
//
// Its parts: api.ts (the server and this device's identity), dom.ts (sheets and keys), policies.ts (privacy and
// terms), profiles.ts (yours and other players'); the flow that ties them together is here.
import { browserStorage } from '../../../server/src/client.js';
import { DISPLAY_NAME_MAX } from '../../../server/src/display-name.js';
import type { GoogleReturnStage } from '../../../src/google-return-metrics.js';
import { taggedName } from '../../../src/player-tag.js';
import { ACCOUNT, PRIVACY } from '../../../src/strings.js';
import { STORAGE_PREFIX } from '../channel.js';
import { retagPracticeStreaks } from '../logic/practice-streaks.js';
import { duelApiUrl } from '../online/config.js';
import { IDENTITY_STORAGE_KEY, notifyIdentityChanged, subscribeIdentityChanges } from '../online/identity.js';
import { retagSeedProofs } from '../online/seed-rewards.js';
import { googleSignInAllowed } from '../platform/platform.js';
import { windowHead } from '../ui/window-head.js';
import {
  apiPatch, apiPost, apiRequest, apiUrl, env, ERASED_NOTE_KEY, hasMatches, readIdentity,
  supabase, warmSignIn, writeIdentity,
} from './api.js';
import type { Identity } from './api.js';
import {
  asReturnTo, authorizeUrl, challengeFor, cleanSearch, clearAccount, clearNicknamePrompt, identityFromSignIn,
  isAccountStorageEvent, isCallbackHash, newVerifier, pendingNicknamePrompt, readAccount, readCallback,
  redirectTarget, savePending, setNicknamePrompt, signInMessage, takeFlash, takePending, WELCOME_KEY,
  writeAccount,
} from './core.js';
import type { ReturnTo } from './core.js';
import { ACCOUNTS_CSS, button, el, googleButton, sheet } from './dom.js';
import { authJson } from './email-auth.js';
import { mountEmailPanel } from './email-panel.js';
import { askMethods, emailRemembered, nextTry } from './methods.js';
import type { Methods } from './methods.js';
import { GOOGLE_HANDOVER_BACKOFF_MS, GOOGLE_HANDOVER_MS, GOOGLE_HANDOVER_RETRY_MS, transientHandOver } from './handover.js';
import { leaveFor } from './leaving.js';
import { paintAccountKey } from './menu-key.js';
import { mountPolicies } from './policies.js';
import { mountProfiles } from './profiles.js';
import { canReach } from './reachable.js';
import { SIGN_IN_RESUME_KEY, signInGate } from './sign-in-gate.js';
import { clearAccountBoundProgress } from './signout-reset.js';

let mounted = false;

export const mountAccounts = async (): Promise<void> => {
  if (mounted) return;
  mounted = true;
  const style = el('style');
  style.textContent = ACCOUNTS_CSS;
  document.head.append(style);

  const { openPrivacy, openTerms } = mountPolicies();

  const supa = supabase();
  // Only a real project (https) is asked about Google; local/test builds point at a placeholder
  // address and would just log a failed request. VITE_ACCOUNTS=on forces it (the local e2e), =off hides it.
  const flag = env().VITE_ACCOUNTS;
  if (!supa || !duelApiUrl() || flag === 'off' || (flag !== 'on' && !supa.url.startsWith('https://'))) return;
  const kv = browserStorage();

  const toast = el('div', 'acct-toast');
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.hidden = true;
  document.body.append(toast);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  const say = (text: string, bad = false) => {
    toast.textContent = text;
    toast.dataset.tone = bad ? 'bad' : '';
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 5200);
  };

  const signedIn = (): { email: string | null; identity: Identity } | null => {
    const id = readIdentity(kv);
    const acct = readAccount(kv);
    if (!id || !acct || acct.playerId !== id.playerId || id.kind !== 'account') return null;
    return { email: acct.email, identity: id };
  };
  const shownName = (id: Identity | null): string | null => (id?.displayName ? taggedName(id.displayName, id.playerId) : null);

  /**
   * Back where the player started: wait (up to 10 s) for the menu button to be ready, then tap it.
   * On the product menu the duel lobby is MOVED behind the PLAY submenu (web/src/main.ts), so the
   * entry can be present but not visible; opening that doorway first is part of finding it. A
   * button that is merely hidden in a background screen is still waited for, never force-clicked.
   */
  const go = (returnTo: ReturnTo) => {
    const id = ({ online: 'menu-online', settings: 'menu-settings', planet: 'menu-world', menu: null } as const)[returnTo];
    if (!id) return;
    // An email sign-in never left the page: the Planet, or the result card's own window, is still
    // there and has already read the new account. Only a trip away (Google) needs the way back.
    if (returnTo === 'planet' && ['online-world-screen', 'gameover'].some((screen) => document.getElementById(screen)?.hidden === false)) return;
    const until = Date.now() + 10_000;
    const retry = () => {
      if (Date.now() < until) setTimeout(tryTap, 150);
    };
    const tryTap = () => {
      const b = document.getElementById(id);
      const menu = document.getElementById('menu');
      if (!b || b.hidden || !menu) return retry();
      if (b.offsetParent === null) {
        // Not on screen: the product menu hides the lobby behind the PLAY submenu — open it.
        const play = document.getElementById('menu-play');
        if (play && !play.hidden && play.offsetParent !== null) play.click();
        return retry();
      }
      b.click();
    };
    tryTap();
  };

  // The verified session of a sign-in in progress, for THIS tab only (sessionStorage) and only for
  // a few minutes: it is what lets a reload mid-hand-over finish the sign-in on the first try.
  const RESUME_KEY = SIGN_IN_RESUME_KEY;
  const RESUME_MAX_AGE_MS = 5 * 60 * 1000;
  type Resume = { access: string; returnTo: ReturnTo; at: number };
  const saveResume = (r: Resume) => { try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(r)); } catch { /* blocked */ } };
  const dropResume = () => { try { sessionStorage.removeItem(RESUME_KEY); } catch { /* blocked */ } };
  const readResume = (): Resume | null => {
    try {
      const r = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? 'null') as Partial<Resume> | null;
      if (!r || typeof r.access !== 'string' || typeof r.at !== 'number') return null;
      if (Date.now() - r.at > RESUME_MAX_AGE_MS) { dropResume(); return null; }
      return { access: r.access, returnTo: asReturnTo(r.returnTo), at: r.at };
    } catch { return null; }
  };

  let openingGoogle = false;
  // NO STANDALONE SPECIAL CASE (owner, 2026-11-21): a Home Screen app signs in with Google exactly
  // like the browser does. A refusal here ("open FUTASAKU in Safari") was added on 2026-11-20 on an
  // ASSUMPTION that iOS could not finish OAuth in a standalone app; the owner then showed that live
  // — which has no such check — signs in fine from the Home Screen. The block was our own
  // regression, not a platform limit. Do not reintroduce one without a device-verified failure.
  const start = async (returnTo: ReturnTo, btn: HTMLButtonElement | null, status: HTMLElement | null) => {
    if (openingGoogle) return;
    warmSignIn();
    openingGoogle = true; // held through the question below, so a second tap cannot start a second one
    if (!await canReach(apiUrl('/v1/health'))) {
      openingGoogle = false;
      if (status) {
        status.textContent = ACCOUNT.offline;
        status.dataset.tone = 'bad';
      } else say(ACCOUNT.offline, true);
      return;
    }
    const verifier = newVerifier();
    if (!savePending(kv, { verifier, returnTo, at: Date.now() })) {
      openingGoogle = false;
      say(ACCOUNT.unavailable, true);
      return;
    }
    dropResume();
    if (btn) btn.disabled = true;
    if (status) {
      status.textContent = ACCOUNT.opening;
      status.dataset.tone = '';
    }
    const stayed = () => {
      openingGoogle = false;
      if (btn) btn.disabled = false;
      if (status) status.textContent = '';
    };
    try {
      const google = authorizeUrl(supa.url, redirectTarget(location), await challengeFor(verifier));
      leaveFor(() => {
        // Each trip carries its own note: a first trip the browser lost can have used it up already (2026-12-31).
        savePending(kv, { verifier, returnTo, at: Date.now() });
        location.assign(google);
      }, (why) => {
        stayed();
        if (why === 'failed') showRecovery(ACCOUNT.unavailable, returnTo);
      });
    } catch {
      takePending(kv, Date.now());
      stayed();
      showRecovery(ACCOUNT.unavailable, returnTo);
    }
  };

  const menuLogin = document.getElementById('menu-login') as HTMLButtonElement | null;
  const idleMenuKey = () => {
    delete document.documentElement.dataset.googleReturn;
    if (menuLogin) paintAccountKey(menuLogin, shownName(signedIn()?.identity ?? null));
  };
  const recovery = sheet('acct-google-return', ACCOUNT.signInTitle);
  const recoveryText = el('p', 'acct-small');
  recoveryText.setAttribute('role', 'status');
  const recoveryRetry = button('btn acct-btn', ACCOUNT.signInRetry, 'google-return-retry');
  const recoveryClose = button('btn acct-btn', PRIVACY.close, 'google-return-close');
  const recoveryActions = el('div', 'acct-actions row');
  recoveryActions.append(recoveryClose, recoveryRetry);
  recovery.panel.append(windowHead(ACCOUNT.signInTitle, PRIVACY.close, () => recovery.close()).head, recoveryText, recoveryActions);
  let retryDestination: ReturnTo = 'menu';
  recoveryRetry.addEventListener('click', () => void start(retryDestination, recoveryRetry, recoveryText));
  recoveryClose.addEventListener('click', () => recovery.close());
  // ONE recovery sheet for every unfinished sign-in: a missing or expired callback, a provider that
  // refused, a server that did not answer. It always offers "Try Google again", because that is the
  // only thing that can help — including inside a Home Screen app, which signs in like any browser.
  const showRecovery = (message: string, returnTo: ReturnTo) => {
    retryDestination = returnTo;
    recoveryText.textContent = message;
    recoveryRetry.disabled = false;
    recovery.open();
  };

  /** The server's "what came across" (keep the best of both, 2026-11-18), read defensively. */
  const mergedFrom = (raw: unknown): { seeds: number; tiles: number; levels: number } | null => {
    if (!raw || typeof raw !== 'object') return null;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    const m = raw as Record<string, unknown>;
    return { seeds: n(m.seeds), tiles: n(m.tiles), levels: n(m.levels) };
  };
  // ---- the hand-over's patience: why 12 s and two retries, in ./handover.ts ----
  type Completion = { identity: Identity; returnTo: ReturnTo; welcome: Parameters<typeof signInMessage>[0]; formerToken: string | null };
  const completeSignIn = async (access: string, provider: 'google' | 'email', returnTo: ReturnTo, active = () => true): Promise<Completion> => {
    const checkActive = () => { if (!active()) throw new Error('account-cancelled'); };
    checkActive();
    let before = readIdentity(kv);
    // Establish a guest before an email upgrade so a lost first response can recover the same player.
    if (provider === 'email' && !before) {
      const guest = await apiPost('/v1/guests', {}, null);
      checkActive();
      const identity = guest.ok ? identityFromSignIn(guest.json) : null;
      if (!identity || !writeIdentity(kv, identity)) throw new Error('account-storage-failed');
      before = identity;
    }
    const handOver = (timeoutMs?: number) => apiRequest('POST', `/v1/auth/${provider}`, { accessToken: access }, before?.token ?? null, timeoutMs)
      .catch(() => ({ ok: false, status: 0, json: {} as Record<string, unknown> }));
    let res = await handOver(provider === 'google' ? GOOGLE_HANDOVER_MS : undefined);
    checkActive();
    if (provider === 'google') {
      // A transient failure is "no answer at all" (status 0: an abort at the deadline, a silent
      // network, a failed CORS check) or any 5xx. A 4xx is the server's answer about this sign-in
      // and is never repeated (./handover.ts).
      for (const wait of GOOGLE_HANDOVER_BACKOFF_MS) {
        if (!transientHandOver(res.status)) break;
        await new Promise((resolve) => setTimeout(resolve, wait));
        checkActive();
        res = await handOver(GOOGLE_HANDOVER_RETRY_MS);
        checkActive();
      }
    }
    const identity = res.ok ? identityFromSignIn(res.json) : null;
    if (identity?.kind !== 'account') {
      if (res.status === 401) throw new Error('account-session-expired');
      // Status 0 means the server never answered, so the sheet must say that (ACCOUNT.signInNoAnswer)
      // rather than the vague "did not finish", which is for a server that answered and refused.
      throw new Error(res.status === 0 ? 'account-exchange-silent' : 'account-exchange-failed');
    }
    const previousAccount = readAccount(kv);
    if (!writeAccount(kv, { provider, email: typeof res.json.email === 'string' ? res.json.email : null, playerId: identity.playerId }))
      throw new Error('account-storage-failed');
    if (!writeIdentity(kv, identity)) {
      if (previousAccount) writeAccount(kv, previousAccount);
      else clearAccount(kv);
      throw new Error('account-storage-failed');
    }
    // Commit the hand-over and paint the nickname before optional reads or other surfaces refresh.
    idleMenuKey();
    try { kv?.set(WELCOME_KEY, '1'); } catch { /* the identity is already committed */ }
    if (res.json.outcome === 'created' || res.json.outcome === 'linked' || (before?.kind === 'guest' && before.playerId === identity.playerId))
      setNicknamePrompt(kv, identity.playerId);
    if (kv && before?.kind === 'guest' && before.playerId !== identity.playerId) {
      // Seeds AND Practice streaks: both were earned under the guest id on this device. Without a
      // retag they would sit under a dead key while the signed-in sheet reads the empty account
      // bucket (Seeds already had this; streaks matched it on the post-integration audit).
      retagSeedProofs(kv, before.playerId, identity.playerId);
      retagPracticeStreaks(kv, before.playerId, identity.playerId);
    }
    dropResume();
    notifyIdentityChanged(identity);
    window.dispatchEvent(new Event('futasaku:identity'));
    void authJson(`${supa.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: supa.key, authorization: `Bearer ${access}` } }).catch(() => undefined);
    return { identity, returnTo, formerToken: before?.token ?? null, welcome: {
      outcome: res.json.outcome, name: shownName(identity) ?? '', beforePlayerId: before?.playerId ?? null,
      afterPlayerId: identity.playerId, guestHadMatches: null, merged: mergedFrom(res.json.merged),
    } };
  };
  const showWelcome = ({ identity, welcome, formerToken }: Completion) => {
    say(signInMessage(welcome));
    if (formerToken && !welcome.merged && welcome.outcome === 'signed-in' && welcome.beforePlayerId !== identity.playerId) {
      void hasMatches(formerToken).then((guestHadMatches) => {
        if (guestHadMatches === false && signedIn()?.identity.token === identity.token && !toast.hidden)
          say(signInMessage({ ...welcome, guestHadMatches }));
      });
    }
  };

  // A verified session can resume after an external reload, even though sign-in itself stays in place.
  let bootSignIn: Completion | null = null;
  const callback = readCallback(location.search, location.hash);
  const resumed = callback ? null : readResume();
  if (callback || resumed) {
    const pending = callback ? takePending(kv, Date.now()) : null;
    const returnTo = pending?.returnTo ?? resumed?.returnTo ?? 'menu';
    if (menuLogin) {
      menuLogin.textContent = ACCOUNT.signingIn;
      menuLogin.setAttribute('aria-label', ACCOUNT.signingIn);
      menuLogin.setAttribute('aria-busy', 'true');
      menuLogin.disabled = true;
      menuLogin.hidden = false;
    }
    if (document.documentElement.dataset.googleReturn !== 'pending') warmSignIn();
    if (callback) history.replaceState(history.state, '', location.pathname + cleanSearch(location.search) + (isCallbackHash(location.hash) ? '' : location.hash));
    let stage: GoogleReturnStage = 'callback';
    const started = performance.now();
    let tokenMs: number | undefined;
    let handoverMs: number | undefined;
    try {
      if (callback && !pending) {
        stage = 'missing-pending';
        throw new Error('account-pending-missing');
      }
      if (callback && 'error' in callback) throw new Error('account-provider-cancelled');
      let access = resumed?.access;
      if (callback && 'code' in callback && pending) {
        stage = 'token-exchange';
        const at = performance.now();
        try {
          const ex = await authJson(`${supa.url}/auth/v1/token?grant_type=pkce`, {
            method: 'POST',
            headers: { apikey: supa.key, 'content-type': 'application/json' },
            body: JSON.stringify({ auth_code: callback.code, code_verifier: pending.verifier }),
          }, fetch, 5000);
          if (ex.ok && typeof ex.json.access_token === 'string') access = ex.json.access_token;
        } finally { tokenMs = performance.now() - at; }
        if (!access) throw new Error('account-token-failed');
        saveResume({ access, returnTo, at: Date.now() });
      }
      stage = 'handover';
      if (!access) throw new Error('account-token-failed');
      const at = performance.now();
      try { bootSignIn = await completeSignIn(access, 'google', returnTo); }
      finally { handoverMs = performance.now() - at; }
      stage = 'success';
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      // WebKit can reject a request in the old document before the reload commits. Keep the
      // verified session on transient hand-over failure so the next document can resume it
      // (29aa3cdd). "Silent" is the same transient failure, only reported honestly below.
      if (stage !== 'handover' || (reason !== 'account-exchange-failed' && reason !== 'account-exchange-silent')) dropResume();
      if (reason === 'account-storage-failed') stage = 'storage';
      idleMenuKey();
      // A server that never answered (a hand-over that ran out of time, a silent network) is said
      // plainly; "did not finish" stays for an answer we could not use.
      showRecovery(stage === 'missing-pending' ? ACCOUNT.signInExpired
        : !navigator.onLine ? ACCOUNT.offline
        : reason === 'account-exchange-silent' ? ACCOUNT.signInNoAnswer
        : ACCOUNT.failed, returnTo);
    } finally {
      const metric = { stage, startedMs: Math.round(started), totalMs: Math.round(performance.now()),
        ...(tokenMs === undefined ? {} : { tokenMs: Math.round(tokenMs) }),
        ...(handoverMs === undefined ? {} : { handoverMs: Math.round(handoverMs) }) };
      performance.mark(`futasaku:google:${stage}`);
      const url = apiUrl('/v1/auth/google/metrics');
      if (url) void fetch(url, { method: 'POST', body: JSON.stringify(metric), credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true }).catch(() => undefined);
    }
  }
  signInGate.settle();
  if (bootSignIn) showWelcome(bootSignIn);

  // ---- 2. Supported sign-in methods (one shared settings request). ----
  const askWaysIn = () => askMethods(
    authJson(`${supa.url}/auth/v1/settings`, { headers: { apikey: supa.key } }),
    authJson(apiUrl('/v1/auth/methods')!), kv);
  let methods = askWaysIn();
  // Inside the iPhone and Android apps only the email code is offered (platform.ts says why).
  const waysIn = (m: Methods) => (m.google && googleSignInAllowed()) || m.email;
  // Nobody answered (a phone in flight mode): the key stays where it was painted, and the question is asked
  // again when the connection returns or the key is pressed. A press that gets its answer then opens sign-in.
  while (!bootSignIn && !signedIn()) {
    const m = await methods;
    if (m.answered || waysIn(m)) break;
    const pressed = menuLogin?.dataset.earlyClick !== undefined;
    if (pressed) { delete menuLogin!.dataset.earlyClick; say(navigator.onLine ? ACCOUNT.signInNoAnswer : ACCOUNT.offline, true); }
    await nextTry({ key: menuLogin, win: window, doc: document });
    methods = askWaysIn();
  }
  // A verified Google return already has a usable account. Capability discovery can finish later.
  const { google: googleOn, email: emailAvailable } = bootSignIn ? { google: true, email: emailRemembered(kv) } : await methods;
  // Inside the iPhone and Android apps only the email code is offered (platform.ts says why).
  const available = googleOn && googleSignInAllowed();
  const flash = takeFlash(kv);
  if (flash) {
    say(flash.text, flash.kind === 'failed');
    setTimeout(() => go(flash.returnTo), 0);
  }
  if (!available && !emailAvailable && !signedIn()) {
    // The menu may have painted the key early from the device's memory (./menu-key.ts); both ways in
    // are switched off, so take it away rather than leave a key that cannot work.
    if (menuLogin) { menuLogin.hidden = true; menuLogin.dataset.owned = '1'; }
    return;
  }
  document.body.classList.add('acct-on');

  const emailSheet = sheet('acct-email', ACCOUNT.emailTitle);
  let emailReturnTo: ReturnTo = 'menu';
  const emailGoogle = googleButton('email-google'); emailGoogle.hidden=!available;
  emailGoogle.addEventListener('click',()=>void start(emailReturnTo,emailGoogle,null));
  const emailPanel = mountEmailPanel(emailSheet.panel,{supabase:supa,alternative:emailGoogle,
    complete: async (access, active) => {
      const completed = await completeSignIn(access, 'email', emailReturnTo, active);
      emailPanel.clearVerifiedDraft();
      emailSheet.close();
      showWelcome(completed);
      if (pendingNicknamePrompt(kv) === completed.identity.playerId) openNickname(true, completed.returnTo);
      else go(completed.returnTo);
    }, close:()=>emailSheet.close()});
  const openEmail = (returnTo:ReturnTo) => {
    warmSignIn();
    welcome.close(); emailReturnTo=returnTo; emailPanel.reset(); emailSheet.open(()=>emailPanel.cancel());
    emailSheet.panel.querySelector<HTMLInputElement>('input:not([hidden])')?.focus({preventScroll:true});
  };
  const emailButton = (returnTo:ReturnTo) => {
    const b=button('btn acct-btn',ACCOUNT.continueEmail,`${returnTo}-email`);
    b.hidden=!emailAvailable; b.addEventListener('click',()=>openEmail(returnTo)); return b;
  };

  /** Privacy and Terms, side by side, wherever the game asks someone to sign in. */
  const privacyLink = () => {
    const link = (label: string, id: string, open: () => void) => {
      const b = button('acct-linkbtn', label, id);
      b.addEventListener('click', () => {
        welcome.close();
        confirmSheet.close();
        open();
      });
      return b;
    };
    const row = el('div', 'acct-legal');
    row.append(link(ACCOUNT.privacy, 'privacy', openPrivacy), link(ACCOUNT.terms, 'terms', openTerms));
    return row;
  };

  // ---- 3. the one-time welcome before the first online visit ----
  const welcome = sheet('acct-welcome', ACCOUNT.welcomeTitle);
  const confirmSheet = sheet('acct-confirm', ACCOUNT.deleteTitle);
  // The nickname step reuses the same glass panel. Its contents are rebuilt each time it opens.
  const nickSheet = sheet('acct-nickname', ACCOUNT.nicknameTitle);
  {
    const status = el('p', 'acct-status');
    status.setAttribute('role', 'status');
    const g = googleButton('welcome-google'); g.hidden=!available;
    // PLAY AS GUEST IS THE FIRST WELCOME'S PRIMARY (owner, 2026-11-20): the one suggested key, with
    // the menu's own line and glow, so the quickest way in is also the visually obvious one. Google and email stay quiet secondary keys.
    const guest = button('btn acct-btn primary suggest', ACCOUNT.playAsGuest, 'welcome-guest');
    const actions = el('div', 'acct-actions');
    actions.append(emailButton('online'), g, guest);
    welcome.panel.append(windowHead(ACCOUNT.welcomeTitle, PRIVACY.close, () => welcome.close()).head, el('p', '', ACCOUNT.welcomeBody), actions, status, privacyLink());
    g.addEventListener('click', () => void start('online', g, status));
    guest.addEventListener('click', () => {
      try {
        kv?.set(WELCOME_KEY, '1');
      } catch {
        /* fine */
      }
      welcome.close();
      document.getElementById('menu-online')?.click();
    });
  }
  const welcomeSeen = (): boolean => {
    try {
      return kv?.get(WELCOME_KEY) === '1';
    } catch {
      return true; // storage blocked: never nag
    }
  };
  document.getElementById('menu-online')?.addEventListener(
    'click',
    (e) => {
      if (signedIn() || welcomeSeen()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      welcome.open();
    },
    true,
  );

  // ---- 4. a line for guests at the top of the online hub ----
  const hubHead = document.querySelector('#online-hub .online-head');
  const hub = el('div', 'online-card');
  hub.id = 'acct-hub';
  {
    const status = el('p', 'acct-status');
    status.setAttribute('role', 'status');
    const g = googleButton('hub-google'); g.hidden=!available;
    hub.append(el('p', 'muted small', ACCOUNT.hubGuest), emailButton('online'), g, status);
    g.addEventListener('click', () => void start('online', g, status));
    hubHead?.after(hub);
  }

  // ---- 4b. the main menu's account key: SIGN IN when signed out, the player's NAME when signed in --
  // Owner brief (2026-10-21): the menu's bottom row is two keys — this one on the left, Settings on
  // the right. Signed out it reads SIGN IN and starts the one Google flow (`start`, tagged 'menu', so
  // a fresh sign-in lands back on the menu). Signed in it reads the player's NAME and opens their
  // profile. It reuses `signedIn` and `shownName`: no second sign-in path, no second identity read.
  const { openProfile, close: closeProfile, isOpen: profileIsOpen } = mountProfiles({ kv, signedIn, menuLogin });
  menuLogin?.addEventListener('click', () => {
    if (signedIn()) openProfile();
    else {
      const back = asReturnTo(menuLogin.dataset.returnTo); // set by ask-sign-in.ts for one press
      if (emailAvailable) openEmail(back);
      else void start(back, menuLogin, null);
    }
  });

  // ---- 5. the Account block in Settings ----
  // Settings is essentials only (owner, 2026-10-23); the account is one of them: its own last group.
  const box = el('div');
  box.id = 'acct-settings';
  const accountHead = el('h3', '', ACCOUNT.settingsTitle);
  document.querySelector('#sheet-settings .sheet-body')?.append(accountHead, box);

  const ask = (title: string, lines: readonly string[], yes: string, danger: boolean, run: (status: HTMLElement, yesBtn: HTMLButtonElement) => Promise<boolean>) => {
    confirmSheet.panel.textContent = '';
    confirmSheet.panel.setAttribute('aria-label', title);
    const status = el('p', 'acct-status');
    status.setAttribute('role', 'status');
    const ul = el('ul');
    for (const l of lines) ul.append(el('li', '', l));
    const no = button('btn acct-btn', ACCOUNT.cancel, 'confirm-no');
    const ok = button(danger ? 'btn acct-btn danger' : 'btn acct-btn', yes, 'confirm-yes');
    const actions = el('div', 'acct-actions row');
    actions.append(no, ok);
    confirmSheet.panel.append(windowHead(title, PRIVACY.close, () => confirmSheet.close()).head, ul, status, actions);
    no.addEventListener('click', () => confirmSheet.close());
    ok.addEventListener('click', () => {
      ok.disabled = no.disabled = true;
      status.textContent = ACCOUNT.working;
      status.dataset.tone = '';
      void run(status, ok).then((done) => {
        if (done) confirmSheet.close();
        else ok.disabled = no.disabled = false;
      });
    });
    confirmSheet.open();
  };

  const signOut = () =>
    ask(ACCOUNT.signOutTitle, [ACCOUNT.signOutBody], ACCOUNT.signOut, false, async () => {
      try {
        kv?.remove(IDENTITY_STORAGE_KEY);
        kv?.remove('severgrow.duel.session.v1');
        kv?.remove(WELCOME_KEY);
      } catch {
        /* storage blocked */
      }
      clearAccount(kv);
      // The campaign place belongs to the account: the reloaded page is a fresh guest at level 1.
      clearAccountBoundProgress(kv);
      location.reload();
      return true;
    });

  /**
   * DELETE MY ACCOUNT / DELETE MY DATA (official launch, owner 2026-12-14). The server erases the
   * player (server/src/accounts/erase.ts) and every token of it stops working, this device's too, so
   * the device then forgets the identity exactly like Sign out and reloads as a new guest. The note
   * survives the reload in sessionStorage. A server from before the erase route answers 404: a
   * signed-in player then gets the old unlink, so the key never stops working mid-deploy.
   */
  const erase = async (token: string): Promise<boolean> => {
    let res = await apiPost('/v1/me/erase', {}, token);
    const provider = readAccount(kv)?.provider;
    if (res.status === 404 && provider) res = await apiPost(`/v1/auth/${provider}/delete`, {}, token);
    if (!res.ok) return false;
    try {
      kv?.remove(IDENTITY_STORAGE_KEY);
      kv?.remove('severgrow.duel.session.v1');
      kv?.remove(WELCOME_KEY);
    } catch {
      /* storage blocked */
    }
    clearAccount(kv);
    clearAccountBoundProgress(kv);
    try {
      sessionStorage.setItem(ERASED_NOTE_KEY, '1');
    } catch {
      /* no session storage: the reload simply shows no note */
    }
    location.reload();
    return true;
  };
  const eraseWith = (token: () => string | null) => async (status: HTMLElement) => {
    const t = token();
    if (!t) return true;
    try {
      if (await erase(t)) return true;
    } catch {
      /* offline or the server is away: said below */
    }
    status.textContent = navigator.onLine ? ACCOUNT.unavailable : ACCOUNT.offline;
    status.dataset.tone = 'bad';
    return false;
  };
  const deleteAccount = () =>
    ask(ACCOUNT.deleteTitle, ACCOUNT.deleteLines, ACCOUNT.deleteConfirm, true, eraseWith(() => signedIn()?.identity.token ?? null));
  const deleteGuestData = () =>
    ask(ACCOUNT.deleteGuestTitle, ACCOUNT.deleteGuestLines, ACCOUNT.deleteConfirm, true, eraseWith(() => readIdentity(kv)?.token ?? null));

  /**
   * Choose a name. AFTER THE SIGN-IN THAT FORMED THE ACCOUNT it is required (owner, 2026-10-28: "if
   * someone creates an account they have to type in their nickname" — the generated nature names
   * are for guests): the box starts empty, and it comes back until a name is saved. The guest
   * exit signs out locally and leaves the naming step pending. FROM SETTINGS it is the optional
   * rename, prefilled. The server re-checks the name (server/src/display-name.ts); this only reports.
   */
  const submitNickname = async (
    input: HTMLInputElement, status: HTMLElement, save: HTMLButtonElement, back: HTMLButtonElement,
    returnTo: ReturnTo, required: boolean,
  ) => {
    const s = signedIn();
    if (!s || save.disabled) return;
    const stillNaming = () => input.isConnected && signedIn()?.identity.token === s.identity.token;
    if (input.value.trim().length === 0) {
      status.textContent = ACCOUNT.nicknameError;
      status.dataset.tone = 'bad';
      input.focus({ preventScroll: true });
      return;
    }
    save.disabled = true;
    back.disabled = !required;
    status.textContent = ACCOUNT.working;
    status.dataset.tone = '';
    try {
      const res = await apiPatch('/v1/players/me', { displayName: input.value }, s.identity.token);
      if (!stillNaming()) return;
      const player = res.ok ? (res.json.player as { displayName?: unknown } | undefined) : undefined;
      if (!player || typeof player.displayName !== 'string') throw new Error(res.status === 400 ? 'invalid-name' : 'service-unavailable');
      // Keep this device's identity honest, so Settings and the lobby show the NEW name at once.
      // The #tag is derived from the player id, so it is untouched and stays exactly as it was.
      writeIdentity(kv, { ...s.identity, displayName: player.displayName });
      notifyIdentityChanged({ ...s.identity, displayName: player.displayName });
      if (pendingNicknamePrompt(kv) === s.identity.playerId) clearNicknamePrompt(kv);
      nickSheet.close();
      renderSettings();
      say(ACCOUNT.nicknameSaved);
      go(returnTo);
    } catch (error) {
      if (!stillNaming()) return;
      status.textContent = !navigator.onLine ? ACCOUNT.offline : error instanceof Error && error.message === 'invalid-name' ? ACCOUNT.nicknameError : ACCOUNT.unavailable;
      status.dataset.tone = 'bad';
      save.disabled = false;
      back.disabled = false;
    }
  };

  const openNickname = (required = false, returnTo: ReturnTo = 'menu') => {
    const s = signedIn();
    if (!s) return;
    nickSheet.panel.textContent = '';
    const status = el('p', 'acct-status');
    status.setAttribute('role', 'status');
    const input = el('input', 'acct-input');
    input.type = 'text';
    // The server's own limit, imported rather than repeated: 8 on NEW names and renames (owner,
    // 2026-10-30). A legacy longer name may still be stored on this device; typing over it counts
    // as a new name, and the server refuses anything past the same bound.
    input.maxLength = DISPLAY_NAME_MAX;
    // A new account types its own name: the generated guest name is never offered as a suggestion.
    input.value = required ? '' : s.identity.displayName ?? '';
    input.placeholder = ACCOUNT.nicknamePlaceholder;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-label', ACCOUNT.nicknamePlaceholder);
    const save = button('btn acct-btn', ACCOUNT.nicknameSave, 'nickname-save');
    const back = required
      ? button('btn acct-btn', ACCOUNT.nicknameGuest, 'nickname-guest')
      : button('btn acct-btn', ACCOUNT.nicknameSkip, 'nickname-skip');
    const actions = el('div', 'acct-actions row');
    actions.append(back, save);
    nickSheet.panel.append(windowHead(ACCOUNT.nicknameTitle, PRIVACY.close, required ? null : () => nickSheet.close()).head, el('p', '', required ? ACCOUNT.nicknameRequiredBody : ACCOUNT.nicknameBody), input, status, actions);
    back.addEventListener('click', () => {
      if (required && signedIn()?.identity.playerId === s.identity.playerId) {
        // A linked guest's old token may now belong to the account. Start from a genuinely
        // signed-out device and leave local lessons and the pending nickname in storage.
        try {
          if (!kv) throw new Error('storage-unavailable');
          kv.remove(IDENTITY_STORAGE_KEY);
        } catch {
          status.textContent = ACCOUNT.unavailable;
          status.dataset.tone = 'bad';
          return;
        }
        clearAccount(kv);
        toast.hidden = true;
        notifyIdentityChanged(null);
        window.dispatchEvent(new Event('futasaku:identity'));
      }
      nickSheet.close();
      if (required) {
        document.querySelector<HTMLElement>('#sheet-settings:not([hidden]) [data-close]')?.click();
        document.querySelector<HTMLElement>('#play-menu:not([hidden]) #play-back')?.click();
        document.getElementById('menu-play')?.focus({ preventScroll: true });
      }
    });
    save.addEventListener('click', () => void submitNickname(input, status, save, back, returnTo, required));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        void submitNickname(input, status, save, back, returnTo, required);
      }
    });
    nickSheet.open(undefined, { locked: required });
    // Start in the name field so focus reaches the player’s first action.
    input.focus({ preventScroll: true });
  };

  const renderSettings = () => {
    box.textContent = '';
    const s = signedIn();
    const id = s?.identity ?? readIdentity(kv);
    const name = shownName(id);
    if (name) box.append(el('p', 'acct-who', ACCOUNT.youAre(name)));
    if (s) {
      box.append(el('p', 'muted small', ACCOUNT.signedIn(s.email,readAccount(kv)?.provider)));
      // The Settings entry for the name: reuses the same sheet as the first-login step.
      const nameRow = el('div', 'acct-actions row');
      const rename = button('btn acct-btn', ACCOUNT.nicknameSettings, 'change-nickname');
      rename.addEventListener('click', () => openNickname());
      const row = el('div', 'acct-actions');
      const out = button('btn acct-btn', ACCOUNT.signOut, 'sign-out');
      const del = button('btn acct-btn danger', ACCOUNT.deleteAccount, 'delete');
      out.addEventListener('click', signOut);
      del.addEventListener('click', deleteAccount);
      nameRow.append(rename, out);
      row.append(del);
      box.append(nameRow);
      box.append(row);
    } else {
      const status = el('p', 'acct-status');
      status.setAttribute('role', 'status');
      const g = googleButton('settings-google'); g.hidden=!available;
      g.addEventListener('click', () => void start('settings', g, status));
      box.append(el('p', 'muted small', ACCOUNT.guestNote), emailButton('settings'), g, status);
      // A guest that has been online holds data on the server too: its own way to delete it.
      if (id?.token) {
        const row = el('div', 'acct-actions row');
        const del = button('btn acct-btn danger', ACCOUNT.deleteGuestData, 'delete-data');
        del.addEventListener('click', deleteGuestData);
        row.append(del);
        box.append(row);
      }
    }
    const p = privacyLink();
    p.style.alignSelf = 'flex-start';
    p.style.marginLeft = '-8px'; // the links' own 8px of touch room hangs outside: the words start on the column's edge
    box.append(p);
  };

  const refresh = () => {
    hub.hidden = signedIn() !== null;
    // The main menu's LEFT footer key follows the account state (owner brief, 2026-10-21): a guest
    // sees SIGN IN and the key starts the Google flow; a signed-in player sees their NAME and the key
    // opens the profile. It is hidden only when this Google branch is skipped entirely, so a channel
    // with no sign-in never shows a dead key. `shownName` is the same name Settings and the lobby use.
    if (menuLogin) {
      const s = signedIn();
      const name = s ? shownName(s.identity) : null;
      // This branch only runs once Google is known to be on, so the key is live in both states:
      // SIGN IN for a guest, the player's name when signed in. (Channels/builds where the Google
      // branch never runs keep the markup's hidden key, so no dead key is ever shown.) The menu's
      // first layout already painted it the same way (./menu-key.ts); from here this module owns it.
      paintAccountKey(menuLogin, name);
      menuLogin.dataset.owned = '1';
    }
    // A sign-out reloads the page, but storage can also change under us; never leave a profile open
    // for an identity this device no longer has.
    if (profileIsOpen() && signedIn() === null) closeProfile();
  };
  renderSettings();
  refresh();
  try {
    if (sessionStorage.getItem(ERASED_NOTE_KEY)) {
      sessionStorage.removeItem(ERASED_NOTE_KEY);
      say(ACCOUNT.deleted);
    }
  } catch {
    /* no session storage */
  }
  // A tap on the early-painted key, made before this module arrived, is honoured now.
  if (menuLogin?.dataset.earlyClick) {
    delete menuLogin.dataset.earlyClick;
    menuLogin.click();
  }
  // ---- 6. the new account's name step, right after the sign-in that formed this account ----
  // A reload or a later sign-in with the same account brings the pending step back.
  const pendingNickname = pendingNicknamePrompt(kv);
  if (pendingNickname && signedIn()?.identity.playerId === pendingNickname) openNickname(true, bootSignIn?.returnTo);
  else if (bootSignIn) go(bootSignIn.returnTo);
  // The lobby rewrites identity (first guest, link codes, a 401 reset); keep both views honest.
  for (const id of ['menu-settings', 'gm-settings']) document.getElementById(id)?.addEventListener('click', () => setTimeout(renderSettings, 0));
  document.getElementById('menu-online')?.addEventListener('click', () => setTimeout(refresh, 0));
  // Another tab's sign-in or sign-out (keys carry the channel prefix: isAccountStorageEvent), and an
  // identity written in THIS tab (the browser fires no storage event for its own writes).
  window.addEventListener('storage', (e) => {
    if (isAccountStorageEvent(e.key, STORAGE_PREFIX)) {
      renderSettings();
      refresh();
    }
  });
  subscribeIdentityChanges(() => { renderSettings(); refresh(); });
};
