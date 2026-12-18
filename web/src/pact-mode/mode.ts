// PACT on /test (docs/PACT.md, Phase 3): the mode itself, fetched only for a PACT match (the
// doorway is ./index.ts). Everything a PACT match adds to an ordinary offline match lives here:
//   the PICK      after the Who-starts ritual: three plates slide out of a slot, one is chosen,
//                 a GOLD switch, SEAL (LED: PICK A PACT, GOLD?, SEALED)
//   the PLATES    one machined metal plate per seat, yours on the left, theirs on the right: under
//                 the menu key and the logo on an upright phone, just above the score display on
//                 wider screens. Tap yours for its goal and progress. Tap theirs (or press and hold
//                 it) for THE TABLE: the three pacts it can be, in plain words, the ones it cannot be
//                 marked, and on your turn the Call It key. A used call stays marked under its plate
//   the MOMENTS   PUNCH, BREAK, each one sound and one movement, played after the move that caused
//                 it has been shown. A CALL is staged between the plates and held long enough to
//                 read: who calls, the pact named, then the verdict and what it paid
//   the REVEAL    at a score ending the room dims, sealed plates turn over one at a time, the
//                 score rolls to the totals and the motif lands the result; then the finish card
// The plates are never stored: they are rebuilt from the session's move log (./run.ts), so undo,
// a reload and the finish card always agree with the rules (src/pact).
import './pact-mode.css';
import { viewFor } from '../../../src/engine/index.js';
import type { Action, GameResult, Player, State } from '../../../src/engine/index.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactCall } from '../../../src/bots/pact/index.js';
import { ruledOut } from '../../../src/bots/pact/read.js';
import { isWeekKey, pactById, plateFor } from '../../../src/pact/index.js';
import type { PactState } from '../../../src/pact/index.js';
import type { FinishResult } from '../logic/log.js';
import type { Session } from '../logic/session.js';
import type { DisplayEvent } from '../player/display-readout.js';
import { askBot } from '../ui/botClient.js';
import { enterSurface } from '../ui/interface-motion.js';
import type { Sound } from '../ui/sound.js';
import { leafSvg } from './leaves.js';
import { KIND_WORD, LED, callMark, ledSigned, callNote, callStake, calloutWords, finishFor, goldAllowed, plateLabel, plateLook, signed, stakes, tableRows } from './look.js';
import type { PlateLook } from './look.js';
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
/** How long a press on their plate must last to open Call It. */
const HOLD_MS = 420;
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
  /** Places the opponent's card seat again (their plate under the logo pushes it down). */
  readonly placeSeat?: () => void;
  /**
   * On a computer the desk window keeps the table on show (app/desk-window.ts): a plate asks it to
   * bring the PACT pane forward instead of opening the small panel. True when it did.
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

/** A plate's face: the leaf (or the seal), at most two words, and the marks its state leaves. */
const plateBody = (look: PlateLook | null): string => {
  if (!look) return '';
  const mark = look.face === 'up' && look.tree ? leafSvg(look.tree) : SEAL_SVG;
  // A sealed plate says so in words only where the plates hang from the header as a matched pair.
  const words = look.face === 'up' && look.name ? `<span class="pp-name">${look.name}</span>` : '<span class="pp-name pp-sealed-word">SEALED</span>';
  return `<i class="pp-screw" aria-hidden="true"></i><span class="pp-mark">${mark}</span>${words}<i class="pp-hole" aria-hidden="true"></i><i class="pp-crack" aria-hidden="true"></i><i class="pp-burn" aria-hidden="true"></i><i class="pp-screw" aria-hidden="true"></i>`;
};

/** A pact on the table as a small plate (the table panel, the call moment, the pick). */
const miniPlate = (id: string, gold = false): string => {
  const def = pactById(id);
  return `<span class="pact-plate mini" data-face="up" data-status="sealed" data-gold="${gold ? 1 : 0}"><span class="pp-body">${plateBody({ face: 'up', gold, status: 'sealed', tree: def.tree, name: def.name, pact: id })}</span></span>`;
};

