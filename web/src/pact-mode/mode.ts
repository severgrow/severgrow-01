// PACT on /test (docs/PACT.md, Phase 3): the mode itself, fetched only for a PACT match (the
// doorway is ./index.ts). Everything a PACT match adds to an ordinary offline match lives here:
//   the PICK      after the Who-starts ritual: three plates slide out of a slot, one is chosen,
//                 a GOLD switch, SEAL (LED: PICK A PACT, GOLD?, SEALED)
//   the KEY       nothing of PACT sits on the board (owner, 2026-12-19: "this doesn't look elegant,
//                 covers the board ... Make the pacts menu be a dark glass window that opens at the
//                 bulb icon while being lit different colors for different statuses. Exchange bulb
//                 with pact logo too, etc etc no more icons in the game"). The cockpit's bulb key is
//                 lent to PACT for the match: the word PACT under one small lamp, lit by your own
//                 pact (look.ts `keyLight`)
//   the WINDOW    the key opens the game's dark glass where Match Intel opens: your pact (its goal,
//                 what it pays, how far along), theirs (the three it can be, the ones it cannot be
//                 marked, and on your turn CALL), in words and the pacts' own nameplates. On a
//                 computer the desk window's PACT pane shows the same, always
//   the MOMENTS   PUNCH, BREAK of my own pact: one sound, the LED's words and the lamp striking its
//                 new colour. Theirs stays face down until the end (owner, 2026-12-19): what it did
//                 shows only at the reveal, or when a right call burns it. A CALL is staged in the
//                 window and held long enough to read: who calls, the pact named, then the verdict
//                 and what it paid
//   the REVEAL    at a score ending the room dims, sealed plates turn over one at a time, the
//                 score rolls to the totals and the motif lands the result; then the finish card
// The plates are never stored: they are rebuilt from the session's move log (./run.ts), so undo,
// a reload and the finish card always agree with the rules (src/pact).
import './pact-mode.css';
import { viewFor } from '../../../src/engine/index.js';
import type { Action, GameResult, Player, State } from '../../../src/engine/index.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactCall } from '../../../src/bots/pact/index.js';
import { isWeekKey, pactById, plateFor } from '../../../src/pact/index.js';
import type { PactState } from '../../../src/pact/index.js';
import type { FinishResult } from '../logic/log.js';
import type { Session } from '../logic/session.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import type { DisplayEvent } from '../player/display-readout.js';
import { belowTheMark } from '../player/clear-of-mark.js';
import type { KeyLoan } from '../player/help.js';
import { readingBox } from '../player/reading-box.js';
import { askBot } from '../ui/botClient.js';
import { enterSurface } from '../ui/interface-motion.js';
import type { Sound } from '../ui/sound.js';
import { leafSvg } from './leaves.js';
import { KIND_WORD, LED, callNote, callStake, calloutWords, finishFor, goldAllowed, keyLabel, keyLight, ledSigned, plateLabel, plateLook, signed, stakes, stateWords, tableRows } from './look.js';
import type { KeyLight, PlateLook } from './look.js';
import { PactTracker, botPick, humanPick, isPactRun, newPactRun, pactWeekOf, pointsSoFar } from './run.js';
import type { PactMoment, PactRun } from './run.js';

const HUMAN: Player = 0;
const BOT: Player = 1;
const other = (p: Player): Player => (p === HUMAN ? BOT : HUMAN);
/**
 * How long a call is held on screen (2026-12-18 player pass: the bot's call used to be one LED word
 * for 0.9 s, easy to miss). Reading time, not motion: Reduce motion keeps it and only drops the slide.
 */
const CALL_READ = { theirs: { name: 1100, verdict: 1600 }, mine: { name: 650, verdict: 1200 } } as const;
const HELP_SEEN_KEY = 'severgrow.pact.help.v1';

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
   * On a computer the desk window keeps both pacts on show (app/desk-window.ts): the key asks it to
   * bring the PACT pane forward instead of opening the window. True when it did.
   */
  readonly deskTable?: () => boolean;
};

type Store = { save: (run: PactRun) => void };

export type PactSnapshot = {
  picked: boolean;
  plates: [PlateSeen | null, PlateSeen | null];
  calls: { caller: Player; right: boolean; points: number }[];
  ended: 'score' | 'strangle' | null;
  moving: boolean;
  bonus: [number, number];
};
type PlateSeen = Pick<PlateLook, 'face' | 'gold' | 'status' | 'pact'>;

const SEAL_SVG = '<svg class="pact-leaf" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><circle cx="12" cy="12" r="7.6"/><path d="M12 7.2L16.8 12L12 16.8L7.2 12Z"/><circle cx="12" cy="12" r="1.2"/></g></svg>';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

/**
 * A plate's face: two screws, at most two words and the marks its state leaves. The pick and the
 * reveal engrave its leaf (or the seal) too; in a match the plate is a nameplate only (`mark` off:
 * "no more icons in the game").
 */
