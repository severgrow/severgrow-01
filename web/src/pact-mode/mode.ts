// PACT on /test (docs/PACT.md section 13): the mode itself, fetched only for a PACT match (the doorway
// is ./index.ts). Everything a PACT match adds to an ordinary offline match lives here:
//   the KEY       the cockpit's bulb key is lent to PACT for the match: the word PACT under one small
//                 lamp, lit by your own pact (look.ts `keyLight`; owner, 2026-12-19)
//   the STRIP     three plates side by side between the board and the hand (./strip.ts): the pick, the
//                 call, the raise and its answer are all asked there, and the key opens it to look. On
//                 a computer the desk window's PACT pane is the same strip, always on show
//   the ASKS      at the start of your turn 3 you pick; when they raise, you answer first. The match
//                 waits (the board and the hand stay in view, input is held) until you have
//   the MOMENTS   my own pact done or broken: one sound, the LED's words and the lamp striking its new
//                 colour. Theirs stays face down until the end. A call and a raise are staged in the
//                 strip's place and held long enough to read
//   the REVEAL    at a score ending the room dims, the plates turn over one at a time, the score rolls
//                 to the totals and the motif lands the result; then the finish card
// The rules live in src/pact, the bots in src/bots/pact; run.ts replays the move log into them.
// Nothing here runs at rest: moments are one-shot, and the match's own render calls `sync`.
import { viewFor } from '../../../src/engine/index.js';
import type { Action, GameResult, Player, State } from '../../../src/engine/index.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { isWeekKey, pactById, plateFor } from '../../../src/pact/index.js';
import type { PactState } from '../../../src/pact/index.js';
import type { FinishResult } from '../logic/log.js';
import type { Session } from '../logic/session.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import type { DisplayEvent } from '../player/display-readout.js';
import type { KeyLoan } from '../player/help.js';
import { askBot } from '../ui/botClient.js';
import { enterSurface } from '../ui/interface-motion.js';
import type { Sound } from '../ui/sound.js';
import { LED, callStake, calloutWords, finishFor, keyLabel, keyLight, ledSigned, noteFor, plateLabel, plateLook, signed, stakes, stripView } from './look.js';
import type { KeyLight, PlateLook, StripKey, TableFacts } from './look.js';
import { BOT_SAYS, PactTracker, isPactRun, newPactRun, pactWeekOf, pointsSoFar } from './run.js';
import type { PactMoment, PactRun } from './run.js';
import { helpMarkup, lonePact, stripMarkup } from './strip.js';
import { stripBox } from './strip-box.js';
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
const SEALED_MS = 420;
/** v2: pact-1.0 (the pick inside the match, the raise), so everyone is told once. */
const HELP_SEEN_KEY = 'severgrow.pact.help.v2';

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
  /** Rolls the score display to the engine's scores plus the PACT bonus (`scoreBonus`). */
  readonly countScores: (to: [number, number]) => void;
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