const paintPlate = (b: HTMLElement, look: PlateLook | null, mine: boolean, points: number | null, call: number | null = null) => {
  b.dataset.face = look?.face ?? 'none';
  b.dataset.status = look?.status ?? 'sealed';
  b.dataset.gold = look?.gold ? '1' : '0';
  const body = b.querySelector<HTMLElement>('.pp-body')!;
  body.innerHTML = plateBody(look);
  const pts = b.querySelector<HTMLElement>('.pp-pts')!;
  pts.textContent = points === null ? '' : signed(points);
  pts.hidden = points === null;
  pts.dataset.sign = points === null ? '' : points > 0 ? 'up' : points < 0 ? 'down' : 'zero';
  const mark = b.querySelector<HTMLElement>('.pp-call');
  if (mark) {
    mark.textContent = call === null ? '' : callMark(call);
    mark.hidden = call === null;
    mark.dataset.sign = call === null ? '' : call > 0 ? 'up' : 'down';
  }
  const said = look ? plateLabel(look, mine) : mine ? 'Your pact' : 'Their pact';
  b.setAttribute('aria-label', call === null ? said : `${said} ${mine ? 'Your' : 'Their'} call: ${callMark(call).toLowerCase()}.`);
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
  let lastPaint = '';

  // ---------- the rail: one plate per seat, just above the score display ----------
  const rail = el('div', 'pact-rail');
  rail.id = 'pact-rail';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', 'Pacts');
  const makePlate = (mine: boolean) => {
    const b = el('button', `pact-plate ${mine ? 'mine' : 'theirs'}`, '<span class="pp-body"></span><span class="pp-pts" hidden></span><span class="pp-call" hidden></span>');
    b.type = 'button';
    b.id = mine ? 'pact-mine' : 'pact-theirs';
    return b;
  };
  const mineEl = makePlate(true);
  const theirsEl = makePlate(false);
  const pop = el('div', 'pact-pop');
  pop.id = 'pact-pop';
  pop.hidden = true;
  // the call moment, staged between the plates (shown only while a call plays)
  const callout = el('div', 'pact-callout');
  callout.id = 'pact-callout';
  callout.hidden = true;
  callout.setAttribute('role', 'status');
  callout.setAttribute('aria-live', 'polite');
  rail.append(mineEl, theirsEl, callout, pop);
  // On the draw step the deck and discard grow upward by a quarter (information.css,
  // --draw-pile-scale, plus a small breath), so the rail rises by exactly what they would cover. Read
  // from layout boxes (transforms ignored) only when the row changes size: nothing runs at rest.
  const lift = () => {
    const host = rail.parentElement;
    const piles = host?.querySelector<HTMLElement>(':scope > .piles');
    if (!host || !piles || !piles.offsetHeight) return;
    const pile = piles.querySelector<HTMLElement>('.pile');
    const scale = Number.parseFloat(pile ? getComputedStyle(pile).getPropertyValue('--draw-pile-scale') : '') || 1.2532;
    const over = piles.offsetHeight * (scale * 1.035 - 1) - piles.offsetTop;
    rail.style.setProperty('--pact-lift', `${Math.max(0, Math.ceil(over))}px`);
  };
  let sized: ResizeObserver | null = null;
  // WHERE THE PLATES LIVE (owner, 2026-12-18: "on mobile it should be on top using the space the board
  // leaves on right and left, below the menu button and top right logo"). On a phone or tablet held
  // upright they hang from the header: yours under the menu key, theirs under the logo, mirrored.
  // Wider screens keep them just above the score display, beside the cockpit.
  const upright = typeof matchMedia === 'function' ? matchMedia('(orientation: portrait) and (max-width: 900px)') : null;
  const attachRail = () => {
    const top = !!upright?.matches;
    const host = top ? document.querySelector<HTMLElement>('#game .hud') : document.querySelector<HTMLElement>('#dock .table-row');
    if (!host || rail.parentElement === host) return;
    rail.classList.toggle('pact-top', top);
    document.documentElement.removeAttribute('data-pact-pop');
    delete pop.dataset.drop;
    pop.hidden = true;
    mineEl.setAttribute('aria-expanded', 'false');
    theirsEl.setAttribute('aria-expanded', 'false');
    sized?.disconnect();
    sized = null;
    if (top) {
      host.append(rail);
      return;
    }
    host.classList.add('pact-host');
    host.prepend(rail);
    sized = typeof ResizeObserver === 'function' ? new ResizeObserver(lift) : null;
    sized?.observe(host);
    lift();
  };
  // Their card's seat sits in the same corner as their plate: while the plate hangs there, the seat
  // moves below it (layout's `data-seat-clear`), and back when the plate goes.
  let seatClear = false;
  const clearSeat = (on: boolean) => {
    if (on === seatClear) return;
    seatClear = on;
    theirsEl.toggleAttribute('data-seat-clear', on);
    hooks.placeSeat?.();
  };
  // Turning the phone moves the plates (an event, never a poll).
  upright?.addEventListener('change', () => {
    if (rail.hidden) return;
    attachRail();
    clearSeat(rail.classList.contains('pact-top'));
  });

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
  /** What this seat's one call paid, once it is used. */
  const callOf = (ps: PactState, seat: Player): number | null => ps.calls.find((c) => c.caller === seat)?.points ?? null;

  /** Paint both plates from `shown` (only when something about them changed). */
  const paint = () => {
    if (!shown) {
      rail.hidden = true;
      clearSeat(false);
      return;
    }
    attachRail();
    rail.hidden = false;
    clearSeat(rail.classList.contains('pact-top'));
    const [a, b] = looks(shown);
    const calls = [callOf(shown, HUMAN), callOf(shown, BOT)] as const;
    const key = JSON.stringify([a, b, pointsOf(shown, HUMAN), pointsOf(shown, BOT), calls]);
    if (key === lastPaint) return;
    lastPaint = key;
    paintPlate(mineEl, a, true, pointsOf(shown, HUMAN), calls[0]);
    paintPlate(theirsEl, b, false, pointsOf(shown, BOT), calls[1]);
  };

  /** One plate turns over (a flip, or a fade with Reduce motion) and shows its new state. */
  const turnOver = async (b: HTMLElement) => {
    const body = b.querySelector<HTMLElement>('.pp-body')!;
    if (motion()) {
      await body.animate([{ transform: 'perspective(240px) rotateY(0deg)' }, { transform: 'perspective(240px) rotateY(90deg)' }], { duration: 130, easing: 'cubic-bezier(.5,0,.9,.6)' }).finished.catch(() => undefined);
    } else {
      await body.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 }).finished.catch(() => undefined);
    }
    lastPaint = '';
    paint();
    if (motion()) body.animate([{ transform: 'perspective(240px) rotateY(-90deg)' }, { transform: 'perspective(240px) rotateY(0deg)' }], { duration: 190, easing: 'cubic-bezier(.2,.7,.3,1)' });
    else body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  };

  const plateOf = (seat: Player) => (seat === HUMAN ? mineEl : theirsEl);

  const engineScores = (): [number, number] => {
    const v = hooks.session()?.view;
    return v ? [v.score, v.opponentScore] : [0, 0];
  };

  /** Plays one moment: one sound, one movement, one LED line. */
  const present = async (m: PactMoment, after: PactState) => {
    if (m.k === 'end') return reveal(m.ending, after);
    if (m.k === 'punch' || m.k === 'break') {
      const mine = m.seat === HUMAN;
      shown = after;
      const b = plateOf(m.seat);
      if (m.k === 'punch') {
        snd((s) => { s.ritualLock(); s.chime(0.07); });
        led(LED.punch(m.points), mine ? 'green' : 'red');
      } else {
        snd((s) => s.cutMedium());
        led(m.points ? `${LED.broken} ${ledSigned(m.points)}` : LED.broken, mine ? 'red' : 'green');
      }
      await turnOver(b);
      if (m.k === 'punch' && motion()) b.querySelector('.pp-hole')?.animate([{ transform: 'scale(1.9)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
      hooks.countScores(engineScores());
      await wait(motion() ? 520 : 200);
      return;
    }
    await presentCall(m, after);
  };

  /**
   * A call, staged between the plates and held long enough to read: who calls and the pact named,
   * then the verdict and what it paid (2026-12-18: the bot's call was one LED word, easy to miss).
   * Their call is held longer than mine (I know what I named).
   */
  const presentCall = async (m: Extract<PactMoment, { k: 'call' }>, after: PactState) => {
    const mineCall = m.caller === HUMAN;
    const target = plateOf(mineCall ? BOT : HUMAN);
    const words = calloutWords(mineCall, m.right, m.points);
    const read = mineCall ? CALL_READ.mine : CALL_READ.theirs;
    closePop();
    callout.innerHTML = `<p class="pc-who">${words.who}</p>${miniPlate(m.named)}<p class="pc-verdict"></p>`;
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
      lastPaint = '';
      paint();
      if (motion()) {
        target.querySelector('.pp-burn')?.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 260, easing: 'cubic-bezier(.3,.7,.3,1)' });
        target.querySelector('.pp-body')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(3px)' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.3,1)' });
      }
    } else {
      snd((s) => s.snap(0.55));
      led(mineCall ? LED.miss(m.points) : LED.missed, mineCall ? 'red' : 'green');
      lastPaint = '';
      paint();
    }
    hooks.countScores(engineScores());
    await wait(read.verdict);
    await callout.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).finished.catch(() => undefined);
    callout.hidden = true;
    callout.innerHTML = '';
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
    const { ps, moments } = synced;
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

  // ---------- my plate: tap for its goal and progress ----------
  const closePop = () => {
    document.documentElement.removeAttribute('data-pact-pop');
    delete pop.dataset.drop;
    pop.hidden = true;
    pop.innerHTML = '';
    pop.dataset.for = '';
    mineEl.setAttribute('aria-expanded', 'false');
    theirsEl.setAttribute('aria-expanded', 'false');
  };
  /** The panel arrives the shared way (dropping from the plates when they hang from the header). */
  const showPop = () => {
    document.documentElement.setAttribute('data-pact-pop', '');
    pop.hidden = false;
    // Beside the cockpit it opens upward; where that would leave the screen (a phone held sideways),
    // it opens downward instead. One read when it opens, nothing while it stays.
    const top = rail.classList.contains('pact-top');
    delete pop.dataset.drop;
    if (!top && pop.getBoundingClientRect().top < 8) pop.dataset.drop = 'down';
    enterSurface(pop, { travel: top || pop.dataset.drop === 'down' ? -4 : 4 });
  };
  /** The call made on this seat's plate, if any, in one line. */
  const callLine = (seat: Player): string => {
    const c = shown?.calls.find((x) => x.caller === other(seat));
    if (!c) return '';
    return `<p class="pp-sub pp-called"><span>${c.caller === HUMAN ? 'YOU CALLED' : 'THEY CALLED'} ${pactById(c.named).name}</span><span data-sign="${c.points > 0 ? 'up' : 'down'}">${c.right ? 'RIGHT' : 'WRONG'} ${signed(c.points)}</span></p>`;
  };
  /** A plate's goal, what it pays and how far along it is (the small panel and the desk window). */
  const infoMarkup = (seat: Player): string | null => {
    if (!shown || !tracker) return null;
    const look = looks(shown)[seat];
    if (!look) return null;
    if (look.face === 'sealed') return `<p class="pp-line">${SEAL_SVG.replace('pact-leaf', 'pp-leaf-big')}<span>SEALED${look.gold ? ' · GOLD' : ''}</span></p>${callLine(seat)}`;
    const def = pactById(look.pact!);
    const pick = shown.seats[seat].pick!;
    const { win, lose } = stakes(def.id, pick.gold);
    const prog = 'progress' in def && def.progress ? def.progress(shown.ledger[seat], tracker.position(), seat) : null;
    const have = prog ? Math.min(prog.have, prog.need) : 0;
    const progress = prog && prog.need > 0 && shown.seats[seat].status === 'sealed'
      ? `<p class="pp-meter"><i style="--f:${(have / prog.need).toFixed(3)}"></i><b>${have} / ${prog.need}</b></p>`
      : '';
    return `<p class="pp-line">${leafSvg(def.tree, 'pp-leaf-big')}<span>${def.name}</span>${pick.gold ? '<span class="pt-gold">GOLD</span>' : ''}</p>` +
      `<p class="pp-goal">${def.goal}</p>` +
      `<p class="pp-sub"><span>${KIND_WORD[def.kind]}</span><span>${signed(win)}${lose ? ` / ${signed(lose)}` : ''}</span></p>${progress}${callLine(seat)}`;
  };
  const openInfo = (seat: Player) => {
    const html = infoMarkup(seat);
    if (html === null) return;
    pop.dataset.for = seat === HUMAN ? 'mine' : 'theirs';
    pop.innerHTML = html;
    showPop();
    (seat === HUMAN ? mineEl : theirsEl).setAttribute('aria-expanded', 'true');
  };

  mineEl.addEventListener('click', () => {
    if (hooks.deskTable?.()) { closePop(); snd((s) => s.click()); return; }
    if (pop.dataset.for === 'mine') return closePop();
    closePop();
    openInfo(HUMAN);
    snd((s) => s.click());
  });

  // ---------- their plate: THE TABLE (what it can be) and Call It ----------
  let holdTimer = 0;
  let held = false;
  /** Your turn, but your own move (or a moment) is still landing: the table may open, the call waits. */
  const LANDING = 'LANDING';
  const callBlock = (): string | null => {
    const s = hooks.session();
    if (!s || !tracker || !run || !shown) return 'NOT NOW';
    if (s.state.phase === 'GAME_OVER') return null;
    if (shown.seats[BOT].status !== 'sealed') return null;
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
   * options are to call"). A tap on their sealed plate, or a press and hold, opens the three pacts on
   * the table, each as its plate, its goal in plain words and what it pays; the ones their plate
   * cannot be are marked. On my turn, with my call unused, a pact can be chosen and CALL shows the
   * stake; otherwise the last line says when a call can be made.
   */
  /** The three pacts on the table, as rows that can be chosen when a call can be made now. `close`:
   *  the small panel's own close key (the desk window has none: it is always there). */
  const tableMarkup = (why: string, close: boolean): { html: string; callable: boolean } | null => {
    if (!shown || !tracker || !run) return null;
    const theirGold = shown.seats[BOT].pick?.gold ?? false;
    const wrong = shown.calls.find((c) => c.caller === HUMAN && !c.right)?.named ?? null;
    const rows = tableRows(run.offer, ruledOut(tracker.current().ledger[BOT], tracker.position(), BOT), wrong);
    const callable = why === '' || why === LANDING;
    const tag = callable ? 'button' : 'div';
    const list = rows.map((r) => {
      const attrs = callable ? `type="button" role="radio" aria-checked="false"${r.out ? ' disabled' : ''}` : 'role="listitem"';
      return `<${tag} class="pact-row${r.out ? ' out' : ''}" ${attrs} data-pact="${r.id}" aria-label="${r.name.toLowerCase()}: ${r.goal.toLowerCase()}. ${r.note.toLowerCase()}.">` +
        `${miniPlate(r.id)}<span class="pc-goal">${r.goal}</span><span class="pc-kind">${r.note}</span></${tag}>`;
    }).join('');
    const x = close ? '<button type="button" class="btn ghost icon-only pact-call-x" aria-label="Close">\u00d7</button>' : '';
    const html = `<p class="pt-head"><span>ON THE TABLE</span>${theirGold ? '<span class="pt-gold">GOLD \u00d72</span>' : ''}</p>` +
      `<div class="pact-table" role="${callable ? 'radiogroup' : 'list'}" aria-label="Their pact is one of these">${list}</div>` +
      (callable
        ? `<div class="pact-call-keys">${x}<button type="button" class="btn primary pact-call-go" disabled>CALL</button></div>`
        : `<div class="pact-call-keys"><p class="pt-note">${callNote(why)}</p>${x}</div>`);
    return { html, callable };
  };
  /** Choosing a row arms CALL with its stake; CALL makes the call. `chosen` keeps a choice across a
   *  repaint of the same table (the desk window repaints when the match moves on). */
  const wireTable = (box: HTMLElement, o: { chosen?: string | null; onChoose?: (id: string | null) => void; beforeCall?: () => void } = {}) => {
    const theirGold = shown?.seats[BOT].pick?.gold ?? false;
    let named: string | null = null;
    const go = box.querySelector<HTMLButtonElement>('.pact-call-go');
    const choose = (b: HTMLButtonElement, quiet: boolean) => {
      named = b.dataset.pact!;
      for (const r of box.querySelectorAll<HTMLElement>('button.pact-row')) r.setAttribute('aria-checked', String(r === b));
      if (go) {
        go.disabled = false;
        go.textContent = `CALL \u00b1${callStake(named, theirGold)}`;
      }
      o.onChoose?.(named);
      if (quiet) return;
      led(LED.call(callStake(named, theirGold)), 'amber', 1400);
      snd((s) => s.click());
    };
    for (const b of box.querySelectorAll<HTMLButtonElement>('button.pact-row')) {
      b.addEventListener('click', () => { if (!b.disabled) choose(b, false); });
      if (o.chosen && b.dataset.pact === o.chosen && !b.disabled) choose(b, true);
    }
    go?.addEventListener('click', () => {
      if (!named) return;
      o.beforeCall?.();
      void humanCall(named);
    });
  };
  const openTable = () => {
    if (hooks.deskTable?.()) { closePop(); snd((s) => s.press()); return; }
    const why = callBlock();
    if (why === null) return openInfo(BOT);
    const table = tableMarkup(why, true);
    if (!table) return;
    closePop();
    pop.dataset.for = table.callable ? 'call' : 'table';
    theirsEl.setAttribute('aria-expanded', 'true');
    pop.innerHTML = table.html;
    showPop();
    wireTable(pop, { beforeCall: closePop });
    pop.querySelector('.pact-call-x')!.addEventListener('click', () => { closePop(); theirsEl.focus(); });
    snd((s) => s.press());
    (pop.querySelector<HTMLElement>('button.pact-row:not([disabled])') ?? pop.querySelector<HTMLElement>('.pact-call-x'))?.focus({ preventScroll: true });
  };

  // ---------- THE DESK WINDOW'S PACT PANE (a computer): both pacts always on show ----------
  // Yours on the left (its goal, what it pays, how far along), theirs on the right: the three pacts
  // on the table, chosen and called from there on your turn, or their pact itself once it is face up.
  // Repainted from the same render the plates follow, and only when what it says has changed.
  let desk: { host: HTMLElement; on: boolean; sig: string; chosen: string | null } | null = null;
  const deskPaint = () => {
    if (!desk || !desk.on) return;
    const why = callBlock();
    const mine = infoMarkup(HUMAN) ?? '';
    const table = why === null ? null : tableMarkup(why, false);
    const theirs = why === null ? infoMarkup(BOT) ?? '' : table?.html ?? '';
    const sig = `${mine}|${theirs}`;
    if (sig === desk.sig) return;
    const had = desk.host.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pact ?? '.pact-call-go' : null;
    desk.sig = sig;
    if (!table?.callable) desk.chosen = null;
    desk.host.innerHTML = `<div id="pact-desk" class="pact-desk">` +
      `<section class="pd-col pd-mine" aria-label="Your pact"><p class="pt-head"><span>YOUR PACT</span></p><div class="pd-info">${mine}</div></section>` +
      `<section class="pd-col pd-theirs" aria-label="Their pact">${why === null ? `<p class="pt-head"><span>THEIR PACT</span></p><div class="pd-info">${theirs}</div>` : theirs}</section></div>`;
    const d = desk;
    if (table?.callable) wireTable(d.host, { chosen: d.chosen, onChoose: (id) => { d.chosen = id; } });
    if (table) wireDetail(d.host, shown?.seats[BOT].pick?.gold ?? false);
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
    const rest = `<b>THEIR PACT IS ONE OF THESE</b>${gold ? '<span class="pt-gold">GOLD \u00d72</span>' : ''}`;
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
  let pressedAt = 0;
  theirsEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    held = false;
    clearTimeout(holdTimer);
    pressedAt = e.timeStamp;
    theirsEl.dataset.pressing = '1';
    holdTimer = window.setTimeout(() => {
      held = true;
      delete theirsEl.dataset.pressing;
      openTable();
    }, HOLD_MS);
  });
  const release = () => {
    clearTimeout(holdTimer);
    delete theirsEl.dataset.pressing;
  };
  theirsEl.addEventListener('pointerup', (e) => {
    // A press as long as the hold IS a hold, even when a busy page handles the lift before the hold's
    // timer runs (CI's WebKit did, 2026-12-18): the input's own timestamps measure the press.
    const timing = theirsEl.dataset.pressing === '1';
    release();
    if (timing && !held && e.timeStamp - pressedAt >= HOLD_MS) { held = true; openTable(); }
  });
  theirsEl.addEventListener('pointercancel', release);
  theirsEl.addEventListener('pointerleave', release);
  theirsEl.addEventListener('contextmenu', (e) => e.preventDefault());
  theirsEl.addEventListener('click', () => {
    // a hold already opened the table; a tap (or Enter / Space) opens it too, or closes it again
    if (held) { held = false; return; }
    if (pop.dataset.for === 'theirs' || pop.dataset.for === 'call' || pop.dataset.for === 'table') return closePop();
    openTable();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      e.stopPropagation();
      const back = pop.dataset.for === 'mine' ? mineEl : theirsEl;
      closePop();
      back.focus();
    }
  }, true);
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !rail.contains(e.target as Node)) closePop();
  }, true);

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
    const before = shown ?? after;
    const veil = el('div', 'pact-reveal');
    veil.id = 'pact-reveal';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-label', 'Pacts revealed');
    const seatBox = (seat: Player) => {
      const box = el('div', `pr-seat ${seat === HUMAN ? 'you' : 'bot'}`, `<span class="pr-who">${seat === HUMAN ? 'YOU' : 'THEM'}</span>`);
      const plate = makePlate(seat === HUMAN);
      plate.id = '';
      plate.tabIndex = -1;
      plate.classList.add('big');
      paintPlate(plate, looks(before)[seat], seat === HUMAN, null);
      box.append(plate, el('b', 'pr-pts'));
      return { box, plate };
    };
    const seats = [seatBox(HUMAN), seatBox(BOT)] as const;
    const plates = el('div', 'pr-plates');
    plates.append(seats[0].box, seats[1].box);
    const score = ending.kind === 'score';
    const base = score ? ending.base : engineScores();
    const pre = pointsSoFar(before);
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
        paintPlate(plate, look, seat === HUMAN, null);
        if (motion() && !skip) body.animate([{ transform: 'perspective(300px) rotateY(-90deg)' }, { transform: 'perspective(300px) rotateY(0)' }], { duration: 210, easing: 'cubic-bezier(.2,.7,.3,1)' });
      } else paintPlate(plate, look, seat === HUMAN, null);
      const pts = ending.pact[seat];
      const chip = seats[seat].box.querySelector<HTMLElement>('.pr-pts')!;
      chip.textContent = score ? signed(pts) : '';
      chip.dataset.sign = pts > 0 ? 'up' : pts < 0 ? 'down' : 'zero';
      await beat(460);
    }
    shown = after;
    lastPaint = '';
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

  // ---------- the PICK ----------
  const helpSeen = () => { try { return localStorage.getItem(HELP_SEEN_KEY) === '1'; } catch { return true; } };
  const markHelp = () => { try { localStorage.setItem(HELP_SEEN_KEY, '1'); } catch { /* this visit only */ } };

  const showHelp = (layer: HTMLElement): Promise<void> => new Promise((done) => {
    const help = el('div', 'pact-help', '<h2 id="pact-help-title">PACT</h2>' +
      '<ol><li>Pick one pact. It stays secret.</li><li>Do it, and it pays its points.</li><li>Gold pays double, or costs its value.</li><li>Tap their plate: the three it can be.</li><li>Call theirs once, on your turn. Right takes its points; wrong pays them.</li></ol>' +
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
        lastPaint = '';
        paint();
        for (const [i, b] of [mineEl, theirsEl].entries()) {
          if (motion()) b.animate([{ transform: `translateX(${i ? 18 : -18}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, delay: 120 + i * 90, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
        }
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
    lastPaint = '';
    for (const w of quietWaiters) w();
    quietWaiters = [];
    pickOpen?.cancel();
    document.getElementById('pact-reveal')?.remove();
    closePop();
    rail.hidden = true;
    clearSeat(false);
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
      return pointsSoFar(shown);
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
      bonus: shown && shown.ended?.kind !== 'strangle' ? pointsSoFar(shown) : [0, 0],
    }),
    ownsEndMotif: () => tracker?.current().ended?.kind === 'score',
    finish: (r: GameResult): { result: FinishResult; reason: string | null } | null => finishFor(r, tracker?.current().ended ?? null),
  };
}

export type PactModeImpl = ReturnType<typeof createPactMode>;
