// The history list and the match's input: `renderHistory`, dropping the Bloom paint chrome, the
// lesson explanation an undo re-opens, `undoMove`, `cancelSel`, `renderThenAutoPlay`, `asksConfirm` and
// `onCardTap` (picking, Bloom by hand, throwing by tap). Moved out of main.ts unchanged and mounted
// where it used to run. `app` carries main.ts's functions and getters (setters where input writes)
// for its live state; nothing here keeps a copy.
import type { Action, Player, Tile } from '../../../src/engine/index.js';
import { PAUSE, TAP_WHY } from '../../../src/strings.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import type { Lesson } from '../lessons/lessons.js';
import type { AnimQueue } from '../logic/anim.js';
import { blastForPair } from '../logic/blast-input.js';
import { bloomNoRoom } from '../logic/bloom-room.js';
import { hapticFor, undoPitches } from '../logic/feedback.js';
import { forecastMove, needsConfirm } from '../logic/forecast.js';
import { fruitCardState } from '../logic/fruitcard.js';
import { futa04OneTap, kindCards, kindOf, onlyChoice, playNow, playNowBlast, targetHexes } from '../logic/interaction.js';
import type { NoteEvent } from '../logic/playnotes.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { tapAgainPlays } from '../logic/throw-pile.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import type { BoardView } from '../ui/board.js';
import { anim, removeAfter } from '../ui/effects.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $ } from './shared.js';
import type { CoachProgress, DrawUi } from './shared.js';

export type InputHooks = {
  readonly beginBloomKind: (kind: string, cardId?: number | null) => boolean;
  readonly blitzMatch: boolean;
  readonly blocking: () => boolean;
  readonly bloomKindsForCard: (id: number) => { kinds: string[]; kind: string; label: string; count: number; }[];
  readonly bloomKindsWith: (ids: readonly number[]) => { kinds: string[]; kind: string; label: string; count: number; }[];
  bloomMenu: boolean;
  bloomPick: number[];
  readonly board: BoardView;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  cardPinned: boolean;
  readonly coach: CoachProgress;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly fastForward: () => void;
  readonly grewThisTurn: () => null | "sprout" | "fruit";
  guideGoal: Action | null;
  readonly hintBloomPick: () => void;
  /** True when the move played and redrew the page itself (offline). */
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => boolean;
  inspectKey: string | null;
  readonly lessonActive: () => Lesson | null;
  lessonExplainAt: number;
  lessonExplainId: string;
  readonly lessonSeen: Set<string>;
  lessonShownKey: string;
  readonly log: string[];
  readonly myTurn: () => boolean;
  readonly note: (e: NoteEvent) => void;
  readonly onlineGateShut: () => boolean;
  readonly paintOnlineHudFromSession: () => void;
  readonly pickFruit: (id: number) => void;
  readonly queue: AnimQueue;
  readonly render: () => void;
  readonly revealWaitNotice: () => void;
  readonly sameFaceIn: (kind: string, id: number) => number;
  readonly save: () => boolean | undefined;
  readonly saveLessonMeta: () => void;
  readonly sayWhyAtPoint: (x: number, y: number, reason: string, host: HTMLElement | null) => void;
  scars: { key: string; owner: Player; age: number; tile?: Tile }[];
  readonly session: Session | null;
  readonly settings: Settings;
  shownScores: [number, number];
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly syncSessionFromOnline: (resetSelection?: boolean) => void;
  readonly timeScale: () => number;
};