const plateBody = (look: PlateLook | null, mark = true): string => {
  if (!look) return '';
  const leaf = !mark ? '' : `<span class="pp-mark">${look.face === 'up' && look.tree ? leafSvg(look.tree) : SEAL_SVG}</span>`;
  const words = look.face === 'up' && look.name ? `<span class="pp-name">${look.name}</span>` : '<span class="pp-name">SEALED</span>';
  return `<i class="pp-screw" aria-hidden="true"></i>${leaf}${words}<i class="pp-hole" aria-hidden="true"></i><i class="pp-crack" aria-hidden="true"></i><i class="pp-burn" aria-hidden="true"></i><i class="pp-screw" aria-hidden="true"></i>`;
};

/** A pact as a small plate: its look's state, gold inlay and (in the pick only) its leaf. */
const plateMarkup = (look: PlateLook, mark: boolean): string =>
  `<span class="pact-plate mini" data-face="${look.face}" data-status="${look.status}" data-gold="${look.gold ? 1 : 0}"><span class="pp-body">${plateBody(look, mark)}</span></span>`;
/** A pact on the table as its nameplate (the window, the desk pane, the call moment). */
const nameplate = (id: string): string => {
  const def = pactById(id);
  return plateMarkup({ face: 'up', gold: false, status: 'sealed', tree: def.tree, name: def.name, pact: id }, false);
};

/** A plate at the reveal (the pick's own plate, leaf and all). */
const paintPlate = (b: HTMLElement, look: PlateLook | null, mine: boolean) => {
  b.dataset.face = look?.face ?? 'none';
  b.dataset.status = look?.status ?? 'sealed';
  b.dataset.gold = look?.gold ? '1' : '0';
  b.querySelector<HTMLElement>('.pp-body')!.innerHTML = plateBody(look);
  b.setAttribute('aria-label', look ? plateLabel(look, mine) : mine ? 'Your pact' : 'Their pact');
};

