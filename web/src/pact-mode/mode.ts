// PACT on /test (docs/PACT.md section 13): the mode itself, fetched only for a PACT match (the doorway
// is ./index.ts). Everything a PACT match adds to an ordinary offline match lives here:
//   the KEY       the cockpit's bulb key is lent to PACT for the match: the word PACT under one small
//                 lamp, lit by your own power (look.ts `keyLight`; owner, 2026-12-19)
//   the STRIP     three plates side by side between the board and the hand (./strip.ts): the pick, the
//                 use and the guess are all asked there, and the key opens it to look. On a computer
//                 the desk window's PACT pane is the same strip, always on show
//   the ASK       at the start of your turn 3 you pick. The match waits (the board and the hand stay
//                 in view, input is held) until you have
//   the AIM       a power that needs a tile lights the tiles it may go on (./aim.ts)
//   the MOMENTS   a guess, their power and a HOLD that stops a cut are staged in the strip's place and
//                 held long enough to read; the power itself plays on the board like any move
// The rules live in src/pact, the bots in src/bots/pact; run.ts holds the pure parts. The table and the
// match's position are stored in the same moment (Session.rebase), so a reload finds both.
// Nothing here runs at rest: moments are one-shot, and the match's own render calls `sync`.
import type { Player, State } from '../../../src/engine/index.js';
import { POWER_NUMBERS, POWER_USE, afterMove, canGuess, canUse, guess, mustPick, pick, seenPact, targetsOf, usePower } from '../../../src/pact/index.js';
import type { PactState, PowerId } from '../../../src/pact/index.js';
import type { Played, Session } from '../logic/session.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import type { DisplayEvent } from '../player/display-readout.js';
import type { KeyLoan } from '../player/help.js';
import { enterSurface } from '../ui/interface-motion.js';
import type { Sound } from '../ui/sound.js';
import { createAim } from './aim.js';
import { LED, POWER_WORDS, endLine, factsOf, guessWords, keyLabel, keyLight, stripView, theirUse, usedLine } from './look.js';
import type { KeyLight, StripKey, TableFacts } from './look.js';
import { actionFor, botUse, botWord, isPactRun, newPactRun, powerSteps } from './run.js';
import type { PactRun } from './run.js';
import { helpMarkup, lonePower, stripMarkup } from './strip.js';
import { stripBox } from './strip-box.js';
import { measureAtRest } from '../ui/at-rest.js';
import './pact-mode.css';

const HUMAN: Player = 0;
const BOT: Player = 1;
/**
 * How long a word at the table is held on screen (2026-12-18 player pass: the bot's call used to be one
 * LED word for 0.9 s, easy to miss). Reading time, not motion: Reduce motion keeps it and only drops
 * the slide. `name`: who and what; `verdict`: what it came to.
 */
const READ = { theirs: { name: 1100, verdict: 1600 }, mine: { name: 650, verdict: 1200 } } as const;
/** The strip stays this long after my word, so the lamp is seen to light on my own card. */
/** v3: pact-2.0 (powers), so everyone is told once. */
const HELP_SEEN_KEY = 'severgrow.pact.help.v3';

export type ModeHooks = {
  readonly session: () => Session | null;
  readonly sound: Sound;
  readonly soundOn: () => boolean;
  readonly reduceMotion: () => boolean;
  /** The LED display (smart cockpit); nothing when it is not mounted. */
  readonly led: (e: DisplayEvent) => void;
  readonly busy: () => boolean;
  /** Resolves when the match's animation queue is empty. */
  readonly idle: () => Promise<void>;
  readonly render: () => void;
  readonly save: () => unknown;
  /** Shows and saves a power as the move it is: app/play.ts `afterPlay`, with the log's words for it. */
  readonly played: (p: Played, by: Player, said: string) => void;
  /** The board's ground changed (a rock came or went): draw it again. */
  readonly groundChanged: () => void;
  /** The bot's turn was worked out for a position that is no longer on the table. */
  readonly replan: () => void;
  readonly scheduleBot: () => void;
  readonly setPregameHold: (on: boolean) => void;
  /** The cockpit's bulb key, which PACT borrows for its match (player/help.ts); null before it mounts. */
  readonly cockpitKey?: () => { lend: (loan: KeyLoan | null) => HTMLButtonElement } | null;
  /**
   * On a computer the desk window keeps the table on show (app/desk-window.ts): the key asks it to
   * bring the PACT pane forward instead of opening the window. True when it did.
   */
  readonly deskTable?: () => boolean;
};

