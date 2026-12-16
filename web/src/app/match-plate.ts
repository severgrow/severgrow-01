// THE MATCH PLATE (Steam pass D1, 2026-12-16; docs/DESKTOP-STEAM.md).
//
// On a laptop or a monitor the match's top-right quarter was empty, and the score was nowhere on
// screen during play (the slim header moved it into the pause panel). One read-out now sits there, on
// the right half's middle line between the header rail and the cockpit:
//
//   PRACTICE · MEDIUM          the kind of match (the pause panel's own words)
//     12          9            the two scores, rolling on the game's counter drum
//     YOU      OPPONENT
//       YOUR TURN              whose turn it is, a lamp in that side's colour
//
// It has no numbers of its own: renderHud paints it in the same pass as the hidden score row (the row
// the pause panel copies), and countScores rolls it when a step scores. A phone, the tutorial and a
// window too short to hold it never show it, and it costs nothing there: it paints only while it is
// up. At rest it is still text; a change rolls one drum wheel per changed digit and stops.
import { CAMPAIGN, HEADER, OPP, PAUSE } from '../../../src/strings.js';
import { renderCounterDrum } from '../ui/counter-drum.js';
import { CHAT_COLUMN_EVENT, PLATE_RAISED_VAR, plateBesideChat, raisedPlateTop, type ChatColumn } from '../logic/desk-column.js';
import './match-plate.css';

export type TurnSide = 'you' | 'bot' | 'over';

/** The pause panel's mode word: the campaign level, else Duel or Practice (one rule for both). */
export const matchModeWord = (campaignLevel: number | null, online: boolean): string =>
  campaignLevel ? CAMPAIGN.levelLabel(campaignLevel) : online ? PAUSE.duelMode : PAUSE.practiceMode;

/** The plate's small line: the kind of match, then the match's own word when it adds something. */
export const plateKicker = (mode: string, match: string): string => {
  const kind = mode.trim();
  const own = match.trim();
  return !own || own.toLowerCase() === kind.toLowerCase() ? kind : `${kind} · ${own}`;
};

/** Whose turn, in words: the match's own (the turn pill's), else online, where the pill stays empty
 *  because the duel strip owns the turn, the duel's two-phone words. */
export const plateTurn = (side: TurnSide, words: string, online: boolean): string => {
  const own = words.trim();
  if (own || !online) return own;
  return side === 'over' ? HEADER.finished : side === 'you' ? HEADER.yourTurn : HEADER.theirTurn;
};

/** The band between the header rail and the cockpit holds the plate with `air` above and below. */
export const plateFits = (band: { top: number; bottom: number }, height: number, air: number): boolean =>
  band.bottom - band.top >= height + 2 * air;

export type PlatePaint = {
  /** The match being shown (the Session): a new one paints plainly, a change within it rolls. */
  readonly match: object | null;
  readonly scores: readonly [number, number];
  /** False while a step is still playing: the numbers wait for countScores (or the settled render). */
  readonly settled: boolean;
  readonly side: TurnSide;
  readonly turnWords: string;
  readonly mode: string;
  readonly matchWord: string;
  readonly online: boolean;
};

export interface MatchPlate {
  /** The settled render's state (renderHud). */
  paint(p: PlatePaint): void;
  /** A step scored: roll to its numbers now, in step with the board (countScores). */
  count(match: object | null, to: readonly [number, number]): void;
}

const AIR = 24;