export function createPactMode(hooks: ModeHooks, store: Store) {
  let run: PactRun | null = null;
  let tracker: PactTracker | null = null;
  /** The plates as SHOWN: they turn over when a moment plays, never before. */
  let shown: PactState | null = null;
  let queue: { m: PactMoment; ps: PactState }[] = [];
  let playing = false;
  let endPending = false;
  let revealing = false;
  let quietWaiters: (() => void)[] = [];
  let decidedCall = -1;
  let match = 0;
  let lastLogLen = -1;
  let lastLast: Action | undefined;

  const led = (message: string, mode: DisplayEvent['mode'] = 'amber', duration = 1500) =>
    hooks.led({ message, priority: 85, duration, mode });
  /** The same words and colours as a normal match's result (the display shortens them to WIN, LOSS, DRAW). */
  const resultLed = (winner: Player | null): [string, DisplayEvent['mode'], number] =>
    winner === null ? ['DRAW GAME', 'ivory', 1700] : winner === HUMAN ? ['YOU WIN', 'green', 1700] : ['OPP WINS', 'red', 1700];
  const snd = (f: (s: Sound) => void) => { if (hooks.soundOn()) try { f(hooks.sound); } catch { /* sound is a nicety */ } };
  const motion = () => !hooks.reduceMotion();

  const looks = (ps: PactState | null): [PlateLook | null, PlateLook | null] =>
    ps ? [plateLook(plateFor(ps, HUMAN, HUMAN)), plateLook(plateFor(ps, BOT, HUMAN))] : [null, null];

  const pointsOf = (ps: PactState, seat: Player): number | null =>
    ps.seats[seat].status === 'sealed' ? null : pointsSoFar({ ...ps, calls: [] })[seat];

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
    win.dataset.pact = next;
    if (!k || next === light) return;
    const was = light;
    light = next;
    k.dataset.pact = next;
    k.setAttribute('aria-label', keyLabel(looks(shown)[HUMAN]));
    if (was && motion()) {
      face.querySelector('.pf-lamp')?.animate([{ filter: 'brightness(2.6)', opacity: 1 }, { filter: 'brightness(1)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
    }
  };

  // ---------- THE WINDOW: the game's dark glass, where Match Intel opens ----------
  const win = el('section', 'pact-window');
  win.id = 'pact-window';
  win.hidden = true;
  win.setAttribute('role', 'dialog');
  win.setAttribute('aria-labelledby', 'pact-window-title');
  win.setAttribute(BACK_CLOSES, '');
  win.innerHTML = '<div class="pw-bar"><h2 class="pw-title" id="pact-window-title"><i class="pf-lamp" aria-hidden="true"></i>PACT</h2>' +
    '<button type="button" class="pw-close" aria-label="Close">\u00d7</button></div>' +
    '<div class="pw-body"></div><div class="pact-callout" id="pact-callout" role="status" aria-live="polite" hidden></div>';
  const winBody = win.querySelector<HTMLElement>('.pw-body')!;
  const callout = win.querySelector<HTMLElement>('#pact-callout')!;
  let winSig = '';
  let winChosen: string | null = null;
  const onStage = () => win.dataset.moment === '1';
  /** Over the cockpit, rising above it, clear of the logo: Match Intel's own place. Read when it
   *  opens and when the screen changes size, never at rest. */
  const place = () => {
    const dock = document.getElementById('dock');
    if (!dock || win.hidden) return;
    const box = belowTheMark(readingBox(dock.getBoundingClientRect(), innerWidth, innerHeight), document.getElementById('hud-brand')?.getBoundingClientRect());
    win.style.left = `${box.left}px`;
    win.style.top = `${box.top}px`;
    win.style.width = `${box.width}px`;
    win.style.height = `${box.height}px`;
  };
  const openWindow = (focus: boolean) => {
    if (!shown) return;
    if (!win.isConnected) document.getElementById('game')?.append(win);
    win.hidden = false;
    winPaint(true);
    place();
    addEventListener('resize', place);
    key?.setAttribute('aria-expanded', 'true');
    enterSurface(win, { travel: 4 });
    if (focus) (win.querySelector<HTMLElement>('button.pact-row:not([disabled])') ?? win.querySelector<HTMLElement>('.pw-close'))?.focus({ preventScroll: true });
  };
  const closeWindow = (refocus = false) => {
    if (win.hidden) return;
    win.hidden = true;
    removeEventListener('resize', place);
    winSig = '';
    winChosen = null;
    key?.setAttribute('aria-expanded', 'false');
    if (refocus && key?.isConnected) key.focus({ preventScroll: true });
  };
  /** The key: on a computer it brings the desk window's PACT pane forward; elsewhere it opens the
   *  window (or closes it, where the window leaves the key in view). */
  const pressKey = () => {
    if (onStage()) return;
    if (hooks.deskTable?.()) { closeWindow(); snd((s) => s.press()); return; }
    if (!win.hidden) { closeWindow(true); snd((s) => s.click()); return; }
    if (!shown) return;
    openWindow(true);
    snd((s) => s.press());
  };
  win.querySelector('.pw-close')!.addEventListener('click', () => { if (!onStage()) { closeWindow(true); snd((s) => s.click()); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !win.hidden && !onStage()) {
      e.stopPropagation();
      closeWindow(true);
    }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (!win.hidden && !onStage() && !win.contains(t) && !key?.contains(t)) closeWindow();
  }, true);

  /** Paint the window from `shown` (only when what it says has changed). */
  const winPaint = (force = false) => {
    if (win.hidden || onStage()) return;
    const panes = panesMarkup();
    if (!panes) return;
    if (!force && panes.html === winSig) return;
    const had = win.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pact ?? (document.activeElement?.classList.contains('pact-call-go') ? '.pact-call-go' : null) : null;
    winSig = panes.html;
    if (!panes.callable) winChosen = null;
    winBody.innerHTML = `<div class="pact-panes">${panes.html}</div>`;
    // the table's last line (CALL, or when it can be made) stays in view while the rows scroll
    if (panes.table) winBody.dataset.foot = '1';
    else delete winBody.dataset.foot;
    if (panes.callable) wireTable(winBody, { chosen: winChosen, onChoose: (id) => { winChosen = id; } });
    if (had) winBody.querySelector<HTMLElement>(had === '.pact-call-go' ? had : `[data-pact="${had}"]`)?.focus({ preventScroll: true });
  };

  const paint = () => {
    paintKey();
    winPaint();
  };

  const engineScores = (): [number, number] => {
    const v = hooks.session()?.view;
    return v ? [v.score, v.opponentScore] : [0, 0];
  };

  /** Plays one moment: one sound, the LED's words and the lamp's new light. */
  const present = async (m: PactMoment, after: PactState) => {
    if (m.k === 'end') return reveal(m.ending, after);
    if (m.k === 'punch' || m.k === 'break') {
      const mine = m.seat === HUMAN;
      shown = after;
      if (m.k === 'punch') {
        snd((s) => { s.ritualLock(); s.chime(0.07); });
        led(LED.punch(m.points), mine ? 'green' : 'red');
      } else {
        snd((s) => s.cutMedium());
        led(m.points ? `${LED.broken} ${ledSigned(m.points)}` : LED.broken, mine ? 'red' : 'green');
      }
      paint();
      deskPaint();
      hooks.countScores(engineScores());
      await wait(motion() ? 520 : 200);
      return;
    }
    await presentCall(m, after);
  };

  /**
   * A call, staged in the window and held long enough to read: who calls and the pact named, then
   * the verdict and what it paid (2026-12-18: the bot's call was one LED word, easy to miss). Their
   * call is held longer than mine (I know what I named). The window opens for it and closes after
   * (it stays open only if I had it open to look while they called).
   */
  const presentCall = async (m: Extract<PactMoment, { k: 'call' }>, after: PactState) => {
    const mineCall = m.caller === HUMAN;
    const words = calloutWords(mineCall, m.right, m.points);
    const read = mineCall ? CALL_READ.mine : CALL_READ.theirs;
    const wasOpen = !win.hidden;
    const hadFocus = win.contains(document.activeElement);
    win.dataset.moment = '1';
    if (!wasOpen) openWindow(false);
    callout.innerHTML = `<p class="pc-who">${words.who}</p>${nameplate(m.named)}<p class="pc-verdict"></p>`;
    callout.dataset.who = mineCall ? 'you' : 'them';
    callout.dataset.good = '';
    callout.hidden = false;
    if (motion()) callout.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
    else callout.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    led(mineCall ? LED.call(Math.abs(m.points)) : LED.theyCall, 'amber', read.name + 200);
    snd((s) => (mineCall ? s.press() : s.ritualLock()));
    await wait(read.name);
    shown = after;
    const verdict = callout.querySelector<HTMLElement>('.pc-verdict')!;
    verdict.textContent = words.verdict;
    callout.dataset.good = words.good ? '1' : '0';
    verdict.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    if (m.right) {
      snd((s) => s.rumble());
      led(LED.burned, mineCall ? 'green' : 'red');
      if (motion()) callout.querySelector('.pact-plate .pp-body')?.animate([{ opacity: 1 }, { opacity: 0.55 }], { duration: 420, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
    } else {
      snd((s) => s.snap(0.55));
      led(mineCall ? LED.miss(m.points) : LED.missed, mineCall ? 'red' : 'green');
    }
    paintKey();
    deskPaint();
    hooks.countScores(engineScores());
    await wait(read.verdict);
    await callout.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).finished.catch(() => undefined);
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    if (mineCall || !wasOpen) closeWindow(mineCall && hadFocus);
    else winPaint(true);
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
      return; // never: a call can not be taken back (see `settle`)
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

  // ---------- what the window and the desk pane say ----------
  /** The call made on this seat's plate, if any, in one line. */
  const callLine = (seat: Player): string => {
    const c = shown?.calls.find((x) => x.caller === other(seat));
    if (!c) return '';
    return `<p class="pp-sub pp-called"><span>${c.caller === HUMAN ? 'YOU CALLED' : 'THEY CALLED'} ${pactById(c.named).name}</span><span data-sign="${c.points > 0 ? 'up' : 'down'}">${c.right ? 'RIGHT' : 'WRONG'} ${signed(c.points)}</span></p>`;
  };
  /** A pact's column head: whose, its state in its own light (and what it paid), gold. */
  const headLine = (seat: Player, look: PlateLook, state?: string): string =>
    `<p class="pt-head"><span>${seat === HUMAN ? 'YOUR PACT' : 'THEIR PACT'}</span>` +
    `<span class="pt-state" data-light="${keyLight(look)}">${state ?? stateWords(look, shown ? pointsOf(shown, seat) : null)}</span>` +
    (look.gold ? '<span class="pt-gold">GOLD</span>' : '') + '</p>';
  /** A face-up pact: its nameplate, its goal, what it pays, how far along, and the call made on it. */
  const infoMarkup = (seat: Player): string => {
    if (!shown || !tracker) return '';
    const look = looks(shown)[seat];
    if (!look) return '';
    if (look.face === 'sealed') return `<p class="pp-goal pp-quiet">Face down until the end.</p>${callLine(seat)}`;
    const def = pactById(look.pact!);
    const pick = shown.seats[seat].pick!;
    const { win: paid, lose } = stakes(def.id, pick.gold);
    const prog = 'progress' in def && def.progress ? def.progress(shown.ledger[seat], tracker.position(), seat) : null;
    const have = prog ? Math.min(prog.have, prog.need) : 0;
    const progress = prog && prog.need > 0 && shown.seats[seat].status === 'sealed'
      ? `<p class="pp-meter"><i style="--f:${(have / prog.need).toFixed(3)}"></i><b>${have} / ${prog.need}</b></p>`
      : '';
    // the same row as the table's: nameplate, then the goal over what it pays
    return `<div class="pp-line">${plateMarkup(look, false)}<span class="pc-goal">${def.goal}</span><span class="pc-kind">${KIND_WORD[def.kind]} ${signed(paid)}${lose ? ` / ${signed(lose)}` : ''}</span></div>` +
      `${progress}${callLine(seat)}`;
  };

  /** Your turn, but your own move (or a moment) is still landing: the table may open, the call waits. */
  const LANDING = 'LANDING';
  const callBlock = (): string | null => {
    const s = hooks.session();
    if (!s || !tracker || !run || !shown) return 'NOT NOW';
    if (s.state.phase === 'GAME_OVER') return null;
    if (looks(shown)[BOT]?.face !== 'sealed') return null;
    if (shown.calls.some((c) => c.caller === HUMAN)) return 'CALLED ALREADY';
    if (s.state.turnPlayer !== HUMAN || s.state.actor !== HUMAN) return 'YOUR TURN ONLY';
    if (hooks.busy() || playing || queue.length) return LANDING;
    return tracker.canCall(HUMAN) ? '' : 'NOT NOW';
  };
  /** Until the move on screen has landed (a few frames; gives up after 4 s, then the call is refused). */
  const landed = (): Promise<void> => new Promise((done) => {
    const until = performance.now() + 4000;
    const look = () => (callBlock() !== LANDING || performance.now() > until ? done() : void requestAnimationFrame(look));
    look();
  });
  /**
   * THE TABLE (2026-12-18 player pass: "during the game there is no way to look up what the pact
   * options are to call"): the three pacts their face-down plate can be, each as its nameplate, its
   * goal in plain words and what it pays; the ones it cannot be (a gold plate is never a vow, and my
   * wrong call) are marked. On my turn, with my call unused, a pact can be chosen and CALL shows the
   * stake; otherwise the last line says when.
   */
  const tableMarkup = (why: string): { html: string; callable: boolean } | null => {
    if (!shown || !tracker || !run) return null;
    const wrong = shown.calls.find((c) => c.caller === HUMAN && !c.right)?.named ?? null;
    const rows = tableRows(run.offer, shown.seats[BOT].pick?.gold ?? false, wrong);
    const callable = why === '' || why === LANDING;
    const tag = callable ? 'button' : 'div';
    const list = rows.map((r) => {
      const attrs = callable ? `type="button" role="radio" aria-checked="false"${r.out ? ' disabled' : ''}` : 'role="listitem"';
      return `<${tag} class="pact-row${r.out ? ' out' : ''}" ${attrs} data-pact="${r.id}" aria-label="${r.name.toLowerCase()}: ${r.goal.toLowerCase()}. ${r.note.toLowerCase()}.">` +
        `${nameplate(r.id)}<span class="pc-goal">${r.goal}</span><span class="pc-kind">${r.note}</span></${tag}>`;
    }).join('');
    const html = `<div class="pact-table" role="${callable ? 'radiogroup' : 'list'}" aria-label="Their pact is one of these">${list}</div>` +
      (callable
        ? '<div class="pact-call-keys"><button type="button" class="btn primary pact-call-go" disabled>CALL</button></div>'
        : `<div class="pact-call-keys"><p class="pt-note">${callNote(why)}</p></div>`);
    return { html, callable };
  };
  /** Both pacts, yours then theirs: the window and the desk pane say the same. */
  const panesMarkup = (): { html: string; callable: boolean; table: boolean } | null => {
    if (!shown || !tracker || !run) return null;
    const [mine, theirs] = looks(shown);
    if (!mine || !theirs) return null;
    const why = callBlock();
    const table = why === null ? null : tableMarkup(why);
    return {
      html: `<section class="pd-col pd-mine" aria-label="Your pact">${headLine(HUMAN, mine)}<div class="pd-info">${infoMarkup(HUMAN)}</div></section>` +
        `<section class="pd-col pd-theirs" aria-label="Their pact">${table ? headLine(BOT, theirs, 'ONE OF THESE') + table.html : headLine(BOT, theirs) + `<div class="pd-info">${infoMarkup(BOT)}</div>`}</section>`,
      callable: !!table?.callable,
      table: !!table,
    };
  };
  /** Choosing a row arms CALL with its stake; CALL makes the call. `chosen` keeps a choice across a
   *  repaint of the same table (the match moves on while it is open). */
  const wireTable = (box: HTMLElement, o: { chosen?: string | null; onChoose?: (id: string | null) => void } = {}) => {
    let named: string | null = null;
    const go = box.querySelector<HTMLButtonElement>('.pact-call-go');
    const choose = (b: HTMLButtonElement, quiet: boolean) => {
      named = b.dataset.pact!;
      for (const r of box.querySelectorAll<HTMLElement>('button.pact-row')) r.setAttribute('aria-checked', String(r === b));
      if (go) {
        go.disabled = false;
        go.textContent = `CALL \u00b1${callStake(named)}`;
      }
      o.onChoose?.(named);
      if (quiet) return;
      led(LED.call(callStake(named)), 'amber', 1400);
      snd((s) => s.click());
    };
    for (const b of box.querySelectorAll<HTMLButtonElement>('button.pact-row')) {
      b.addEventListener('click', () => { if (!b.disabled) choose(b, false); });
      if (o.chosen && b.dataset.pact === o.chosen && !b.disabled) choose(b, true);
    }
    go?.addEventListener('click', () => {
      if (named) void humanCall(named);
    });
  };

  // ---------- THE DESK WINDOW'S PACT PANE (a computer): both pacts always on show ----------
  // Yours on the left, theirs on the right: the same words as the window, chosen and called from
  // there on your turn. Repainted from the same render the key follows, and only when what it says
  // has changed.
  let desk: { host: HTMLElement; on: boolean; sig: string; chosen: string | null } | null = null;
  const deskPaint = () => {
    if (!desk || !desk.on) return;
    const panes = panesMarkup();
    const sig = panes?.html ?? '';
    if (sig === desk.sig) return;
    const had = desk.host.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pact ?? '.pact-call-go' : null;
    desk.sig = sig;
    if (!panes?.callable) desk.chosen = null;
    desk.host.innerHTML = `<div id="pact-desk" class="pact-panes">${sig}</div>`;
    const d = desk;
    if (panes?.callable) wireTable(d.host, { chosen: d.chosen, onChoose: (id) => { d.chosen = id; } });
    if (d.host.querySelector('.pd-theirs .pact-table')) wireDetail(d.host, shown?.seats[BOT].pick?.gold ?? false);
    if (had) (d.host.querySelector<HTMLElement>(had === '.pact-call-go' ? had : `[data-pact="${had}"]`))?.focus({ preventScroll: true });
  };
  /** A short window (a laptop's 720-768 px) lays the table's three plates side by side: their goals
   *  then read on one line beside CALL, for the plate under the pointer, in focus or chosen. A tall
   *  window shows every goal in its row and never shows this line (the pane's CSS decides). */
  const wireDetail = (host: HTMLElement, gold: boolean) => {
    const keys = host.querySelector<HTMLElement>('.pd-theirs .pact-call-keys');
    if (!keys) return;
    const line = document.createElement('p');
    line.className = 'pd-detail';
    line.setAttribute('aria-hidden', 'true');
    const rest = `<b>THEIR PACT IS ONE OF THESE</b>${gold ? '<span class="pt-gold">GOLD</span>' : ''}`;
    const tell = (row: HTMLElement | null) => {
      const goal = row?.querySelector('.pc-goal')?.textContent ?? '';
      const note = row?.querySelector('.pc-kind')?.textContent ?? '';
      line.innerHTML = row ? `<b>${goal}</b><span${row.classList.contains('out') ? ' class="pd-out"' : ''}>${note}</span>` : rest;
    };
    const chosen = () => host.querySelector<HTMLElement>('.pact-row[aria-checked="true"]');
    for (const row of host.querySelectorAll<HTMLElement>('.pact-row')) {
      row.addEventListener('pointerenter', () => tell(row));
      row.addEventListener('focus', () => tell(row));
      row.addEventListener('click', () => tell(row));
      row.addEventListener('pointerleave', () => tell(chosen()));
      row.addEventListener('blur', () => tell(chosen()));
    }
    tell(chosen());
    keys.prepend(line);
  };
  const deskPane = (host: HTMLElement) => {
    desk = { host, on: false, sig: '', chosen: null };
    const d = desk;
    return {
      show: () => { d.on = true; deskPaint(); },
      hide: () => { d.on = false; },
      dispose: () => { if (desk === d) desk = null; host.replaceChildren(); },
    };
  };

  const humanCall = async (named: string) => {
    if (callBlock() === LANDING) await landed();
    const s = hooks.session();
    const why = callBlock();
    if (!s || !tracker || why !== '') {
      if (why) { led(why === LANDING ? 'NOT NOW' : why, 'amber', 1200); snd((x) => x.illegal()); }
      return;
    }
    follow();
    // A call is final: the moves before it this turn can no longer be taken back.
    s.settle();
    const m = tracker.call(HUMAN, named);
    run = tracker.run;
    store.save(run);
    playing = true;
    try {
      await presentCall(m, tracker.current());
    } finally {
      playing = false;
      hooks.render();
    }
  };

  // ---------- the bot: its moves, its call ----------
  const botMove = (st: State, planned: readonly Action[], level: BotLevel, seed: number): Promise<Action> => {
    const s = hooks.session();
    if (s && tracker && run?.picks[0] && run.picks[1]) {
      follow();
      return askBot(viewFor(st, BOT), level, seed, tracker.botSeen(BOT, planned));
    }
    return askBot(viewFor(st, BOT), level, seed);
  };

  const beforeBotStep = async (st: State) => {
    await quiet();
    const s = hooks.session();
    void st;
    if (!s || !tracker || !run) return;
    const now = s.state;
    if (now.phase !== 'DRAW' || now.turnPlayer !== BOT || now.actor !== BOT || decidedCall === now.turnNumber) return;
    decidedCall = now.turnNumber;
    follow();
    await quiet();
    if (!tracker || !run || hooks.session() !== s || s.state !== now || !tracker.canCall(BOT)) return;
    const named = pactCall(viewFor(now, BOT), run.bot, tracker.callSeen(BOT));
    if (!named) return;
    const m = tracker.call(BOT, named);
    run = tracker.run;
    store.save(run);
    playing = true;
    try {
      await presentCall(m, tracker.current());
    } finally {
      playing = false;
      hooks.render();
    }
  };

  // ---------- the REVEAL ----------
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
      const plate = el('span', `pact-plate big ${seat === HUMAN ? 'mine' : 'theirs'}`, '<span class="pp-body"></span>');
      plate.setAttribute('role', 'img');
      paintPlate(plate, looks(before)[seat], seat === HUMAN);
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
    const beat = (ms: number) => (skip ? Promise.resolve() : wait(motion() ? ms : Math.min(ms, 260)));
    requestAnimationFrame(() => veil.classList.add('on'));
    led(score ? LED.reveal : 'STRANGLE', 'amber', 2400);
    await beat(420);
    for (const seat of [HUMAN, BOT] as const) {
      const was = before.seats[seat].status;
      const { plate } = seats[seat];
      const look = looks(after)[seat];
      if (was === 'sealed' || plate.dataset.face === 'sealed') {
        snd((s) => s.tick());
        const body = plate.querySelector<HTMLElement>('.pp-body')!;
        if (motion() && !skip) await body.animate([{ transform: 'perspective(300px) rotateY(0)' }, { transform: 'perspective(300px) rotateY(90deg)' }], { duration: 150, easing: 'ease-in' }).finished.catch(() => undefined);
        paintPlate(plate, look, seat === HUMAN);
        if (motion() && !skip) body.animate([{ transform: 'perspective(300px) rotateY(-90deg)' }, { transform: 'perspective(300px) rotateY(0)' }], { duration: 210, easing: 'cubic-bezier(.2,.7,.3,1)' });
      } else paintPlate(plate, look, seat === HUMAN);
      const pts = ending.pact[seat];
      const chip = seats[seat].box.querySelector<HTMLElement>('.pr-pts')!;
      chip.textContent = score ? signed(pts) : '';
      chip.dataset.sign = pts > 0 ? 'up' : pts < 0 ? 'down' : 'zero';
      await beat(460);
    }
    shown = after;
    paint();
    deskPaint();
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

  // ---------- the PICK ----------
  const helpSeen = () => { try { return localStorage.getItem(HELP_SEEN_KEY) === '1'; } catch { return true; } };
  const markHelp = () => { try { localStorage.setItem(HELP_SEEN_KEY, '1'); } catch { /* this visit only */ } };

  const showHelp = (layer: HTMLElement): Promise<void> => new Promise((done) => {
    const help = el('div', 'pact-help', '<h2 id="pact-help-title">PACT</h2>' +
      '<ol><li>Pick one pact. It stays secret.</li><li>Do it, and it pays its points.</li><li>Gold pays double, or costs its value.</li><li>The PACT key shows yours, and the three theirs can be.</li><li>Call theirs once, on your turn. Right takes its points; wrong pays them.</li></ol>' +
      '<button type="button" class="btn primary pact-help-ok">Got it</button>');
    help.setAttribute('role', 'dialog');
    help.setAttribute('aria-modal', 'true');
    help.setAttribute('aria-labelledby', 'pact-help-title');
    layer.append(help);
    const ok = help.querySelector<HTMLButtonElement>('.pact-help-ok')!;
    ok.addEventListener('click', () => {
      markHelp();
      help.remove();
      snd((s) => s.click());
      done();
    });
    ok.focus();
  });

  let pickOpen: { layer: HTMLElement; cancel: () => void } | null = null;

  /** Both secret picks. Resolves once sealed (or at once if they already are). */
  const pick = (): Promise<void> => {
    const s = hooks.session();
    if (!run || run.picks[0] || !s) return Promise.resolve();
    const my = match;
    return new Promise<void>((resolve) => {
      const layer = el('div', 'pact-pick');
      layer.id = 'pact-pick';
      layer.setAttribute('role', 'dialog');
      layer.setAttribute('aria-modal', 'true');
      layer.setAttribute('aria-label', 'Pick a pact');
      const offer = run!.offer;
      const cards = offer.map((id, i) => {
        const def = pactById(id);
        const { win } = stakes(id, false);
        return `<button type="button" class="pact-choice" role="radio" aria-checked="false" data-pact="${id}" style="--i:${i}">` +
          `<span class="pact-plate" data-face="up" data-status="sealed" data-gold="0"><span class="pp-body">${plateBody({ face: 'up', gold: false, status: 'sealed', tree: def.tree, name: def.name, pact: id })}</span></span>` +
          `<span class="pc-goal">${def.goal}</span><span class="pc-kind">${KIND_WORD[def.kind]} <b>${signed(win)}</b></span></button>`;
      }).join('');
      layer.innerHTML = `<div class="pk-inner"><div class="pk-head"><p class="pk-readout" aria-live="polite">${LED.pick}</p><button type="button" class="btn ghost icon-only pk-help" aria-label="What is PACT?">?</button></div>` +
        `<div class="pk-slot" aria-hidden="true"></div><div class="pk-offer" role="radiogroup" aria-label="Pacts on the table">${cards}</div>` +
        `<label class="row switch-row pk-gold"><span><b>GOLD</b> <small class="pk-stake"></small></span><input type="checkbox" disabled aria-label="Gold" /></label>` +
        `<button type="button" class="btn primary big pk-seal" disabled>SEAL</button></div>`;
      const readout = layer.querySelector<HTMLElement>('.pk-readout')!;
      const gold = layer.querySelector<HTMLInputElement>('.pk-gold input')!;
      const stakeEl = layer.querySelector<HTMLElement>('.pk-stake')!;
      const seal = layer.querySelector<HTMLButtonElement>('.pk-seal')!;
      let chosen: string | null = null;
      const say = (text: string, mode: DisplayEvent['mode'] = 'amber') => {
        readout.textContent = text;
        led(text, mode, 2600);
      };
      const syncStake = () => {
        if (!chosen) return;
        const def = pactById(chosen);
        const allowed = goldAllowed(def.kind);
        gold.disabled = !allowed;
        if (!allowed) gold.checked = false;
        const { win, lose } = stakes(chosen, gold.checked);
        stakeEl.textContent = allowed ? `${signed(win)}${lose ? ` / ${signed(lose)}` : ''}` : 'NOT ON VOWS';
        for (const c of layer.querySelectorAll<HTMLElement>('.pact-choice')) {
          const plate = c.querySelector<HTMLElement>('.pact-plate')!;
          plate.dataset.gold = c.dataset.pact === chosen && gold.checked ? '1' : '0';
        }
      };
      for (const c of layer.querySelectorAll<HTMLButtonElement>('.pact-choice')) {
        c.addEventListener('click', () => {
          chosen = c.dataset.pact!;
          for (const o of layer.querySelectorAll<HTMLElement>('.pact-choice')) o.setAttribute('aria-checked', String(o === c));
          snd((s) => s.click());
          seal.disabled = false;
          syncStake();
          say(goldAllowed(pactById(chosen).kind) ? LED.gold : 'SEAL IT');
        });
      }
      gold.addEventListener('change', () => {
        snd((s) => s.toggle(gold.checked));
        syncStake();
      });
      const finish = () => {
        layer.remove();
        pickOpen = null;
        resolve();
      };
      seal.addEventListener('click', () => {
        if (!chosen || !run || my !== match) return;
        run = botPick(humanPick(run, chosen, gold.checked && goldAllowed(pactById(chosen).kind)));
        store.save(run);
        const sess = hooks.session();
        if (sess) {
          tracker = new PactTracker(run, sess.start);
          shown = tracker.sync(sess.log, { quiet: true }).ps;
          lastLogLen = sess.log.length;
          lastLast = sess.log[sess.log.length - 1];
        }
        snd((s) => s.ritualFiled());
        say(LED.sealed, 'ivory');
        layer.classList.add('sealing');
        // the key's lamp lights as the pacts seal
        paint();
        void wait(motion() ? 380 : 120).then(finish);
      });
      layer.querySelector('.pk-help')!.addEventListener('click', () => void showHelp(layer));
      document.getElementById('game')?.append(layer);
      pickOpen = { layer, cancel: finish };
      snd((s) => s.ritualLock());
      say(LED.pick);
      requestAnimationFrame(() => layer.classList.add('on'));
      if (!helpSeen()) void showHelp(layer).then(() => layer.querySelector<HTMLElement>('.pact-choice')?.focus());
      else layer.querySelector<HTMLElement>('.pact-choice')?.focus();
    });
  };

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
    decidedCall = -1;
    lastLogLen = -1;
    lastLast = undefined;
    for (const w of quietWaiters) w();
    quietWaiters = [];
    pickOpen?.cancel();
    document.getElementById('pact-reveal')?.remove();
    callout.hidden = true;
    callout.innerHTML = '';
    delete win.dataset.moment;
    closeWindow();
    returnKey();
  };

  return {
    /** `week`: a /test link may name the week (`?pactweek=2026-W51`) so a check gets the same deal. */
    newRun: (seed: number, bot: number, week?: string): PactRun =>
      newPactRun(seed, week && isWeekKey(week) ? week : pactWeekOf(new Date()), bot),
    open(r: PactRun, opts: { fresh: boolean }) {
      reset();
      if (!isPactRun(r)) return;
      run = r;
      store.save(r);
      // the bulb becomes the PACT key for this match, its lamp out until the pacts are sealed
      paintKey();
      const s = hooks.session();
      if (s && r.picks[0] && r.picks[1]) {
        tracker = new PactTracker(r, s.start);
        try {
          shown = tracker.sync(s.log, { quiet: true }).ps;
        } catch {
          tracker = null;
          shown = null;
        }
        lastLogLen = s.log.length;
        lastLast = s.log[s.log.length - 1];
        paint();
        hooks.render();
      } else if (!opts.fresh) {
        // a reload during the pick: pick again (the table is the same), then let the bot play
        void pick().then(() => {
          hooks.setPregameHold(false);
          hooks.render();
          hooks.scheduleBot();
        });
      }
    },
    close: reset,
    pick,
    botMove,
    beforeBotStep,
    scoreBonus: (): [number, number] => {
      if (!shown || shown.ended?.kind === 'strangle') return [0, 0];
      return pointsSoFar(shown, HUMAN);
    },
    sync() {
      follow();
      paint();
      deskPaint();
    },
    deskPane,
    sealed: () => !!(run?.picks[0] && run.picks[1]),
    holdsFinish: () => endPending || revealing,
    /** Tests (read-only): the plates as shown, the calls, and whether a moment is still playing. */
    snapshot: (): PactSnapshot => ({
      picked: !!(run?.picks[0] && run.picks[1]),
      plates: looks(shown).map((l) => (l ? { face: l.face, gold: l.gold, status: l.status, pact: l.pact } : null)) as PactSnapshot['plates'],
      calls: (shown?.calls ?? []).map((c) => ({ caller: c.caller, right: c.right, points: c.points })),
      ended: tracker?.current().ended?.kind ?? null,
      moving: playing || queue.length > 0 || endPending || revealing,
      bonus: shown && shown.ended?.kind !== 'strangle' ? pointsSoFar(shown, HUMAN) : [0, 0],
    }),
    ownsEndMotif: () => tracker?.current().ended?.kind === 'score',
    finish: (r: GameResult): { result: FinishResult; reason: string | null } | null => finishFor(r, tracker?.current().ended ?? null),
  };
}

export type PactModeImpl = ReturnType<typeof createPactMode>;