type Store = { save: (run: PactRun) => void };

/** What a browser check may read: my own secret, and of theirs only what the table shows. */
export type PactSnapshot = {
  ask: 'pick' | null;
  /** The strip is open over the cockpit (never on a computer, where the desk window holds it). */
  open: boolean;
  offer: readonly PowerId[];
  mine: { power: PowerId | null; status: string };
  theirs: { picked: boolean; power: PowerId | null; status: string };
  guesses: { mine: { named: PowerId; right: boolean } | null; theirs: { named: PowerId; right: boolean } | null };
  can: { use: boolean; guess: boolean };
  /** The tiles lit on the board while a power is choosing one. */
  aim: string[];
  moving: boolean;
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export function createPactMode(hooks: ModeHooks, store: Store) {
  let run: PactRun | null = null;
  let playing = false;
  let quietWaiters: (() => void)[] = [];
  let match = 0;
  /** I am asked to pick, once it is on screen or on its way there; input is held while it stands. */
  let ask: 'pick' | null = null;
  /** An ask is on its way: the strip opens once the turn before it has landed. */
  let asking = false;
  let chosen: PowerId | null = null;
  let armed = false;
  let help = false;
  /** The power I took is on its way into the key: the lamp waits for it. */
  let dropping = false;
  /** A HOLD that has just stopped a cut: its moment plays once the move has landed. */
  let sprung: Player | null = null;

  const ps = (): PactState | null => run?.ps ?? null;
  const state = (): State | null => hooks.session()?.state ?? null;
  const led = (message: string, mode: DisplayEvent['mode'] = 'amber', duration = 1500, priority = 85) =>
    hooks.led({ message, priority, duration, mode });
  const snd = (f: (s: Sound) => void) => { if (hooks.soundOn()) try { f(hooks.sound); } catch { /* sound is a nicety */ } };
  const motion = () => !hooks.reduceMotion();

  // ---------- THE KEY: the cockpit's bulb, lent to PACT for the match ----------
  // The word PACT under one small lamp. The lamp shows my own power (look.ts `keyLight`); when it
  // changes it strikes once and settles (a light, never a movement, and never a loop).
  const face = el('span', 'pact-face', '<i class="pf-lamp"></i><b class="pf-word">PACT</b>');
  face.setAttribute('aria-hidden', 'true');
  let key: HTMLButtonElement | null = null;
  let light: KeyLight | '' = '';
  const lendKey = (): HTMLButtonElement | null => {
    if (key?.isConnected) return key;
    key = hooks.cockpitKey?.()?.lend({ face, label: () => label(), press: () => pressKey(), controls: 'pact-window' }) ?? null;
    light = '';
    return key;
  };
  const returnKey = () => {
    if (!key) return;
    delete key.dataset.pact;
    hooks.cockpitKey?.()?.lend(null);
    key = null;
    light = '';
  };
  const ready = () => { const p = ps(); const s = state(); return !!p && !!s && canUse(p, s, HUMAN); };
  const mine = () => { const p = ps(); return p ? seenPact(p, HUMAN, HUMAN) : null; };
  const label = () => keyLabel(mine(), keyLight(mine(), ready()));
  const paintKey = () => {
    const k = lendKey();
    if (dropping) return;
    const next = keyLight(mine(), ready());
    if (!k || next === light) return;
    const was = light;
    light = next;
    k.dataset.pact = next;
    k.setAttribute('aria-label', label());
    // it strikes for news, not each time my turn comes round
    if (was && motion() && !(was === 'live' && next === 'ready') && !(was === 'ready' && next === 'live')) {
      face.querySelector('.pf-lamp')?.animate([{ filter: 'brightness(2.6)', opacity: 1 }, { filter: 'brightness(1)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  };

  // ---------- what the strip knows ----------
  const facts = (): TableFacts | null => {
    const p = ps();
    const s = state();
    return p && s ? factsOf(p, s, HUMAN, { picking: ask === 'pick', chosen, armed }) : null;
  };

  // ---------- THE STRIP, drawn in the window over the cockpit or in the desk window's pane ----------
  type Place = { host: HTMLElement; sig: string };
  const drawStrip = (p: Place, force = false) => {
    const f = facts();
    if (!f) { p.host.innerHTML = ''; p.sig = ''; return; }
    const v = stripView(f);
    // the desk window's pane is always on show: nothing there to close
    if (p !== here) v.closes = false;
    // a choice nobody asks for any more is let go
    if (!v.choosing) chosen = null;
    if (!v.keys.some((k) => k.act === 'guess')) armed = false;
    const html = help ? helpMarkup() : stripMarkup(v);
    p.host.dataset.pact = v.light;
    if (!force && html === p.sig) return;
    p.sig = html;
    // the same control keeps the keyboard's focus across a repaint
    const on = p.host.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const back = on?.dataset.pact ? `[data-pact="${on.dataset.pact}"]` : on?.dataset.act ? `[data-act="${on.dataset.act}"]` : null;
    p.host.innerHTML = html;
    if (on) (back && p.host.querySelector<HTMLElement>(back) || p.host.querySelector<HTMLElement>('button:not([disabled])'))?.focus({ preventScroll: true });
  };
  const onStrip = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b || b.disabled || onStage()) return;
    if (b.classList.contains('ps-close')) { closeWindow(true); snd((s) => s.click()); return; }
    const power = b.dataset.pact as PowerId | undefined;
    if (power) {
      chosen = power;
      armed = false;
      snd((s) => s.click());
      led(ask === 'pick' ? LED.take : LED.guess(power), 'amber', 2000);
      paint();
      return;
    }
    const act = b.dataset.act as StripKey['act'] | 'gotit' | undefined;
    if (act === 'help' || act === 'gotit') {
      help = act === 'help';
      if (!help) markHelp();
      snd((s) => s.click());
      paint();
    } else if (act === 'take') void takePick();
    else if (act === 'use') void useMine();
    else if (act === 'guess' && chosen) {
      // two presses: the first says what a wrong one costs, the second does it
      if (armed) void guessTheirs(chosen);
      else {
        armed = true;
        snd((s) => s.press());
        paint();
      }
    }
  };

  // ---------- THE WINDOW over the cockpit ----------
  const win = el('section', 'pact-window');
  win.id = 'pact-window';
  win.hidden = true;
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-label', 'PACT');
  win.innerHTML = '<div class="pact-strip"></div><div class="pact-callout" id="pact-callout" role="status" aria-live="polite" hidden></div>';
  const here: Place = { host: win.querySelector<HTMLElement>('.pact-strip')!, sig: '' };
  const callout = win.querySelector<HTMLElement>('#pact-callout')!;
  here.host.addEventListener('click', onStrip);
  const onStage = () => win.dataset.moment === '1';
  /** Closed by ×, Escape, Back or a tap outside only while it is a look at the table. */
  const mayClose = () => !onStage() && ask === null;
  const put = (box: { left: number; top: number; width: number; height: number }) => {
    win.style.left = `${box.left}px`;
    win.style.top = `${box.top}px`;
    win.style.width = `${box.width}px`;
    win.style.height = `${box.height}px`;
  };
  /** Read when it opens and when the screen changes size, never at rest. */
  const place = () => {
    if (win.hidden) return;
    // on a computer a moment plays in the pane's own place, never over the cockpit
    const pane = desk?.on && onStage() ? desk.host.getBoundingClientRect() : null;
    win.dataset.at = pane ? 'desk' : 'dock';
    if (pane) return put(pane);
    const dock = document.getElementById('dock')?.getBoundingClientRect();
    if (!dock) return;
    let cards = Infinity;
    for (const c of document.querySelectorAll('#hand .card')) cards = Math.min(cards, c.getBoundingClientRect().top);
    if (!Number.isFinite(cards)) cards = dock.top + dock.height * 0.48;
    // where the board comes to rest: the strip can open while the board is still arriving
    const foot = measureAtRest(document.getElementById('board-wrap'), () =>
      Math.max(0, ...[...document.querySelectorAll('#board .hex-cell > path.hex')].map((h) => h.getBoundingClientRect().bottom)));
    put(stripBox(dock, cards, foot > 0 && foot < cards ? foot : null, innerWidth));
  };
  /** The first thing to answer with: a power, else the first key. */
  const focusFirst = (host: HTMLElement) =>
    (host.querySelector<HTMLElement>('button.ps-card:not([disabled])') ?? host.querySelector<HTMLElement>('button:not([disabled])'))?.focus({ preventScroll: true });
  const openWindow = (focus: boolean) => {
    if (!run) return;
    if (!win.isConnected) document.getElementById('game')?.append(win);
    if (mayClose()) win.setAttribute(BACK_CLOSES, '');
    else win.removeAttribute(BACK_CLOSES);
    const arriving = win.hidden;
    win.hidden = false;
    if (!onStage()) drawStrip(here, true);
    if (arriving) {
      place();
      addEventListener('resize', place);
      key?.setAttribute('aria-expanded', 'true');
      enterSurface(win, { travel: 4 });
    }
    if (focus) focusFirst(here.host);
  };
  const closeWindow = (refocus = false) => {
    if (win.hidden) return;
    win.hidden = true;
    removeEventListener('resize', place);
    here.sig = '';
    key?.setAttribute('aria-expanded', 'false');
    if (refocus && key?.isConnected) key.focus({ preventScroll: true });
  };
  /** The key: on a computer it brings the desk window's PACT pane forward; elsewhere it opens the
   *  strip (or closes it, where the strip leaves the key in view). */
  const pressKey = () => {
    if (onStage()) return;
    if (aim.active()) { aim.stop(); paint(); snd((s) => s.click()); return; }
    if (hooks.deskTable?.()) { closeWindow(); snd((s) => s.press()); return; }
    if (!win.hidden) { if (mayClose()) { closeWindow(true); snd((s) => s.click()); } return; }
    if (!run) return;
    openWindow(true);
    snd((s) => s.press());
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !win.hidden && mayClose()) {
      e.stopPropagation();
      closeWindow(true);
    }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (!win.hidden && mayClose() && !win.contains(t) && !key?.contains(t)) closeWindow();
  }, true);

  // ---------- THE DESK WINDOW'S PACT PANE (a computer): the same strip, always on show ----------
  let desk: (Place & { on: boolean }) | null = null;
  const deskPane = (host: HTMLElement) => {
    const strip = el('div', 'pact-strip');
    strip.id = 'pact-desk';
    strip.addEventListener('click', onStrip);
    host.replaceChildren(strip);
    const d = { host: strip, sig: '', on: false };
    desk = d;
    return {
      // one strip at a time: the pane takes over from the window over the cockpit (a slow start, a
      // tablet turned), and hands a question back when the desk window itself has gone
      show: () => {
        d.on = true;
        drawStrip(d);
        if (win.hidden || onStage()) return;
        const had = ask !== null || win.contains(document.activeElement);
        closeWindow();
        if (had) focusFirst(d.host);
      },
      hide: () => {
        d.on = false;
        void Promise.resolve().then(() => {
          if (ask && !d.on && !asking && win.hidden && document.getElementById('desk-window')?.hidden) openWindow(true);
        });
      },
      dispose: () => { if (desk === d) desk = null; host.replaceChildren(); },
    };
  };

  const paint = () => {
    paintKey();
    if (!win.hidden && !onStage()) drawStrip(here);
    if (desk?.on) drawStrip(desk);
  };

  // ---------- THE MOMENTS ----------
  /**
   * One word at the table, staged in the strip's place and held long enough to read: the power on the
   * left, who and what on the right, then what it came to. Theirs is held longer than mine (I know
   * what I said). It closes after itself, unless I had the strip open to look.
   */
  const stage = async (o: { mine: boolean; who: string; power: PowerId; verdict: string; then?: string; good: boolean; opening: () => void; landing: () => void }) => {
    const read = o.mine ? READ.mine : READ.theirs;
    const wasOpen = !win.hidden;
    const hadFocus = win.contains(document.activeElement);
    win.dataset.moment = '1';
    // the pane comes forward for it, unless the player is typing in another one
    if (!document.activeElement?.closest('#desk-window :is(input, textarea)')) hooks.deskTable?.();
    if (desk?.on) desk.host.dataset.staged = '1';
    openWindow(false);
    place();
    callout.innerHTML = `${lonePower(o.power)}<div class="pc-words"><p class="pc-who">${o.who}</p><p class="pc-verdict"></p>${o.then ? '<p class="pc-then"></p>' : ''}</div>`;
    callout.dataset.who = o.mine ? 'you' : 'them';
    callout.dataset.good = '';
    callout.hidden = false;
    if (motion()) callout.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
    else callout.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    o.opening();
    await wait(read.name);
    for (const [cls, text] of [['.pc-verdict', o.verdict], ['.pc-then', o.then ?? '']] as const) {
      const line = callout.querySelector<HTMLElement>(cls);
      if (!line) continue;
      line.textContent = text;
      line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    }
    callout.dataset.good = o.good ? '1' : '0';
    o.landing();
    paint();
    await wait(read.verdict);
    await callout.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).finished.catch(() => undefined);
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    if (desk) delete desk.host.dataset.staged;
    if (o.mine || !wasOpen || desk?.on) closeWindow(o.mine && hadFocus);
    else drawStrip(here, true);
  };
  const quiet = (): Promise<void> => (!playing ? Promise.resolve() : new Promise((r) => quietWaiters.push(r)));
  /** One thing at a time at the table; the match is drawn again when it is over. */
  const moment = async (f: () => Promise<void>) => {
    await quiet();
    const my = match;
    playing = true;
    try {
      await f();
    } finally {
      if (my === match) {
        playing = false;
        const ws = quietWaiters;
        quietWaiters = [];
        for (const w of ws) w();
        hooks.render();
      }
    }
  };
  const stageHold = (seat: Player) => {
    const own = seat === HUMAN;
    return stage({
      mine: false, who: own ? 'YOUR HOLD' : 'THEIR HOLD', power: 'hold', verdict: POWER_WORDS.hold.staged, good: own,
      opening: () => { led(LED.hold, own ? 'green' : 'red', 1800); snd((s) => { s.ritualLock(); s.thud(0.8); }); },
      landing: () => { snd((s) => s.chime(0.07)); },
    });
  };

  /** A right guess: the plate snaps, and its two halves stay a little apart. */
  const snapInTwo = (card: HTMLElement) => {
    const halves = document.createElement('div');
    halves.className = 'ps-snapped';
    card.replaceWith(halves);
    for (const side of ['l', 'r']) {
      const half = card.cloneNode(true) as HTMLElement;
      half.dataset.half = side;
      halves.append(half);
      if (motion()) half.animate([{ transform: 'none' }, { transform: getComputedStyle(half).transform }], { duration: 260, easing: 'cubic-bezier(.1,.9,.2,1)' });
    }
  };
  /** The power I took drops into the PACT key, where it stays for the match; the key lights as it lands. */
  const dropIntoKey = async (power: PowerId): Promise<void> => {
    const from = (desk?.on ? desk.host : here.host).querySelector<HTMLElement>(`.ps-card[data-pact="${power}"]`);
    const k = lendKey();
    if (!from || !k) return closeWindow();
    const a = from.getBoundingClientRect();
    const b = k.getBoundingClientRect();
    const fly = from.cloneNode(true) as HTMLElement;
    fly.removeAttribute('role');
    fly.setAttribute('aria-hidden', 'true');
    fly.classList.add('ps-fly');
    Object.assign(fly.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.append(fly);
    closeWindow();
    const to = `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px)`;
    const landing = `${to} scale(${(b.height * 0.8 / a.height).toFixed(3)})`;
    await fly.animate([{ transform: 'none' }, { transform: 'translateY(-10px) scale(1.04)', offset: 0.28 }, { transform: landing, opacity: 1, offset: 0.92 }, { transform: landing, opacity: 0 }], { duration: 460, easing: 'cubic-bezier(.5,0,.3,1)' }).finished.catch(() => undefined);
    fly.remove();
    snd((s) => s.thud(0.5));
  };

  // ---------- what is final ----------
  /** The table changed: the match's log starts again here, and both are stored in this same moment. */
  const settle = (next: PactState) => {
    if (!run) return;
    run = { ...run, ps: next };
    store.save(run);
  };
  /** A word at the table is final: the moves before it this turn can no longer be taken back. */
  const said = (next: PactState) => { hooks.session()?.rebase(); settle(next); hooks.save(); };
  /** The player's own power, at once or on `key`: it plays on the board like any move. */
  const play = async (seat: Player, power: PowerId, key: string | null) => {
    const s = hooks.session();
    const p = ps();
    if (!s || !p) return;
    const before = s.state;
    const x = usePower(p, before, seat, key);
    const strength = power === 'bridge' ? POWER_NUMBERS.bridgeStrength : key ? before.board[key]?.strength ?? 0 : 0;
    const played: Played = { before, action: actionFor(key), after: x.state, steps: powerSteps(before, x.state, seat, power, key, strength) };
    settle(x.ps);
    s.jump(played);
    hooks.replan();
    if (x.state.terrain !== before.terrain && Object.keys(x.state.terrain).some((k) => x.state.terrain[k] !== before.terrain[k])) hooks.groundChanged();
    snd((so) => (power === 'wall' || power === 'bridge' ? so.thud(1) : power === 'fresh' ? so.ritualFiled() : so.ritualLock()));
    hooks.played(played, seat, usedLine(seat === HUMAN, power));
    hooks.render();
    if (power === 'wall' && key && motion()) dropRock(key);
    if (power === 'fresh' && seat === HUMAN && motion()) dealHand();
    await hooks.idle();
    if (x.sprung !== null) await stageHold(x.sprung);
  };
  /** The new rock comes down on its hex, once. */
  const dropRock = (key: string) => {
    const g = document.querySelector(`#board .hex-cell[data-key="${key}"]`);
    g?.animate([{ transform: 'translateY(-34px)', opacity: 0 }, { transform: 'none', opacity: 1, offset: 0.7 }, { transform: 'translateY(-3px)', offset: 0.85 }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.5,0,.8,.4)' });
  };
  /** The new hand is dealt in, card by card. */
  const dealHand = () => {
    document.querySelectorAll('#hand .card').forEach((c, i) =>
      c.animate([{ translate: '0 26px', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 240, delay: i * 40, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }));
  };

  // ---------- THE ASK: my pick ----------
  /** While it waits for me the hand stays lit: it is what I decide from (pact-mode.css). */
  const flag = () => { document.documentElement.toggleAttribute('data-pact-ask', ask !== null); };
  const checkAsk = () => {
    const p = ps();
    const s = state();
    if (!p || !s || ask || !mustPick(p, s, HUMAN)) return;
    // input is held before a tap can land, and the strip opens once their turn has finished playing
    ask = 'pick';
    flag();
    chosen = null;
    armed = false;
    hooks.setPregameHold(true);
    if (!helpSeen()) help = true;
    const my = match;
    asking = true;
    void (async () => {
      await hooks.idle();
      await quiet();
      asking = false;
      if (my !== match || !ask) return;
      snd((so) => so.ritualLock());
      led(LED.pick, 'amber', 4000);
      closeWindow();
      if (hooks.deskTable?.()) {
        paint();
        if (desk) focusFirst(desk.host);
      } else openWindow(true);
    })();
  };
  const takePick = async () => {
    const p = ps();
    const s = state();
    if (!ask || !chosen || !p || !s) return;
    said(pick(p, s, HUMAN, chosen));
    const took = chosen;
    ask = null;
    flag();
    chosen = null;
    hooks.setPregameHold(false);
    snd((so) => so.ritualFiled());
    led(LED.yours, 'ivory', 1200);
    const my = match;
    if (motion()) {
      dropping = true;
      hooks.render();
      await dropIntoKey(took);
      if (my !== match) return;
      dropping = false;
      return paint();
    }
    // no motion: the lamp lights on my own plate, then the strip leaves
    paint();
    hooks.render();
    await wait(160);
    if (my === match && !onStage() && !ask) closeWindow();
  };

  // ---------- my power, my guess ----------
  /** Until the move on screen has landed (a few frames; gives up after 4 s, then it is refused). */
  const landed = async (): Promise<boolean> => {
    if (hooks.busy() || playing) await Promise.race([hooks.idle().then(quiet), wait(4000)]);
    return !hooks.busy() && !playing;
  };
  const refuse = () => { led(LED.notNow, 'amber', 1200); snd((s) => s.illegal()); };
  const mayUse = () => { const p = ps(); const s = state(); return !!p && !!s && !ask && canUse(p, s, HUMAN); };
  const aim = createAim(document.getElementById('board') as unknown as SVGSVGElement);
  const useMine = async () => {
    const my = match;
    const ok = await landed();
    if (my !== match) return;
    const p = ps();
    const s = state();
    if (!ok || !p || !s || !mayUse()) return refuse();
    const power = p.seats[HUMAN].power!;
    closeWindow();
    if (POWER_USE[power] !== 'tile') {
      led(POWER_WORDS[power].name, 'ivory', 1500);
      return moment(() => play(HUMAN, power, null));
    }
    snd((so) => so.press());
    led(LED.aim, 'amber', 6000, 60);
    aim.start({
      keys: targetsOf(s, HUMAN, power),
      label: (k) => `${POWER_WORDS[power].name.toLowerCase()}: ${s.board[k] ? `their ${s.board[k]!.strength}` : 'tile'} at ${k}`,
      picked: () => { snd((so) => so.click()); led(LED.again, 'amber', 6000, 61); },
      done: (k) => {
        led(POWER_WORDS[power].name, 'ivory', 1500);
        if (!mayUse() || hooks.busy()) refuse();
        else void moment(() => play(HUMAN, power, k));
      },
      cancel: () => paint(),
    });
  };
  const guessTheirs = async (named: PowerId) => {
    const my = match;
    const ok = await landed();
    if (my !== match) return;
    const p = ps();
    const s = state();
    if (!ok || !p || !s || !canGuess(p, s, HUMAN)) return refuse();
    const next = guess(p, s, HUMAN, named);
    chosen = null;
    armed = false;
    await moment(() => stageGuess(HUMAN, named, next));
  };
  const stageGuess = (seat: Player, named: PowerId, next: PactState) => {
    const own = seat === HUMAN;
    const { right } = next.seats[seat].guessed!;
    // stored before it is shown: a reload in the middle of it cannot take it back
    said(next);
    return stage({
      mine: own, power: named, ...guessWords(own, right),
      opening: () => { led(own ? LED.guess(named) : 'THEY GUESS', 'amber', 1400); snd((s) => (own ? s.press() : s.ritualLock())); },
      landing: () => {
        const good = own === right;
        led(right ? LED.right : LED.wrong, good ? 'green' : 'red');
        snd((s) => (right ? s.rumble() : s.snap(0.55)));
        const card = callout.querySelector<HTMLElement>('.ps-lone');
        if (card && right) snapInTwo(card);
      },
    });
  };

  // ---------- the bot, at the table ----------
  /** Before each step of its turn: at the start its pick or a guess; later its power, when it is worth it. */
  const beforeBotStep = async () => {
    await quiet();
    const my = match;
    const s = hooks.session();
    const at = s?.state;
    if (!s || !at || !run || at.phase === 'GAME_OVER' || at.turnPlayer !== BOT || at.actor !== BOT) return;
    const word = botWord(run.ps, at, BOT, run.bot);
    if (word?.k === 'pick') {
      said(pick(run.ps, at, BOT, word.power));
      snd((so) => so.tick());
      led(LED.theyPick, 'ivory', 1200);
      hooks.render();
      await wait(motion() ? 520 : 200);
    } else if (word) await moment(() => stageGuess(BOT, word.power, guess(run!.ps, at, BOT, word.power)));
    if (my !== match || !run || s.state !== at) return;
    const use = botUse(run.ps, at, BOT);
    if (!use) return;
    const power = run.ps.seats[BOT].power!;
    await moment(async () => {
      await stage({
        mine: false, who: LED.theyUse, power, verdict: theirUse(power, use.key ? at.board[use.key]?.strength ?? null : null), good: false,
        opening: () => { led(LED.theyUse, 'amber', 1400); snd((so) => so.ritualLock()); },
        landing: () => { led(POWER_WORDS[power].name, 'red', 1600); },
      });
      if (my === match && s.state === at) await play(BOT, power, use.key);
    });
  };

  const helpSeen = () => { try { return localStorage.getItem(HELP_SEEN_KEY) === '1'; } catch { return true; } };
  const markHelp = () => { try { localStorage.setItem(HELP_SEEN_KEY, '1'); } catch { /* this visit only */ } };

  // ---------- the match ----------
  const reset = () => {
    match++;
    const s = hooks.session();
    if (s && run) s.rule = null;
    run = null;
    playing = false;
    dropping = false;
    sprung = null;
    ask = null;
    flag();
    aim.stop();
    chosen = null;
    armed = false;
    help = false;
    for (const w of quietWaiters) w();
    quietWaiters = [];
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    if (desk) delete desk.host.dataset.staged;
    closeWindow();
    returnKey();
  };

  return {
    newRun: (seed: number, bot: number): PactRun => newPactRun(seed, bot),
    open(r: PactRun, opts: { fresh: boolean }) {
      reset();
      const s = hooks.session();
      // a resumed match was held until its table is back (./index.ts); `checkAsk` holds it again if it must
      if (!opts.fresh) hooks.setPregameHold(false);
      if (!isPactRun(r) || !s) return;
      run = r;
      store.save(r);
      // HOLD: a cut that fails is part of the move that made it (docs/PACT.md section 3)
      s.rule = (before, action, after) => {
        const p = ps();
        const x = p ? afterMove(p, before, action, after) : null;
        if (!x || x.sprung === null) return null;
        settle(x.ps);
        sprung = x.sprung;
        hooks.replan();
        return x.state;
      };
      paint();
      if (opts.fresh) return;
      hooks.render();
      hooks.scheduleBot();
    },
    close: reset,
    beforeBotStep,
    sync() {
      if (sprung !== null) {
        const seat = sprung;
        sprung = null;
        void moment(async () => { await hooks.idle(); await stageHold(seat); });
      }
      if (aim.active() && !mayUse()) aim.stop();
      checkAsk();
      paint();
    },
    deskPane,
    /** The table is laid from the first turn: the key and the desk window have something to show. */
    laid: () => !!run,
    holdsFinish: () => playing || sprung !== null,
    /** Tests (read-only): the table as I may see it, and whether a moment is still playing. */
    snapshot: (): PactSnapshot | null => {
      const p = ps();
      const s = state();
      if (!p || !s) return null;
      const them = seenPact(p, BOT, HUMAN, s.phase === 'GAME_OVER');
      return {
        ask, open: !win.hidden, offer: p.offer,
        mine: { power: p.seats[HUMAN].power, status: p.seats[HUMAN].status },
        theirs: them,
        guesses: { mine: p.seats[HUMAN].guessed, theirs: p.seats[BOT].guessed },
        can: { use: mayUse(), guess: !ask && canGuess(p, s, HUMAN) },
        aim: aim.keys(),
        moving: playing || dropping || sprung !== null,
      };
    },
    endLine: (): string => { const p = ps(); return p ? endLine(p, HUMAN) : 'PACT'; },
  };
}

export type PactModeImpl = ReturnType<typeof createPactMode>;