export const mountMatchPlate = (): MatchPlate => {
  const game = document.getElementById('game');
  const root = document.documentElement;
  const plate = document.createElement('aside');
  plate.id = 'match-plate';
  plate.setAttribute('aria-label', 'Score');
  plate.innerHTML = `<p class="mp-kicker"></p>
<div class="mp-scores"><span class="mp-side mp-you"><b class="mp-num"></b><small>You</small></span><span class="mp-side mp-bot"><b class="mp-num"></b><small></small></span></div>
<p class="mp-turn"></p>`;
  plate.querySelector('.mp-bot small')!.textContent = OPP.label;
  game?.append(plate);
  const kicker = plate.querySelector<HTMLElement>('.mp-kicker')!;
  const turn = plate.querySelector<HTMLElement>('.mp-turn')!;
  const num = (side: 'you' | 'bot') => plate.querySelector<HTMLElement>(`.mp-${side} .mp-num`)!;

  let match: object | null | undefined;
  let last: PlatePaint | null = null;
  /** The plate missed paints while it was down (a phone layout, the tutorial): repaint plainly. */
  let stale = true;
  const up = (): boolean => !!game && !game.hidden && root.dataset.quad === '1' && root.classList.contains('slim-hud')
    && !root.classList.contains('futa04-tutorial');

  /** New windows for the numbers: their first paint is plain (no roll from the last match's score). */
  const fresh = () => {
    for (const side of ['you', 'bot'] as const) {
      const b = document.createElement('b');
      b.className = 'mp-num';
      num(side).replaceWith(b);
    }
  };
  const setText = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };

  /** The bottom of the raised place last published for the docked chat ('' = none). */
  let raisedSaid = '';
  const publishRaised = (value: string) => {
    if (value === raisedSaid) return;
    raisedSaid = value;
    if (value) root.style.setProperty(PLATE_RAISED_VAR, value);
    else root.style.removeProperty(PLATE_RAISED_VAR);
  };
  let placing = 0;
  const place = () => {
    placing = 0;
    if (!up()) { publishRaised(''); return; }
    if (stale && last) { stale = false; match = undefined; paint(last); }
    // Read first, then write (one layout read per resize or cockpit move, never per frame).
    const box = document.getElementById('futa04-box')?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    let top = document.querySelector('.game > .hud')?.getBoundingClientRect().bottom ?? 44;
    for (const id of ['hud-rail', 'hud-brand']) {
      const r = document.getElementById(id)?.getBoundingClientRect();
      if (r && r.height > 0 && r.top < innerHeight / 3) top = Math.max(top, r.bottom);
    }
    const deck = document.getElementById('deck')?.getBoundingClientRect();
    const bottom = Math.min(box.top, deck && deck.height > 0 ? deck.top : box.top);
    plate.removeAttribute('data-fit');
    const height = plate.offsetHeight;
    const fits = plateFits({ top, bottom }, height, AIR);
    // THE COLUMN IS SHARED WITH THE OPEN MATCH CHAT (logic/desk-column.ts): above it the plate rises
    // to the top of the column; the chat reads that raised place and starts under it.
    const raised = raisedPlateTop(top);
    const y = plate.dataset.chat === 'raised' ? raised + height / 2 : (top + bottom) / 2;
    plate.style.setProperty('--mp-x', `${Math.round(innerWidth * 0.75)}px`);
    plate.style.setProperty('--mp-y', `${Math.round(y)}px`);
    if (!fits) plate.dataset.fit = '0';
    publishRaised(fits ? `${Math.round(raised + height)}px` : '');
  };
  const schedule = () => { if (!placing) placing = requestAnimationFrame(place); };
  window.addEventListener('resize', schedule);
  window.addEventListener('futasaku:cockpit-moved', schedule);
  window.addEventListener(CHAT_COLUMN_EVENT, (event) => {
    const where = plateBesideChat((event as CustomEvent<ChatColumn>).detail);
    if (where) plate.dataset.chat = where;
    else plate.removeAttribute('data-chat');
    schedule();
  });

  function paint(p: PlatePaint): void {
    last = p;
    if (!up()) { stale = true; return; }
    stale = false;
    if (p.match !== match) {
      match = p.match;
      fresh();
      schedule();
    }
    setText(kicker, plateKicker(p.mode, p.matchWord));
    const words = plateTurn(p.side, p.turnWords, p.online);
    setText(turn, words);
    turn.hidden = !words;
    if (turn.dataset.side !== p.side) turn.dataset.side = p.side;
    // A fresh window paints plainly whatever the moment; a settled render (or a step's count) rolls.
    if (p.settled || !num('you').classList.contains('count-drum')) {
      renderCounterDrum(num('you'), p.scores[0]);
      renderCounterDrum(num('bot'), p.scores[1]);
    }
  }

  return {
    paint,
    count(m, to) {
      if (!up() || m !== match) return;
      renderCounterDrum(num('you'), to[0]);
      renderCounterDrum(num('bot'), to[1]);
    },
  };
};