export function mountInput(app: InputHooks) {
  const {
    beginBloomKind, blocking, bloomKindsForCard, bloomKindsWith, board, caption, fastForward,
    grewThisTurn, hintBloomPick, humanPlay, lessonActive, myTurn, note, onlineGateShut,
    paintOnlineHudFromSession, pickFruit, render, revealWaitNotice, sameFaceIn, save, saveLessonMeta,
    sayWhyAtPoint, sound, syncSessionFromOnline, timeScale,
  } = app;

  // ---------- history ----------

  function renderHistory() {
    const none = !app.log.length;
    $('history').replaceChildren(
      ...(none ? [PAUSE.historyEmpty] : app.log).map((line) => {
        const li = document.createElement('li');
        if (none) li.className = 'history-empty';
        li.textContent = line;
        return li;
      }),
    );
  }

  // ---------- input ----------

  /** Drop bloom paint / menu chrome without touching session selection or undo history. */
  function clearBloomPaintUi() {
    app.bloomMenu = false;
    app.draw = { ...app.DRAW0 };
    board.ghost(null);
  }

  /**
   * UNDO BRINGS THE LAST EXPLANATION BACK (owner, 2026-10-21: "after closing, clicking undo shows it
   * again" — and explicitly even if it had already been read). Taking a move back means the player is
   * about to redo it, so the sentence that taught it is worth re-reading; it is the same beat, so the
   * words are unchanged.
   *
   * Implemented by forgetting that this beat was read: `lessonSeen` is what suppresses it, so removing
   * the id re-opens the box on the next render. The read clock is reset too, so the fresh showing gets
   * its own full 3 s floor rather than inheriting an already-expired one.
   *
   * Levels 1-3 never reach here: there every non-lit control is refused, so Undo does not undo.
   */
  function lessonReopenExplanation() {
    if (!lessonActive() || !app.lessonExplainId) return;
    const opened = app.lessonSeen.delete(app.lessonExplainId);
    if (!opened) return;
    saveLessonMeta();
    app.lessonShownKey = '';
    app.lessonExplainId = '';
    app.lessonExplainAt = 0;
    render();
  }

  /** Takes back the player's last move of this turn (nothing hidden was revealed by it). */
  function undoMove() {
    if (!app.session || app.blitzMatch) return; // Blitz has no Undo (owner, 2026-11-06)
    note({ t: 'undo', at: Date.now() });
    fastForward();
    const before = app.session.state.board;
    if (isOnlineDuel()) {
      const os = getOnlineSession();
      if (!os || !os.undo()) return;
      syncSessionFromOnline(true);
      paintOnlineHudFromSession();
    } else if (!app.session.undo()) return;
    // An undo inside a lesson re-opens the sentence that taught the move being taken back.
    lessonReopenExplanation();
    // Overhaul item 9: the move runs backwards (its tiles sink away, cut tiles come back),
    // with a falling sound and a light double tap. The state itself is restored exactly.
    const after = app.session.state.board;
    const gone = Object.keys(before).filter((k) => before[k] && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    const back = Object.keys(after).filter((k) => after[k] && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    if (app.settings.sound) sound.undo(undoPitches(gone.length));
    const hp = hapticFor('undo', app.settings);
    if (hp) vibrate(true, hp as number | number[]);
    const f = timeScale();
    if (f > 0 && !app.settings.reduceMotion) {
      for (const k of gone) {
        const el = board.tile(k);
        if (!el) continue;
        const ghost = el.cloneNode(true) as SVGGElement;
        ghost.classList.add('undo-ghost');
        el.parentNode?.appendChild(ghost);
        removeAfter(anim(ghost, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.55) translateY(4px)' }], { duration: 260 * f, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }), ghost, 320 * f);
        // It is a copy of a tile that is no longer there: it goes on the clock too. A machine without frames to
        // spare never starts the fade (seen on GitHub, 431 ms a frame), and the tile looked placed.
        setTimeout(() => ghost.remove(), 320 * f + 400);
      }
      requestAnimationFrame(() => {
        for (const k of back) anim(board.tile(k), [{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 240 * f, delay: 120 * f, easing: 'ease-out', fill: 'backwards' });
      });
    }
    app.queue.reset(app.session.state.board);
    const v = app.session.view;
    app.shownScores = [v.score, v.opponentScore];
    app.scars = [];
    // Same paint/menu chrome cancelSel clears — render's !many path alone leaves bloomMenu open.
    clearBloomPaintUi();
    app.inspectKey = null;
    app.guideGoal = null;
    app.log.unshift('You took back a move.');
    save();
    render();
    app.smartCockpit?.hint('UNDONE');
  }

  function cancelSel() {
    app.bloomPick = [];
    clearBloomPaintUi();
    app.session?.cancel();
    app.inspectKey = null;
    app.cardPinned = false;
    render();
  }

  /**
   * A clear choice (one move on the picked spot) plays at once: no Confirm, Undo can take it back.
   * True when it played and the move redrew the page itself.
   */
  function maybeAutoPlay(): boolean {
    if (!app.session || !myTurn() || blocking()) return false;
    // Futa04 commits a complete card-and-target Sprout, including Strengthen. Blooms finish
    // through the drawing path (a painted shape of any size), so an inferred placement never spends
    // a partly chosen group. A Blast is a whole move at a target like a Sprout: it plays on the tap.
    const sprout = IS_FUTA04 && (app.session.sel.kind === null || app.session.sel.kind === 'sprout') ? onlyChoice(app.session.view, app.session.legal, { ...app.session.sel, kind: 'sprout' }) : null;
    // A Blast has no single card (it is a recipe), so it needs its own one-tap path: the tap on a
    // legal target is the whole move, exactly like Grow. Without this the recipe fell through to
    // the old "tap the tile again" confirmation (f24fdc8's intent, which never reached the board).
    const blast = IS_FUTA04 ? playNowBlast(app.session.view, app.session.legal, app.session.sel) : null;
    const a = blast ?? sprout ?? playNow(app.session.view, app.session.legal, app.session.sel) ?? (app.settings.confirmPolicy === 'never' ? onlyChoice(app.session.view, app.session.legal, app.session.sel) : null);
    return !!a && (!IS_FUTA04 || a.t !== 'Bloom') && !asksConfirm(a) && humanPlay(a);
  }

  /**
   * A tap's redraw, then the clear choice. Offline, a move that plays redraws the page itself, so
   * the in-between picture (the tile picked, the move not yet played) is not drawn first: it never
   * reached the screen, and it cost a whole page redraw on every Grow tap (performance pass,
   * 2026-12-05). Online the move waits for the server, so the picked tile shows at once as before.
   */
  function renderThenAutoPlay() {
    if (!isOnlineDuel() && maybeAutoPlay()) return;
    render();
    if (isOnlineDuel()) maybeAutoPlay();
  }

  /** Overhaul item 8: does this move wait for Confirm? (the "Confirm moves" setting and the forecast) */
  function asksConfirm(a: Action): boolean {
    if (IS_FUTA04 && a.t === 'Discard') return true;
    // Futa04's board moves are all one tap: Grow, Bloom, a Fruit card and now Blast place at once,
    // and Undo is the safety net (owner's rule, 2026-10-14: Blast no longer asks for a second tap).
    if (IS_FUTA04 && futa04OneTap(a)) return false;
    return !!app.session && needsConfirm(app.settings.confirmPolicy, forecastMove(app.session.view, a));
  }

  function onCardTap(id: number) {
    sound.unlock();
    if (!app.session) return;
    // Mid-reveal a tap must not skip the enemy's turn (and must not start mine early).
    if (onlineGateShut()) return revealWaitNotice();
    if (blocking()) fastForward();
    if (!myTurn()) return;
    // Before the draw a card cannot be used yet. It used to be selected silently, so the tap looked
    // broken; now it says why, at the card.
    if (IS_FUTA04 && !app.coach.tutorial && app.session.view.phase === 'DRAW') {
      const card = document.querySelector<HTMLElement>(`.hand .card[data-card="${id}"]`);
      const r = card?.getBoundingClientRect();
      if (r) sayWhyAtPoint(r.left + r.width / 2, r.top + r.height / 2, TAP_WHY.draw, document.body);
      return;
    }
    // A staged first game (first-games/): the lit cards ARE the move, so one touch on any of them lifts them all.
    const only = app.session.legal[0];
    const kind = lessonActive()?.script && only && 'cards' in only && only.cards.includes(id) && app.session.sel.kind === null ? kindOf(only) : null;
    if (kind) {
      sound.cardSelect();
      app.session.cancel();
      if (kind.startsWith('bloom-mega-')) app.session.tapKind(kind); else beginBloomKind(kind, id);
      render();
      return;
    }
    if (IS_FUTA04 && app.session.view.phase === 'ACT') {
      const bomb = app.session.view.hand.find(c => c.id === id)?.suit === null;
      if (bomb && app.session.sel.kind?.startsWith('bloom-mega-') && kindCards(app.session.sel.kind).includes(id)) {
        app.session.cancel();
        app.bloomPick = [];
        render();
        return;
      }
      const blast = blastForPair(app.session.legal, app.session.sel.card, id);
      if (blast) {
        app.session.cancel();
        app.draw = { ...app.DRAW0 };
        board.ghost(null);
        app.bloomPick = [];
        app.bloomMenu = false;
        app.inspectKey = null;
        app.session.tapKind(blast);
        sound.cardSelect();
        app.smartCockpit?.hint('BLAST');
        render();
        return;
      }
      const hasCombo = app.session.legal.some(a => a.t === 'Bloom' || a.t === 'MegaBomb');
      const matchingBlooms = bloomKindsForCard(id);
      const inBloomCard = matchingBlooms.length > 0;
      const sameAgain = app.session.sel.card === id || (app.bloomPick.length === 1 && app.bloomPick[0] === id);
      // NO ROOM (tester report, 2026-10-27): the card is part of a set or run in the hand, but the
      // board has no room to grow it, so no Bloom is legal and the tap is an ordinary card pick. Say
      // why on the display instead of leaving the player to read the silence as a bug. Words only:
      // the tap itself does exactly what it did before.
      if (!inBloomCard && bloomNoRoom(app.session.view, app.session.legal, id) !== null) app.smartCockpit?.hint('NO ROOM');
      if (grewThisTurn() && hasCombo) {
        // Bloom-related card: first tap stays on Bloom; tapping the same card again
        // (or any non-Bloom card) moves to Throw select → next tap confirms.
        if (!inBloomCard || sameAgain) {
          const end = app.session.legal.find(a => a.t === 'EndAct');
          if (end) {
            humanPlay(end);
            app.session.tapCard(id);
            render();
            return;
          }
        }
      }
      // BLOOM BY HAND (owner, 2026-10-23). A card that can bloom is first only PICKED (lifted, aqua):
      //   - the same card again: it is played as a plain one-tile Grow;
      //   - another card that blooms with it: both are held, and the player picks the rest from the
      //     hand; the moment the picked cards ARE a Bloom, it is time to paint it on the board;
      //   - while a Bloom is being painted, a card that makes it one longer extends it, a card of
      //     the Bloom puts it down, and any other card is chosen as usual.
      const painting = !!app.session.sel.kind?.startsWith('bloom-') && !app.session.sel.kind.startsWith('bloom-mega-');
      const clearPaint = () => { app.session!.cancel(); app.draw = { ...app.DRAW0 }; board.ghost(null); app.bloomMenu = false; };
      if (painting) {
        const group = kindCards(app.session.sel.kind!);
        if (group.includes(id)) {
          clearPaint();
          app.bloomPick = [];
          render();
          return;
        }
        const longer = bloomKindsWith([...group, id]).find((k) => kindCards(k.kind).length === group.length + 1);
        if (longer) {
          sound.cardSelect();
          beginBloomKind(longer.kind, group[0] ?? id);
          app.smartCockpit?.hint('BLOOM');
          render();
          return;
        }
        if (inBloomCard) {
          clearPaint();
          app.bloomPick = [id];
          sound.cardSelect();
          hintBloomPick();
          render();
          return;
        }
      }
      if (app.bloomPick.length === 1 && app.bloomPick[0] === id) {
        // The second tap on the same card: a plain one-tile Grow (chosen below, as any card is).
        app.bloomPick = [];
      } else if (app.bloomPick.includes(id)) {
        app.bloomPick = app.bloomPick.filter((x) => x !== id);
        hintBloomPick();
        render();
        return;
      } else if (inBloomCard) {
        const next = [...app.bloomPick, id];
        const fits = bloomKindsWith(next);
        // A card that does not bloom with the ones held starts a fresh pick of its own.
        app.bloomPick = fits.length ? next : [id];
        const exact = fits.length && next.length >= 3 ? fits.find((k) => kindCards(k.kind).length === next.length) : undefined;
        sound.cardSelect();
        clearPaint();
        app.inspectKey = null;
        if (exact) {
          beginBloomKind(exact.kind, sameFaceIn(exact.kind, next[0]!));
          app.bloomPick = [];
          app.smartCockpit?.hint('BLOOM');
        } else hintBloomPick();
        render();
        return;
      } else if (app.bloomPick.length) {
        // a card that cannot bloom ends the pick and is chosen as usual
        app.bloomPick = [];
      }
    }
    // The classic / test copies: no Confirm box, tapping a card of the waiting move again places it.
    // The product Throw step is NOT in this path: a second tap on the picked card deselects, and a
    // card tap never throws (owner, 2026-10-25). Throws are the swipe, the pile drop, or a pile tap.
    if (FEATURES.tapAgain && app.session.pending && tapAgainPlays(app.session.pending, id, IS_FUTA04)) return humanPlay(app.session.pending);
    sound.cardSelect();
    pickFruit(id);
    app.inspectKey = null;
    // a Fruit card with nothing to do says why, in one line
    if (app.session.view.hand.find((c) => c.id === id)?.suit === null) {
      const why = fruitCardState(app.session.view, app.session.legal, id).reason;
      if (why) caption(why, null, 'info');
    }
    // Classic only: tapping a card throws it directly (only the last card asks first, per "Confirm
    // moves"). The product always selects first and throws by gesture, never by card tap.
    if (!IS_FUTA04 && app.session.view.phase === 'DISCARD' && app.session.pending?.t === 'Discard' && !asksConfirm(app.session.pending)) return humanPlay(app.session.pending);
    // A card with just one place to grow picks it at once: one tap plays it (Undo takes it back). Not in a staged
    // first game: every card has one place there, and putting it down is the thing being learned.
    if (!lessonActive()?.script && app.session.sel.card !== null && app.session.sel.hex === null && (!IS_FUTA04 || app.session.view.hand.find(c => c.id === app.session!.sel.card)?.suit !== null)) {
      const only = [...targetHexes(app.session.view, app.session.legal, app.session.sel)];
      if (only.length === 1) app.session.tapHex(only[0]!);
    }
    renderThenAutoPlay();
  }
  return { renderHistory, undoMove, cancelSel, renderThenAutoPlay, asksConfirm, onCardTap };
}