export type PactSnapshot = {
  /** Both picks are made. */
  picked: boolean;
  /** What the match is waiting for me to do at the table, if anything. */
  ask: Ask | null;
  /** The strip is open over the cockpit (never on a computer, where the desk window holds it). */
  open: boolean;
  plates: [PlateSeen | null, PlateSeen | null];
  calls: { caller: Player; right: boolean; points: number }[];
  raises: { seat: Player; answer: 'call' | 'stand' | null }[];
  can: { call: boolean; raise: boolean };
  ended: 'score' | 'strangle' | null;
  moving: boolean;
  bonus: [number, number];
};
type PlateSeen = Pick<PlateLook, 'face' | 'gold' | 'status' | 'pact'>;
type Ask = 'pick' | 'answer';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export function createPactMode(hooks: ModeHooks, store: Store) {
  let run: PactRun | null = null;
  let tracker: PactTracker | null = null;
  /** The table as SHOWN: plates turn over when a moment plays, never before. */
  let shown: PactState | null = null;
  let queue: { m: PactMoment; ps: PactState }[] = [];
  let playing = false;
  let endPending = false;
  let revealing = false;
  let quietWaiters: (() => void)[] = [];
  /** The bot's turn whose call and raise are already decided. */
  let decided = -1;
  let match = 0;
  let lastLogLen = -1;
  let lastLast: Action | undefined;
  /** What I am asked, once it is on screen or on its way there; input is held while it stands. */
  let ask: Ask | null = null;
  /** An ask is on its way: the strip opens once the turn before it has landed. */
  let asking = false;
  let chosen: string | null = null;
  let armed = false;
  let help = false;

  const led = (message: string, mode: DisplayEvent['mode'] = 'amber', duration = 1500) =>
    hooks.led({ message, priority: 85, duration, mode });
  /** The same words and colours as a normal match's result (the display shortens them to WIN, LOSS, DRAW). */
  const resultLed = (winner: Player | null): [string, DisplayEvent['mode'], number] =>
    winner === null ? ['DRAW GAME', 'ivory', 1700] : winner === HUMAN ? ['YOU WIN', 'green', 1700] : ['OPP WINS', 'red', 1700];
  const snd = (f: (s: Sound) => void) => { if (hooks.soundOn()) try { f(hooks.sound); } catch { /* sound is a nicety */ } };
  const motion = () => !hooks.reduceMotion();

  const looks = (ps: PactState | null): [PlateLook | null, PlateLook | null] =>
    ps ? [plateLook(plateFor(ps, HUMAN, HUMAN)), plateLook(plateFor(ps, BOT, HUMAN))] : [null, null];

  // ---------- THE KEY: the cockpit's bulb, lent to PACT for the match ----------
  // The word PACT under one small lamp. The lamp shows my own pact (look.ts `keyLight`); when it
  // changes it strikes once and settles (a light, never a movement, and never a loop).
  const face = el('span', 'pact-face', '<i class="pf-lamp"></i><b class="pf-word">PACT</b>');
  face.setAttribute('aria-hidden', 'true');
  let key: HTMLButtonElement | null = null;
  let light: KeyLight | '' = '';
  const lendKey = (): HTMLButtonElement | null => {
    if (key?.isConnected) return key;
    key = hooks.cockpitKey?.()?.lend({ face, label: () => keyLabel(looks(shown)[HUMAN]), press: () => pressKey(), controls: 'pact-window' }) ?? null;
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
  const paintKey = () => {
    const k = lendKey();
    const next = keyLight(looks(shown)[HUMAN]);
    if (!k || next === light) return;
    const was = light;
    light = next;
    k.dataset.pact = next;
    k.setAttribute('aria-label', keyLabel(looks(shown)[HUMAN]));
    if (was && motion()) {
      face.querySelector('.pf-lamp')?.animate([{ filter: 'brightness(2.6)', opacity: 1 }, { filter: 'brightness(1)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  };

  // ---------- what the strip knows ----------
  const callState = (): TableFacts['call'] => {
    const s = hooks.session();
    if (!s || !tracker || !shown || s.state.phase === 'GAME_OVER' || shown.ended) return 'over';
    if (!shown.seats[HUMAN].pick || !shown.seats[BOT].pick) return 'early';
    if (shown.seats[BOT].status === 'burned') return 'used';
    if (s.state.turnPlayer !== HUMAN) return shown.raises.some((r) => r.seat === BOT && r.answer !== null) ? 'closed' : shown.calls.some((c) => c.caller === HUMAN) ? 'used' : 'turn';
    if (tracker.canCall(HUMAN)) return '';
    return shown.calls.some((c) => c.caller === HUMAN) ? 'used' : 'closed';
  };
  const facts = (): TableFacts | null => {
    if (!run || !shown || !tracker) return null;
    const look = looks(shown)[HUMAN];
    const pick = shown.seats[HUMAN].pick;
    const def = pick ? pactById(pick.pact) : null;
    return {
      mode: ask ?? (pick ? 'look' : 'soon'),
      offer: run.offer,
      mine: look && pick && def
        ? {
            id: pick.pact, light: keyLight(look), status: look.status, gold: look.gold,
            progress: 'progress' in def && def.progress ? def.progress(shown.ledger[HUMAN], tracker.position(), HUMAN) : null,
            points: look.status === 'sealed' ? null : pointsSoFar({ ...shown, calls: [] })[HUMAN],
          }
        : null,
      calledWrong: shown.calls.filter((c) => c.caller === HUMAN && !c.right).map((c) => c.named),
      call: callState(),
      raise: !ask && tracker.canRaise(HUMAN),
      theyRaised: !!shown.seats[BOT].pick?.gold,
      note: noteFor(shown, HUMAN),
      chosen,
      armed,
    };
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
    if (!v.keys.some((k) => k.act === 'raise')) armed = false;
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
    const pact = b.dataset.pact;
    if (pact) {
      chosen = pact;
      armed = false;
      snd((s) => s.click());
      if (ask === 'pick') led(LED.seal, 'amber', 2600);
      else led(LED.call(callStake(pact)), 'amber', 1400);
      paint();
      return;
    }
    const act = b.dataset.act as StripKey['act'] | 'gotit' | undefined;
    if (act === 'help' || act === 'gotit') {
      help = act === 'help';
      if (!help) markHelp();
      snd((s) => s.click());
      paint();
    } else if (act === 'seal') void sealPick();
    else if (act === 'stand') void stand();
    else if (act === 'call' && chosen) void humanCall(chosen);
    else if (act === 'raise') {
      // two presses: the first says what it can win and lose, the second does it
      if (armed) void humanRaise();
      else {
        armed = true;
        const { win: up, lose } = stakes(shown!.seats[HUMAN].pick!.pact, true);
        led(`${ledSigned(up)} OR ${ledSigned(lose)}`, 'amber', 2600);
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
    let foot = 0;
    for (const h of document.querySelectorAll('#board .hex-cell > path.hex')) foot = Math.max(foot, h.getBoundingClientRect().bottom);
    put(stripBox(dock, cards, foot > 0 && foot < cards ? foot : null, innerWidth));
  };
  /** The first thing to answer with: a pact, else the first key. */
  const focusFirst = (host: HTMLElement) =>
    (host.querySelector<HTMLElement>('button.ps-card:not([disabled])') ?? host.querySelector<HTMLElement>('button:not([disabled])'))?.focus({ preventScroll: true });
  const openWindow = (focus: boolean) => {
    if (!shown) return;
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
    if (hooks.deskTable?.()) { closeWindow(); snd((s) => s.press()); return; }
    if (!win.hidden) { if (mayClose()) { closeWindow(true); snd((s) => s.click()); } return; }
    if (!shown) return;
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

  const engineScores = (): [number, number] => {
    const v = hooks.session()?.view;
    return v ? [v.score, v.opponentScore] : [0, 0];
  };

  // ---------- THE MOMENTS ----------
  /**
   * One word at the table, staged in the strip's place and held long enough to read: the pact on the
   * left, who and what on the right, then what it came to. Theirs is held longer than mine (I know
   * what I said). It closes after itself, unless I had the strip open to look.
   */
  const stage = async (o: { mine: boolean; who: string; look: PlateLook; verdict: string; good: boolean; opening: () => void; landing: () => void }) => {
    const read = o.mine ? READ.mine : READ.theirs;
    const wasOpen = !win.hidden;
    const hadFocus = win.contains(document.activeElement);
    win.dataset.moment = '1';
    // the pane comes forward for it, unless the player is typing in another one
    if (!document.activeElement?.closest('#desk-window :is(input, textarea)')) hooks.deskTable?.();
    if (desk?.on) desk.host.dataset.staged = '1';
    openWindow(false);
    place();
    callout.innerHTML = `${lonePact(o.look)}<div class="pc-words"><p class="pc-who">${o.who}</p><p class="pc-verdict"></p></div>`;
    callout.dataset.who = o.mine ? 'you' : 'them';
    callout.dataset.good = '';
    callout.hidden = false;
    if (motion()) callout.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
    else callout.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    o.opening();
    await wait(read.name);
    const verdict = callout.querySelector<HTMLElement>('.pc-verdict');
    if (verdict) {
      verdict.textContent = o.verdict;
      callout.dataset.good = o.good ? '1' : '0';
      verdict.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    }
    o.landing();
    paint();
    hooks.countScores(engineScores());
    await wait(read.verdict);
    await callout.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).finished.catch(() => undefined);
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    if (desk) delete desk.host.dataset.staged;
    if (o.mine || !wasOpen || desk?.on) closeWindow(o.mine && hadFocus);
    else drawStrip(here, true);
  };
  const faceUp = (id: string, gold = false): PlateLook => ({ face: 'up', gold, status: 'sealed', name: pactById(id).name, pact: id });

  const presentCall = (m: Extract<PactMoment, { k: 'call' }>, after: PactState) => {
    const mine = m.caller === HUMAN;
    const words = calloutWords(mine, m.right, m.points);
    return stage({
      mine, who: words.who, look: faceUp(m.named), verdict: words.verdict, good: words.good,
      opening: () => { led(mine ? LED.call(Math.abs(m.points)) : LED.theyCall, 'amber', 1300); snd((s) => (mine ? s.press() : s.ritualLock())); },
      landing: () => {
        shown = after;
        if (m.right) {
          snd((s) => s.rumble());
          led(LED.burned, mine ? 'green' : 'red');
          const card = callout.querySelector<HTMLElement>('.ps-lone');
          if (card) card.dataset.status = 'burned';
        } else {
          snd((s) => s.snap(0.55));
          led(mine ? LED.miss(m.points) : LED.missed, mine ? 'red' : 'green');
        }
      },
    });
  };
  const presentRaise = (seat: Player, after: PactState) => {
    const mine = seat === HUMAN;
    const id = after.seats[seat].pick!.pact;
    const { win: up, lose } = stakes(id, true);
    return stage({
      mine, who: mine ? LED.youRaise : LED.theyRaise,
      look: mine ? faceUp(id, true) : { face: 'sealed', gold: true, status: 'sealed', name: null, pact: null },
      verdict: !mine ? 'IT PAYS DOUBLE' : after.seats[seat].status === 'sealed' ? `${signed(up)} OR ${signed(lose)}` : `A BLUFF · ${signed(lose)}`, good: mine,
      opening: () => { led(mine ? LED.youRaise : LED.theyRaise, 'amber', 1600); snd((s) => { s.ritualLock(); s.chime(0.09); }); },
      landing: () => { shown = after; },
    });
  };

  /** Plays one moment: one sound, the LED's words and the lamp's new light. */
  const present = async (m: PactMoment, after: PactState) => {
    if (m.k === 'end') return reveal(m.ending, after);
    if (m.k === 'call') return presentCall(m, after);
    if (m.k === 'raise') return presentRaise(m.seat, after);
    const mine = m.seat === HUMAN;
    shown = after;
    if (m.k === 'pick') {
      snd((s) => (mine ? s.ritualFiled() : s.tick()));
      led(mine ? LED.sealed : LED.theyPick, 'ivory', 1200);
    } else if (m.k === 'stand') {
      snd((s) => s.tick());
      led(mine ? LED.stands : LED.theyStand, 'amber', 1400);
    } else if (m.k === 'punch') {
      snd((s) => { s.ritualLock(); s.chime(0.07); });
      led(LED.punch(m.points), mine ? 'green' : 'red');
    } else {
      snd((s) => s.cutMedium());
      led(m.points ? `${LED.broken} ${ledSigned(m.points)}` : LED.broken, mine ? 'red' : 'green');
    }
    paint();
    hooks.countScores(engineScores());
    await wait(motion() ? 520 : 200);
  };

  const pump = async () => {
    if (playing || !queue.length) return;
    playing = true;
    const my = match;
    try {
      await hooks.idle();
      while (queue.length && my === match) {
        const { m, ps } = queue.shift()!;
        await present(m, ps);
      }
    } finally {
      if (my === match) playing = false;
      // moves that turned nothing over while the moments played still move the plates' ledgers
      if (my === match && !queue.length && tracker) shown = tracker.current();
      if (!queue.length) {
        const ws = quietWaiters;
        quietWaiters = [];
        for (const w of ws) w();
      }
      hooks.render();
    }
  };

  const quiet = (): Promise<void> => (!playing && !queue.length ? Promise.resolve() : new Promise((r) => quietWaiters.push(r)));

  /** Follow the session's log; moments are queued (or, after an undo or a reload, simply shown). */
  const follow = () => {
    const s = hooks.session();
    if (!s || !tracker) return;
    const log = s.log;
    if (log.length === lastLogLen && log[log.length - 1] === lastLast) return;
    lastLogLen = log.length;
    lastLast = log[log.length - 1];
    const before = tracker.current();
    let synced: ReturnType<PactTracker['sync']>;
    try {
      synced = tracker.sync(log);
    } catch {
      return; // never: a word at the table can not be taken back (see `settle`)
    }
    // their plate settles in secret (owner, 2026-12-19: shut until the end): no moment for it
    const moments = synced.moments.filter((m) => !((m.k === 'punch' || m.k === 'break') && m.seat !== HUMAN));
    const { ps } = synced;
    if (!moments.length) {
      // an undo or a quiet catch-up: the plates simply show where the match is
      if (ps !== before && !playing && !queue.length) shown = ps;
      return;
    }
    for (const m of moments) {
      if (m.k === 'end') endPending = true;
      queue.push({ m, ps });
    }
    void pump();
  };

  // ---------- THE ASKS: my pick, my answer ----------
  /** The match waits the moment my turn owes the table a word: input is held before a tap can land,
   *  and the strip opens once their turn has finished playing. */
  /** While it waits for me the hand stays lit: it is what I decide from (pact-mode.css). */
  const flag = () => { document.documentElement.toggleAttribute('data-pact-ask', ask !== null); };
  const checkAsk = () => {
    if (!tracker || tracker.current().ended) return;
    const next: Ask | null = tracker.mustPick(HUMAN) ? 'pick' : tracker.owesAnswer(HUMAN) ? 'answer' : null;
    if (next === ask) return;
    ask = next;
    flag();
    chosen = null;
    armed = false;
    if (!next) return;
    hooks.setPregameHold(true);
    if (next === 'pick' && !helpSeen()) help = true;
    const my = match;
    asking = true;
    void (async () => {
      await hooks.idle();
      await quiet();
      asking = false;
      if (my !== match || ask !== next) return;
      snd((s) => s.ritualLock());
      led(next === 'pick' ? LED.pick : LED.answer, 'amber', 4000);
      if (hooks.deskTable?.()) {
        closeWindow();
        paint();
        if (desk) focusFirst(desk.host);
      } else {
        closeWindow();
        openWindow(true);
      }
    })();
  };
  /** My word is said: the match goes on at once. */
  const answered = () => {
    ask = null;
    flag();
    chosen = null;
    armed = false;
    hooks.setPregameHold(false);
  };
  /** A word at the table is final: the moves before it this turn can no longer be taken back. */
  const say = (w: Parameters<PactTracker['say']>[0]): PactMoment => {
    hooks.session()?.settle();
    const m = tracker!.say(w);
    run = tracker!.run;
    store.save(run);
    return m;
  };
  /** Plays my own word (or the bot's, in its turn) outside the queue, then draws the match again. */
  const show = async (m: PactMoment) => {
    playing = true;
    const my = match;
    try {
      await present(m, tracker!.current());
    } finally {
      if (my === match) {
        playing = false;
        const ws = quietWaiters;
        quietWaiters = [];
        for (const w of ws) w();
        hooks.render();
        void pump();
      }
    }
  };

  const sealPick = async () => {
    if (ask !== 'pick' || !chosen || !tracker) return;
    const m = say({ k: 'pick', seat: HUMAN, pact: chosen });
    const my = match;
    answered();
    // the lamp lights on my own card, then the strip leaves
    void wait(motion() ? SEALED_MS : 160).then(() => { if (my === match && !onStage() && ask === null) closeWindow(); });
    await show(m);
  };
  const stand = async () => {
    if (ask !== 'answer' || !tracker) return;
    const m = say({ k: 'stand', seat: HUMAN });
    answered();
    closeWindow();
    await show(m);
  };
  /** Until the move on screen has landed (a few frames; gives up after 4 s, then it is refused). */
  const landed = async (): Promise<boolean> => {
    if (hooks.busy() || playing || queue.length) await Promise.race([hooks.idle().then(quiet), wait(4000)]);
    return !hooks.busy() && !playing && !queue.length;
  };
  const refuse = () => { led('NOT NOW', 'amber', 1200); snd((s) => s.illegal()); };
  const humanCall = async (named: string) => {
    const my = match;
    const ok = await landed();
    if (my !== match) return;
    follow();
    if (!ok || !tracker || !tracker.canCall(HUMAN)) return refuse();
    const answering = ask === 'answer';
    const m = say({ k: 'call', seat: HUMAN, named });
    if (answering) answered();
    await show(m);
  };
  const humanRaise = async () => {
    const my = match;
    const ok = await landed();
    if (my !== match) return;
    follow();
    if (!ok || !tracker || !tracker.canRaise(HUMAN)) return refuse();
    armed = false;
    await show(say({ k: 'raise', seat: HUMAN }));
  };

  // ---------- the bot: its moves, its words ----------
  const botMove = (st: State, planned: readonly Action[], level: BotLevel, seed: number): Promise<Action> => {
    follow();
    return askBot(viewFor(st, BOT), level, seed, tracker?.botSeen(BOT, planned) ?? undefined);
  };

  /** Its turn may be worked out while mine still plays, unless it has to say something first. */
  const plansAhead = (): boolean => {
    follow();
    return !tracker || !(tracker.mustPick(BOT) || tracker.owesAnswer(BOT));
  };

  /** At the start of its turn: its pick on turn 3, its answer to my raise, or a call; then a raise. */
  const beforeBotStep = async (st: State) => {
    void st;
    await quiet();
    const my = match;
    const s = hooks.session();
    if (!s || !tracker || !run) return;
    const now = s.state;
    if (now.phase === 'GAME_OVER' || now.turnPlayer !== BOT || now.actor !== BOT || decided === now.turnNumber) return;
    decided = now.turnNumber;
    follow();
    await quiet();
    const same = () => my === match && !!tracker && hooks.session() === s && s.state === now;
    for (const word of BOT_SAYS) {
      if (!same()) return;
      const w = word(tracker);
      if (w) await show(say(w));
    }
  };

  // ---------- the REVEAL ----------
  const turnTo = (plate: HTMLElement, look: PlateLook | null, mine: boolean) => {
    plate.dataset.face = look?.face ?? 'none';
    plate.innerHTML = lonePact(look, true);
    plate.setAttribute('aria-label', look ? plateLabel(look, mine) : 'No pact picked.');
  };
  const reveal = async (ending: NonNullable<PactState['ended']>, after: PactState) => {
    revealing = true;
    closeWindow();
    const before = shown ?? after;
    const veil = el('div', 'pact-reveal');
    veil.id = 'pact-reveal';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-label', 'Pacts revealed');
    const seatBox = (seat: Player) => {
      const box = el('div', `pr-seat ${seat === HUMAN ? 'you' : 'bot'}`, `<span class="pr-who">${seat === HUMAN ? 'YOU' : 'THEM'}</span>`);
      const plate = el('div', 'pr-plate');
      plate.setAttribute('role', 'img');
      turnTo(plate, looks(before)[seat], seat === HUMAN);
      box.append(plate, el('b', 'pr-pts'));
      return { box, plate };
    };
    const seats = [seatBox(HUMAN), seatBox(BOT)] as const;
    const plates = el('div', 'pr-plates');
    plates.append(seats[0].box, seats[1].box);
    const score = ending.kind === 'score';
    const base = score ? ending.base : engineScores();
    const pre = pointsSoFar(before, HUMAN);
    const shownScore = [base[0] + pre[0], base[1] + pre[1]];
    const total = el('div', 'pr-total', `<b class="you">${shownScore[0]}</b><span class="dash">\u2013</span><b class="bot">${shownScore[1]}</b>`);
    const word = el('p', 'pr-word', score ? LED.reveal : 'STRANGLE');
    veil.append(word, plates, total);
    let skip = false;
    veil.addEventListener('click', () => { skip = true; });
    document.getElementById('game')?.append(veil);
    // Reduce motion drops the turns and the rolling numbers, never the time to read what they said
    const beat = (ms: number) => (skip ? Promise.resolve() : wait(motion() ? ms : ms >= 700 ? ms + 700 : Math.min(ms, 260)));
    requestAnimationFrame(() => veil.classList.add('on'));
    led(score ? LED.reveal : 'STRANGLE', 'amber', 2400);
    await beat(420);
    for (const seat of [HUMAN, BOT] as const) {
      const was = before.seats[seat].status;
      const { plate } = seats[seat];
      const look = looks(after)[seat];
      if (was === 'sealed' || plate.dataset.face === 'sealed') {
        snd((s) => s.tick());
        const body = plate;
        if (motion() && !skip) await body.animate([{ transform: 'perspective(300px) rotateY(0)' }, { transform: 'perspective(300px) rotateY(90deg)' }], { duration: 150, easing: 'ease-in' }).finished.catch(() => undefined);
        turnTo(plate, look, seat === HUMAN);
        if (motion() && !skip) body.animate([{ transform: 'perspective(300px) rotateY(-90deg)' }, { transform: 'perspective(300px) rotateY(0)' }], { duration: 210, easing: 'cubic-bezier(.2,.7,.3,1)' });
      } else turnTo(plate, look, seat === HUMAN);
      const pts = ending.pact[seat];
      const chip = seats[seat].box.querySelector<HTMLElement>('.pr-pts')!;
      chip.textContent = score ? signed(pts) : '';
      chip.dataset.sign = pts > 0 ? 'up' : pts < 0 ? 'down' : 'zero';
      await beat(460);
    }
    shown = after;
    paint();
    if (score) {
      // the drums roll to the totals, then the motif lands the result
      const from = shownScore;
      const to = ending.totals;
      const els = [total.querySelector<HTMLElement>('.you')!, total.querySelector<HTMLElement>('.bot')!];
      if (motion() && !skip && (from[0] !== to[0] || from[1] !== to[1])) {
        const t0 = performance.now();
        await new Promise<void>((done) => {
          const step = (now: number) => {
            const k = Math.min(1, (now - t0) / 700);
            const e = 1 - (1 - k) ** 3;
            els.forEach((x, i) => (x.textContent = String(Math.round(from[i]! + (to[i]! - from[i]!) * e))));
            if (k < 1 && !skip) requestAnimationFrame(step);
            else done();
          };
          requestAnimationFrame(step);
        });
      }
      els.forEach((x, i) => (x.textContent = String(to[i])));
      total.dataset.winner = ending.winner === null ? 'draw' : ending.winner === HUMAN ? 'you' : 'bot';
      hooks.countScores(engineScores());
      snd((s) => (ending.winner === HUMAN ? s.win(false) : ending.winner === null ? s.drawGame() : s.lose()));
      await beat(1100);
    } else await beat(700);
    // the display says the match's result: the totals' at a score ending, the Strangle's otherwise
    led(...resultLed(ending.winner));
    veil.classList.remove('on');
    await beat(240);
    veil.remove();
    revealing = false;
    endPending = false;
  };

  const helpSeen = () => { try { return localStorage.getItem(HELP_SEEN_KEY) === '1'; } catch { return true; } };
  const markHelp = () => { try { localStorage.setItem(HELP_SEEN_KEY, '1'); } catch { /* this visit only */ } };

  // ---------- the match ----------
  const reset = () => {
    match++;
    run = null;
    tracker = null;
    shown = null;
    queue = [];
    playing = false;
    endPending = false;
    revealing = false;
    decided = -1;
    ask = null;
    flag();
    chosen = null;
    armed = false;
    help = false;
    lastLogLen = -1;
    lastLast = undefined;
    for (const w of quietWaiters) w();
    quietWaiters = [];
    document.getElementById('pact-reveal')?.remove();
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    if (desk) delete desk.host.dataset.staged;
    closeWindow();
    returnKey();
  };

  return {
    /** `week`: a /test link may name the week (`?pactweek=2026-W51`) so a check gets the same deal. */
    newRun: (seed: number, bot: number, week?: string): PactRun =>
      newPactRun(seed, week && isWeekKey(week) ? week : pactWeekOf(new Date()), bot),
    open(r: PactRun, opts: { fresh: boolean }) {
      reset();
      const s = hooks.session();
      // a resumed match was held until its table is back (./index.ts); `checkAsk` holds it again if it must
      if (!opts.fresh) hooks.setPregameHold(false);
      if (!isPactRun(r) || !s) return;
      run = r;
      store.save(r);
      tracker = new PactTracker(r, s.start);
      try {
        shown = tracker.sync(s.log, { quiet: true }).ps;
      } catch {
        tracker = null;
        shown = null;
        run = null;
        return;
      }
      lastLogLen = s.log.length;
      lastLast = s.log[s.log.length - 1];
      paint();
      if (opts.fresh) return;
      hooks.render();
      hooks.scheduleBot();
    },
    close: reset,
    botMove,
    plansAhead,
    beforeBotStep,
    scoreBonus: (): [number, number] => {
      if (!shown || shown.ended?.kind === 'strangle') return [0, 0];
      return pointsSoFar(shown, HUMAN);
    },
    sync() {
      follow();
      checkAsk();
      paint();
    },
    deskPane,
    /** The table is laid from the first turn: the key and the desk window have something to show. */
    laid: () => !!shown,
    holdsFinish: () => endPending || revealing,
    /** Tests (read-only): the table as shown, and whether a moment is still playing. */
    snapshot: (): PactSnapshot => ({
      picked: !!(shown?.seats[HUMAN].pick && shown.seats[BOT].pick),
      ask,
      open: !win.hidden,
      plates: looks(shown).map((l) => (l ? { face: l.face, gold: l.gold, status: l.status, pact: l.pact } : null)) as PactSnapshot['plates'],
      calls: (shown?.calls ?? []).map((c) => ({ caller: c.caller, right: c.right, points: c.points })),
      raises: (shown?.raises ?? []).map((r) => ({ seat: r.seat, answer: r.answer })),
      can: { call: !!tracker?.canCall(HUMAN), raise: !!tracker?.canRaise(HUMAN) },
      ended: tracker?.current().ended?.kind ?? null,
      moving: playing || queue.length > 0 || endPending || revealing,
      bonus: shown && shown.ended?.kind !== 'strangle' ? pointsSoFar(shown, HUMAN) : [0, 0],
    }),
    ownsEndMotif: () => tracker?.current().ended?.kind === 'score',
    finish: (r: GameResult): { result: FinishResult; reason: string | null } | null => finishFor(r, tracker?.current().ended ?? null),
  };
}

export type PactModeImpl = ReturnType<typeof createPactMode>;
