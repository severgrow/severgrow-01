// Painting a Bloom by hand and the board's taps: picking Bloom cards, the painted path and its ghost,
// the finger/mouse handlers, the "why not" note under a refused tap, a hex tap, inspect and hold, the
// Fruit pick, and the in-game replay of the opponent's last turn. Moved out of main.ts unchanged and
// mounted where it used to run. main.ts keeps the live painting state (`draw`, `DRAW0`, the picked
// recipe in `drawCombo`, `beginBloomKind`); `app` carries its functions and getters (setters where
// this code writes) for that live state, so nothing here keeps a copy.
import { coordKey, viewFor } from '../../../src/engine/index.js';
import type { Action, Player, State, View } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { BLOOM, OPP } from '../../../src/strings.js';
import { IS_FUTA04 } from '../channel.js';
import { PAINT_RESOLVE, paintResolve } from '../juice-plus/paint-resolve.js';
import { juicePlusOn } from '../switches.js';
import type { Lesson } from '../lessons/lessons.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { bloomEndpoints, deskClick, deskHover, deskShape, deskTrace, drawNext, drawStarts, endpointBloom, hexAtPoint, hexesAlong, paintDragBegin, paintEnter, paintGhost, paintMatch, paintProblem, paintRetarget, paintTap, suggestBloom, unavailable } from '../logic/draw.js';
import type { Combo, Desk, Ghost as DrawGhost, Meld, Pt } from '../logic/draw.js';
import { fruitOffer, hexTapIntent } from '../logic/fruitcard.js';
import { EMPTY_SEL, kindCards, moveButtons } from '../logic/interaction.js';
import { REPLAY_SPEED } from '../logic/opponent.js';
import { rulesFor } from '../logic/match-rules.js';
import { previewMove } from '../logic/preview.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { whyNotPile, whyNotTap } from '../logic/tap-why.js';
import { TIPS_KEY, markTip } from '../logic/tips.js';
import type { parseTips } from '../logic/tips.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import type { createTheirsDim } from '../player/replay-display.js';
import { S } from '../ui/board.js';
import type { BoardView } from '../ui/board.js';
import { boardPan } from '../ui/stereo.js';
import { anim } from '../ui/effects.js';
import { pulseLandmark } from '../ui/landmarks.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { DrawUi } from './shared.js';

export type BloomPaintHooks = {
  anyNoteCard: number | null;
  readonly asksConfirm: (a: Action) => boolean;
  readonly banner: (text: string, tone?: "you" | "bot" | "big" | "calm") => void;
  blastHoverKey: string | null;
  readonly blitzMatch: boolean;
  readonly blocking: () => boolean;
  bloomPick: number[];
  readonly bloomTuneNow: (player: Player, tiles: number) => number[];
  readonly board: BoardView;
  readonly boardWrapPoint: (key: string | null) => { x: number; y: number; };
  readonly busy: () => boolean;
  cardPinned: boolean;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly drawCombo: () => Combo | null;
  readonly fastForward: () => void;
  readonly focusKey: string | null;
  readonly grewThisTurn: () => null | "sprout" | "fruit";
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  inspectKey: string | null;
  readonly lessonActive: () => Lesson | null;
  /** The tap's redraw, then a clear choice plays (input.ts): one redraw when it plays offline. */
  readonly renderThenAutoPlay: () => void;
  readonly myTurn: () => boolean;
  readonly onlineGateShut: () => boolean;
  readonly pump: () => Promise<void>;
  readonly queue: AnimQueue;
  readonly refreshBoardDrag: () => void;
  readonly rememberRemoved: (steps: readonly Step[], before: State) => void;
  readonly render: () => void;
  readonly renderBoard: (v: View, advice: Advice | null) => void;
  /** A staged game's light and hand move on as each Bloom tile is laid (app/lessons.ts). */
  readonly renderLessonGuide: () => void;
  readonly renderTooltip: (v: View) => void;
  replayBeats: boolean;
  replaying: boolean;
  replaySignHeld: boolean;
  replaySpeed: number;
  readonly revealWaitNotice: () => void;
  readonly session: Session | null;
  readonly settings: Settings;
  shownScores: [number, number];
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly theirsDim: ReturnType<typeof createTheirsDim>;
  tipsSeen: ReturnType<typeof parseTips>;
  readonly updateFuta04MoveActive: () => void;
};

export function mountBloomPaint(app: BloomPaintHooks) {
  const {
    asksConfirm, banner, blocking, bloomTuneNow, board, boardWrapPoint, busy, DRAW0, drawCombo, fastForward,
    grewThisTurn, humanPlay, lessonActive, renderThenAutoPlay, myTurn, onlineGateShut, pump, refreshBoardDrag,
    rememberRemoved, render, renderBoard, renderTooltip, revealWaitNotice, sound, theirsDim,
    renderLessonGuide, updateFuta04MoveActive,
  } = app;

  let drawFrame = 0;

  /** Bloom recipes in the hand that use this card (by suit/rank copy). */
  function bloomKindsForCard(id: number) {
    if (!app.session) return [];
    const card = app.session.view.hand.find((c) => c.id === id);
    if (!card || card.suit === null) return [];
    return moveButtons(app.session.view, app.session.legal, EMPTY_SEL, true).filter(
      (k) =>
        k.kind.startsWith('bloom-') &&
        !k.kind.startsWith('bloom-mega-') &&
        kindCards(k.kind).some((cid) => {
          const other = app.session!.view.hand.find((c) => c.id === cid);
          return !!other && other.suit === card.suit && other.rank === card.rank;
        }),
    );
  }

  /** A card's face (suit and number): copies of the same face are interchangeable in a Bloom. */
  const faceOf = (id: number): string => {
    const c = app.session?.view.hand.find((x) => x.id === id);
    return c ? `${c.suit}:${c.rank}` : '';
  };

  /** The Bloom recipes that hold every one of these cards (by face, so copies are interchangeable). */
  function bloomKindsWith(ids: readonly number[]) {
    if (!app.session) return [];
    const want = ids.map(faceOf);
    return moveButtons(app.session.view, app.session.legal, EMPTY_SEL, true).filter((k) => {
      if (!k.kind.startsWith('bloom-') || k.kind.startsWith('bloom-mega-')) return false;
      const have = kindCards(k.kind).map(faceOf);
      for (const w of want) {
        const at = have.indexOf(w);
        if (at < 0) return false;
        have.splice(at, 1);
      }
      return true;
    });
  }

  /** The card of `kind` with the same face as `id` (the recipe may name another copy of it). */
  function sameFaceIn(kind: string, id: number): number {
    const cards = kindCards(kind);
    return cards.includes(id) ? id : cards.find((c) => faceOf(c) === faceOf(id)) ?? cards[0] ?? id;
  }

  /** The display counts what is left to pick: "PICK 2 MORE", "PICK 1 MORE" (the shortest Bloom). */
  function hintBloomPick() {
    if (!app.bloomPick.length) return;
    const fits = bloomKindsWith(app.bloomPick);
    const shortest = fits.reduce((n, k) => Math.min(n, kindCards(k.kind).length), Infinity);
    const left = Number.isFinite(shortest) ? shortest - app.bloomPick.length : 0;
    if (left > 0) app.smartCockpit?.hint(`PICK ${left} MORE`);
  }

  /** The ghost of the shape being painted right now (null when nothing is painted). */
  function drawGhostNow(c: Combo): DrawGhost | null {
    const v = app.session!.view;
    if (app.draw.desk.phase === 'live') return deskShape(v, c, app.draw.desk, app.draw.reverse);
    return app.draw.shape.length ? paintGhost(v, c, app.draw.shape, app.draw.reverse) : null;
  }

  /** Repaints only the ghost layer and the info card (no full board redraw), once per frame. */
  function paintDraw() {
    updateFuta04MoveActive();
    cancelAnimationFrame(drawFrame);
    drawFrame = requestAnimationFrame(() => {
      try {
        const c = drawCombo();
        if (!c || !app.session) return;
        const g = app.session.presetMove ? null : drawGhostNow(c);
        const shape = app.draw.desk.phase === 'live' ? g?.tiles.map(tile=>tile.key) ?? [] : app.draw.shape;
        const blocked = app.session.presetMove ? [] : [...unavailable(app.session.view, c, shape, app.draw.reverse).keys()];
        board.ghost(g || blocked.length ? {
          tiles: g?.tiles ?? [],
          unsure: g ? rulesFor(app.session.state).unsure(app.session.state, HUMAN, g.tiles.map((t) => t.key)) : [],
          blocked: !!g && !g.action && g.tiles.length === c.n,
          unavailable: blocked,
          cursor: app.focusKey && document.activeElement === $('board') ? app.focusKey : null,
        } : null);
        renderDrawInfo(c, g);
        // Keep next-hex wells in sync with the painted path (ghost layer alone used to lag).
        refreshBoardDrag();
        if (lessonActive()?.script) renderLessonGuide();
      } catch (error) {
        // A preview must never take the page down. Drop the ghost and leave the paint state for the
        // next frame; the commit path has its own calm refusal (see `humanPlay`).
        console.error('paint preview failed', error);
        board.ghost(null);
      }
    });
  }

  /** The info card above the board: the counter, the result chip or why not, in plain words (also read out). */
  function renderDrawInfo(c: Combo, g: DrawGhost | null) {
    const box = $('draw-info');
    const v = app.session!.view;
    let text = '';
    if (app.session!.presetMove) text = '';
    else if (g?.action) {
      const pv = previewMove(v, g.action);
      text = IS_FUTA04
        ? `${c.n}/${c.n}${pv?.warning ? ` · ${pv.warning}` : ''}${app.draw.msg ? ` · ${app.draw.msg}` : ''}`
        : `${c.n}/${c.n} · ${pv?.chip ?? ''}${pv?.warning ? ` · ${pv.warning}` : ''}`;
    } else if (g?.reason) text = app.draw.msg ? `${g.reason} · ${app.draw.msg}` : g.reason;
    else if (app.draw.msg) text = app.draw.msg;
    box.textContent = text;
    box.hidden = !text;
    const n = g?.tiles.length ?? 0;
    $('draw-live').textContent = g?.action ? `${n} of ${c.n} hexes chosen. ${previewMove(v, g.action)?.chip ?? ''}` : n ? `${n} of ${c.n} hexes chosen` : '';
  }

  /** A soft rising tick and a light haptic for each hex added (Sound and Vibration toggles). */
  function drawTick(i: number, key?: string) {
    // the sketch hums the tune this Bloom will play when it lands (logic/sound-play.ts)
    const tiles = drawCombo()?.n ?? i + 1;
    const settings = app.settings;
    // Stereo (ui/stereo.ts): the hex just painted is heard from where it sits on the board.
    if (settings.sound) sound.from(key ? boardPan(board.boardKeys, key) : 0, () => sound.paint(i, bloomTuneNow(HUMAN, tiles)[i]));
    // juice-plus 8: the hex that completes the shape resolves it (juice-plus/paint-resolve.ts)
    const done = juicePlusOn() ? paintResolve(i, tiles, bloomTuneNow(HUMAN, tiles)) : null;
    if (done && settings.sound) sound.paintDone(done.step, PAINT_RESOLVE.delayS, PAINT_RESOLVE.gain);
    vibrate(settings.vibration, done ? PAINT_RESOLVE.buzz : 6);
  }

  function cancelDraw(msg: string | null = null) {
    if (app.draw.suggested) app.session?.preset(null);
    app.draw = { ...DRAW0, reverse: app.draw.reverse, msg };
    board.ghost(null);
    render();
  }

  /** Flips which end of a run gets the lowest number (only shown for runs). */
  function toggleReverse() {
    const c = drawCombo();
    if (!c) return;
    if (app.draw.suggested) app.session!.preset(null);
    app.draw = { ...app.draw, reverse: !app.draw.reverse, suggested: false };
    // keep only the part of the shape that still fits the flipped numbers
    const kept: string[] = [];
    for (const k of app.draw.shape) {
      const next = paintEnter(c, kept, k, app.draw.reverse);
      if (next.length === kept.length) break;
      kept.push(k);
    }
    app.draw = { ...app.draw, shape: kept };
    render();
  }

  /** A finished shape: placed at once, or shown with Confirm (the "Confirm moves" setting). */
  function finishDraw(a: Meld) {
    app.draw = { ...DRAW0, reverse: app.draw.reverse };
    board.ghost(null);
    if (asksConfirm(a)) {
      app.session!.preset(a);
      render();
    } else humanPlay(a);
  }

  /**
   * A tap on a hex while painting (no drag). The first tap on an empty shape also shows the
   * suggested Bloom through that hex (with its result chip and Confirm); tapping on adds hexes
   * one by one (every Bloom can be made by taps alone); a mouse uses the two-click machine.
   */
  function drawTap(c: Combo, key: string, type: string) {
    const v = app.session!.view;
    if (app.draw.desk.phase === 'live' && app.draw.desk.trail?.at(-1) === key) {
      const traced = paintMatch(c,app.draw.desk.trail,app.draw.reverse);
      if (traced) return finishDraw(traced);
    }
    if (IS_FUTA04 && (app.draw.shape.length === 1 || app.draw.desk.phase === 'live')) {
      const start = app.draw.desk.phase === 'live' ? app.draw.desk.start : app.draw.shape[0]!;
      const shortcut = endpointBloom(c, start, key, app.draw.reverse, v);
      if (shortcut) return finishDraw(shortcut);
    }
    if (((type === 'mouse' || type === 'keyboard') && app.draw.shape.length === 0) || app.draw.desk.phase === 'live') {
      const r = deskClick(app.draw.desk, key, v, c, app.draw.reverse);
      if (r.finish) {
        // The desktop shape grows toward the pointer, so hovering rock can still suggest a
        // legal nearby clump. Futa04 finishes only when the chosen hex belongs to that clump.
        if (IS_FUTA04 && !r.finish.hexes.some((h) => coordKey(h) === key)) {
          app.draw = { ...app.draw, desk: deskHover(app.draw.desk, key), msg: 'Choose a glowing hex' };
          board.shake(app.settings.reduceMotion);
          paintDraw();
          return;
        }
        return finishDraw(r.finish);
      }
      // a click on another legal start begins again from there
      if (app.draw.desk.phase === 'live' && r.desk.phase === 'live' && key !== app.draw.desk.start && drawStarts(c, app.draw.reverse).has(key) && !deskShape(v, c, r.desk, app.draw.reverse).action) {
        app.draw = { ...app.draw, desk: { phase: 'live', start: key, hover: key }, shape: [] };
      } else app.draw = { ...app.draw, desk: r.desk, shape: [] };
      if (r.desk.phase === 'live' && app.draw.desk.phase === 'live') { app.draw.mouseLast = app.draw.ptr?.start ?? null; drawTick(0, app.draw.desk.start); }
      paintDraw();
      return;
    }
    if (app.draw.suggested) app.session!.preset(null);
    // Auto-planted natural start: tapping that sole hex must place/continue, not undo.
    if (app.draw.autoStart && app.draw.shape.length === 1 && key === app.draw.shape[0]) {
      paintDraw();
      return;
    }
    const next = paintTap(c, app.draw.shape, key, app.draw.reverse);
    if (next.length > app.draw.shape.length) drawTick(next.length - 1, next.at(-1));
    else if (next.length === app.draw.shape.length && !app.draw.shape.includes(key)) {
      // The shape did not change. Say why (or at least that this hex cannot come next) — a finger
      // that gets no answer reads as "painting is broken", which is exactly what the two-phone
      // playtest reported. Never leave it silent.
      app.draw = { ...app.draw, msg: unavailable(v, c, app.draw.shape, app.draw.reverse).get(key) ?? BLOOM.nextHint };
      board.shake(app.settings.reduceMotion);
    }
    app.draw = {
      ...app.draw,
      shape: next,
      suggested: false,
      autoStart: next.length > 1 ? false : !!app.draw.autoStart,
      msg: next.length !== app.draw.shape.length ? null : app.draw.msg,
    };
    const m = paintMatch(c, next, app.draw.reverse);
    if (m) return finishDraw(m);
    // the one-tap suggestion: a first tap shows the best Bloom through this hex, ready to confirm
    if (!IS_FUTA04 && next.length === 1 && app.draw.shape.length === 1) {
      const s = suggestBloom(v, c.actions, key);
      if (s) {
        app.session!.preset(s);
        app.draw = { ...app.draw, suggested: true };
        render();
        return;
      }
    }
    render();
  }

  /**
   * The hex a FINGER is actually over, read from what is drawn (the cell under the touch), rather
   * than re-derived from the lattice maths. A finger lands on a hex — never in a gap — and on a
   * rotated (seat 1) board the maths can round an edge tap to the neighbour, which silently painted
   * the wrong tile (the dead end the two-phone playtest hit). A mouse keeps the maths, so the
   * desktop paint machine (and its gap tolerance) is untouched.
   */
  const hexUnderFinger = (e: PointerEvent): string | null => {
    if (e.pointerType === 'mouse') return null;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el?.closest?.('.hex-cell');
    const key = cell instanceof HTMLElement ? cell.dataset.key : undefined;
    return key && board.boardKeys.includes(key) ? key : null;
  };

  const drawHandlers = {  down(p: Pt, e: PointerEvent) {
      const c = drawCombo();
      if (!c || !app.session) return;
      if (e.button === 2) return cancelDraw();
      // a second finger (a pinch, a scroll) cancels the painting
      if (app.draw.ptr && app.draw.ptr.id !== e.pointerId) return cancelDraw();
      const keys = new Set(board.boardKeys);
      const key = hexUnderFinger(e) ?? hexAtPoint(p.x, p.y, keys);
      if (!IS_FUTA04 && app.session.presetMove && !app.draw.suggested) {
        // painting again over a waiting preview: the preview goes (and the one-placement shortcut
        // does not bring it straight back while this painting is on)
        app.session.preset(null);
        app.draw = { ...app.draw, redraw: true };
        render();
      }
      app.draw.ptr = { id: e.pointerId, last: p, start: p, moved: false, downKey: key, type: e.pointerType, cur: key, viewport: `${innerWidth}:${innerHeight}` };
      // a hex is added when the finger lifts (a tap) or starts to move (a drag), not on touch
      paintDraw();
    },
    move(p: Pt, e: PointerEvent) {
      const c = drawCombo();
      if (!c) return;
      const keys = new Set(board.boardKeys);
      // after a first click the live shape follows the pointer, button held or not
      if (app.draw.desk.phase === 'live') {
        const crossed = hexesAlong(app.draw.mouseLast ?? p,p,keys);
        app.draw.mouseLast = p;
        const k = crossed.at(-1) ?? hexAtPoint(p.x,p.y,keys);
        if (k && (k !== app.draw.desk.hover || crossed.length > 1)) {
          let desk: Desk = app.draw.desk;
          for (const entered of crossed) desk = deskTrace(c,desk,entered,app.draw.reverse);
          app.draw = { ...app.draw, desk:deskHover(desk,k), msg: IS_FUTA04 ? null : app.draw.msg };
          paintDraw();
        }
        if (app.draw.ptr && Math.hypot(p.x - app.draw.ptr.start.x, p.y - app.draw.ptr.start.y) > S * 0.25) app.draw.ptr.moved = true;
        return;
      }
      if (!app.draw.ptr || e.pointerId !== app.draw.ptr.id) return;
      const ptr = app.draw.ptr;
      // Chromium can synthesize a move in the newly rotated coordinate system
      // before dispatching resize. It must not count as painting backwards.
      if (ptr.viewport !== `${innerWidth}:${innerHeight}`) { app.draw.ptr = null; return; }
      if (!ptr.moved && Math.hypot(p.x - ptr.start.x, p.y - ptr.start.y) > S * 0.25) {
        ptr.moved = true;
        if (IS_FUTA04 && app.session!.presetMove) {
          app.session!.preset(null);
          app.draw = { ...app.draw, redraw: true };
        }
        // a drag begins with the hex it started on (a drag from a suggestion reshapes it)
        if (app.draw.suggested) {
          app.session!.preset(null);
          app.draw = { ...app.draw, suggested: false, shape: ptr.downKey && app.draw.shape[0] === ptr.downKey ? [ptr.downKey] : [] };
        }
        // Legal start under the finger replaces any auto-planted natural start so the drag path
        // is not backtracked when it crosses that planted hex (board touch-drag Bloom commit).
        const next = paintDragBegin(c, app.draw.shape, ptr.downKey, app.draw.reverse);
        if (next.length && next.join('|') !== app.draw.shape.join('|')) drawTick(next.length - 1, next.at(-1));
        app.draw = { ...app.draw, shape: next, msg: null };
      }
      // only hexes the finger moves INTO count (fast swipes are sampled so none is skipped)
      const entered: string[] = [];
      for (const k of hexesAlong(ptr.last, p, keys)) {
        if (k === ptr.cur) continue;
        entered.push(k);
        ptr.cur = k;
      }
      ptr.last = p;
      if (!ptr.moved) return;
      let shape = app.draw.shape;
      let msg = app.draw.msg;
      for (const k of entered) {
        const next = paintEnter(c, shape, k, app.draw.reverse);
        if (next.length > shape.length) {
          drawTick(next.length - 1, next.at(-1));
          msg = null;
          shape = next;
          continue;
        }
        // Moving onto a hex the path cannot simply extend: if it can legally BE the last tile, the
        // tentative end follows the finger instead of needing a drag back first (owner, 2026-10-25).
        // A refused retarget changes nothing, so the shape can never pick up a gap or an illegal end.
        const retargeted = next.length === shape.length && !shape.includes(k) ? paintRetarget(c, shape, k, app.draw.reverse) : null;
        if (retargeted) {
          shape = retargeted;
          msg = null;
          continue;
        }
        if (next.length === shape.length && !shape.includes(k)) msg = unavailable(app.session!.view, c, shape, app.draw.reverse).get(k) ?? msg;
        shape = next;
      }
      app.draw = { ...app.draw, shape, msg };
      paintDraw();
    },
    up(p: Pt, e: PointerEvent, inside: boolean) {
      const c = drawCombo();
      const ptr = app.draw.ptr;
      if (!c || !ptr || ptr.id !== e.pointerId) return;
      app.draw.ptr = null;
      if (ptr.type === 'mouse' && app.draw.desk.phase === 'idle') app.draw.mouseLast = ptr.start;
      if (IS_FUTA04 && !inside) return cancelDraw('Painting cancelled');
      if (!ptr.moved) {
        // A coach/list/sole-placement preview is a complete choice. Selecting one of its
        // ghost hexes places it, while an ordinary first touch keeps choosing the shape.
        const preset = app.session!.presetMove;
        if (IS_FUTA04 && preset?.t === 'Bloom') {
          if (ptr.downKey && preset.hexes.some((h) => coordKey(h) === ptr.downKey)) return finishDraw(preset);
          app.session!.preset(null);
          app.draw = { ...app.draw, redraw: true };
        }
        if (ptr.downKey) drawTap(c, ptr.downKey, ptr.type);
        return;
      }
      // lifting the finger outside the board: nothing is placed
      if (!inside) return cancelDraw('Painting cancelled');
      // a live two-click shape dragged and released: it finishes where it was released
      if (app.draw.desk.phase === 'live') {
        const at = hexAtPoint(p.x, p.y, new Set(board.boardKeys));
        // A release in a gap must not substitute the last legal hovered destination.
        if (IS_FUTA04 && !at) return cancelDraw('Painting cancelled');
        const k = at ?? app.draw.desk.hover;
        return drawTap(c, k, ptr.type);
      }
      const g = drawGhostNow(c);
      if (g?.action) return finishDraw(g.action);
      // released early: the partial shape stays (with Clear); a full shape that can't go shakes
      if (app.draw.shape.length === c.n) {
        board.shake(app.settings.reduceMotion);
        if (app.settings.sound) sound.illegal();
        vibrate(app.settings.vibration, 12);
        app.draw = { ...app.draw, msg: paintProblem(app.session!.view, c, app.draw.shape, app.draw.reverse) };
      }
      render();
    },
    cancel() {
      if (app.draw.ptr || app.draw.shape.length || app.draw.desk.phase === 'live') cancelDraw();
    },
  };

  /** After the one Grow, a tap above the cockpit (board) skips optional Bloom → Throw. */
  function trySkipBloomToThrow(): boolean {
    if (!IS_FUTA04 || !app.session || !myTurn() || busy()) return false;
    if (app.session.view.phase !== 'ACT' || !grewThisTurn()) return false;
    if (app.draw.shape.length || app.draw.ptr || app.session.sel.kind?.startsWith('bloom-')) return false;
    if (!app.session.legal.some(a => a.t === 'Bloom' || a.t === 'MegaBomb')) return false;
    const end = app.session.legal.find(a => a.t === 'EndAct');
    if (!end) return false;
    // `auto`: this EndAct is the app's own jump to Throw, not a move the player made, so it must not
    // become an undo stop of its own (see Session.play).
    humanPlay(end, { auto: true });
    return true;
  }

  /** Bloom paint: empty / off-shape tap steps back one hex; past the first fully unpicks. */
  function bloomStepBack(): boolean {
    if (!IS_FUTA04 || !app.session || !drawCombo()) return false;
    if (app.draw.shape.length > 0) {
      const next = app.draw.shape.slice(0, -1);
      if (!next.length) {
        cancelDraw();
        app.session.cancel();
        render();
        return true;
      }
      app.draw = { ...app.draw, shape: next, msg: null };
      paintDraw();
      render();
      return true;
    }
    if (app.session.sel.card !== null || app.session.sel.kind !== null) {
      app.session.cancel();
      render();
      return true;
    }
    return false;
  }

  /** How long the same reason stays quiet, so hammering a stone never turns into a chant. */
  const WHY_QUIET_MS = 4500;
  let whyEl: HTMLElement | null = null;
  let whyReason = '';
  let whyAt = 0;
  let whyTimer = 0;

  /**
   * Says, at the tapped hex and for a moment, why nothing happened. One line at a time, never over the
   * hand or the cockpit, never blocking the next tap, and a plain fade with Reduce motion.
   */
  function sayWhy(key: string, reason: string) {
    if (!IS_FUTA04 || document.hidden || !app.session) return;
    const p = boardWrapPoint(key);
    sayWhyAtPoint(p.x, p.y, reason, $('board-wrap'));
  }

  /**
   * The same answer, placed anywhere (a card in the hand sits outside the board's box, so its plate is
   * fixed to the viewport). Shared by the hex and the card paths so the wording and the quiet period
   * are one rule.
   */
  function sayWhyAtPoint(x: number, y: number, reason: string, host: HTMLElement | null) {
    if (!IS_FUTA04 || document.hidden || !app.session) return;
    // A lesson answers its own taps (glass or LED).
    if (lessonActive()) return;
    // No text on the map: the answer goes to the LED, the spot gets only a small ring.
    if (app.smartCockpit) {
      const now = performance.now();
      const again = whyReason === reason && now - whyAt < WHY_QUIET_MS;
      const r = (host ?? $('board-wrap')).getBoundingClientRect();
      const px = host && host.id !== 'board-wrap' ? x : r.left + x;
      const py = host && host.id !== 'board-wrap' ? y : r.top + y;
      if (!app.settings.reduceMotion) {
        const ring = document.createElement('div');
        ring.className = 'lesson-tap-ring';
        ring.setAttribute('aria-hidden', 'true');
        ring.style.left = `${px}px`;
        ring.style.top = `${py}px`;
        document.body.append(ring);
        window.setTimeout(() => ring.remove(), 650);
      }
      // Every tap gets its ring; the words come once, so hammering a stone never turns into a chant.
      if (again) return;
      whyAt = now;
      whyReason = reason;
      app.smartCockpit.event({ message: reason.toUpperCase(), priority: 40, duration: 1700 });
      return;
    }
    const now = performance.now();
    if (whyReason === reason && now - whyAt < WHY_QUIET_MS) return;
    whyAt = now;
    whyReason = reason;
    whyEl?.remove();
    const el = document.createElement('div');
    el.className = host && host.id !== 'board-wrap' ? 'tap-why fixed' : 'tap-why';
    el.dataset.reason = reason;
    // A spoken status, not decoration: a player using a screen reader gets the same answer.
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.textContent = reason;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    if (!(app.settings.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches)) el.classList.add('rise');
    // NOT #captions: the product cockpit hides the board's caption layer by design, so the answer
    // lives on the board itself, where the finger landed.
    (host ?? $('board-wrap')).append(el);
    // Never off the edge or under the header: the plate is centred, then pulled in.
    const half = el.offsetWidth / 2;
    const lift = el.offsetHeight * 1.4;
    const box = (host ?? $('board-wrap')).getBoundingClientRect();
    const minX = (host?.id === 'board-wrap' ? 0 : box.left) + half + 6;
    const maxX = (host?.id === 'board-wrap' ? box.width : box.right) - half - 6;
    el.style.left = `${Math.min(Math.max(x, minX), maxX)}px`;
    el.style.top = `${Math.max(y, lift + 8)}px`;
    whyEl = el;
    clearTimeout(whyTimer);
    whyTimer = window.setTimeout(() => {
      el.remove();
      if (whyEl === el) whyEl = null;
    }, 1700);
  }

  /** The piles answer a wrong tap too: grow first, throw a card, pick a card. */
  function sayWhyPile(pile: 'deck' | 'discard') {
    if (!app.session || !myTurn()) return;
    const why = whyNotPile(app.session.view, app.session.legal, app.session.sel, pile);
    const r = $(pile).getBoundingClientRect();
    if (why) sayWhyAtPoint(r.left + r.width / 2, r.top + r.height / 2, why, document.body);
  }

  /** A card dropped where it cannot go: the same answer a tap with that card gives. */
  function sayWhyDrop(card: number, key: string) {
    const why = app.session ? whyNotTap(app.session.view, app.session.legal.filter((a) => 'card' in a && a.card === card), { ...EMPTY_SEL, card }, key) : null;
    if (why) sayWhy(key, why);
  }

  function onHexTap(key: string) {
    sound.unlock();
    if (!app.session) return;
    // Mid-reveal a tap must not skip the enemy's turn: the board is still changing under it.
    if (onlineGateShut()) return revealWaitNotice();
    if (blocking()) fastForward();
    // Bloom undo / unpick on a hex that is not continuing the paint (still allow the
    // first→last endpoint shortcut used by Futa04 Bloom).
    if (IS_FUTA04 && myTurn() && app.session.view.phase === 'ACT' && (app.session.sel.kind?.startsWith('bloom-') || app.draw.shape.length)) {
      const combo = drawCombo();
      const onShape = app.draw.shape.includes(key);
      const nextOk = combo ? drawNext(combo, app.draw.shape, app.draw.reverse).has(key) : false;
      const startOk = combo && !app.draw.shape.length ? drawStarts(combo, app.draw.reverse).has(key) : false;
      const endOk = combo && app.draw.shape.length === 1
        ? bloomEndpoints(combo, app.draw.shape[0]!, app.draw.reverse).has(key)
        : false;
      if (!onShape && !nextOk && !startOk && !endOk) {
        if (bloomStepBack()) return;
      }
    }
    // A LIT TILE ALWAYS PLAYS (2026-12-22). One card of a possible Bloom is lifted, the board lights where
    // it can grow and shows its number there, and the tap on such a tile only marked it: the lift was still
    // waiting for the Bloom's other cards. The tile is the clear answer, so the card is played there; a
    // second card, or the same card again, still goes on as before (input.ts, BLOOM BY HAND).
    const lifted = app.bloomPick.length === 1 ? app.bloomPick[0]! : null;
    if (IS_FUTA04 && lifted !== null && myTurn() && app.session.view.phase === 'ACT' && app.session.sel.card === null && app.session.sel.kind === null
        && app.session.legal.some((a) => a.t === 'Sprout' && a.card === lifted && coordKey(a.coord) === key)) {
      app.bloomPick = [];
      app.session.tapCard(lifted);
    }
    // A tap that can do nothing says why, at the hex. It never blocks the tap: the same tap still
    // unpicks, inspects or boinks exactly as before.
    const why = app.session ? whyNotTap(app.session.view, app.session.legal, app.session.sel, key) : null;
    if (why) sayWhy(key, why);
    const idleGrowSpot = IS_FUTA04 && myTurn() && app.session.view.phase === 'ACT' &&
      app.session.sel.card === null && app.session.sel.kind === null && !app.session.view.board[key] &&
      app.session.legal.some(a => a.t === 'Sprout' && coordKey(a.coord) === key);
    if (IS_FUTA04 && (!myTurn() ||
        (app.session.view.phase !== 'ACT' && app.session.view.phase !== 'ROT_PICK') ||
        (app.session.view.phase === 'ACT' && ((!idleGrowSpot && app.session.sel.card === null && app.session.sel.kind === null) ||
          hexTapIntent(app.session.view, app.session.legal, app.session.sel, key) === 'tilecard')))) {
      if (trySkipBloomToThrow()) return;
      boinkTile(key);
      return;
    }
    reactHome(key);
    if (!myTurn() || (app.session.view.phase !== 'ACT' && app.session.view.phase !== 'ROT_PICK')) {
      pinCard(app.inspectKey === key && app.cardPinned ? null : key);
      return;
    }
    sound.from(boardPan(board.boardKeys, key), () => sound.hexSelect());
    // An opponent tile the picked card cannot take (or any opponent tile with nothing picked)
    // opens its tile card, which offers "Use Fruit card". The picked card stays picked.
    if (app.session.view.phase === 'ACT' && hexTapIntent(app.session.view, app.session.legal, app.session.sel, key) === 'tilecard') {
      pinCard(app.inspectKey === key && app.cardPinned ? null : key);
      return;
    }
    app.cardPinned = false;
    // Tapping the previewed hex again plays the move (same as Confirm).
    if (app.session.sel.hex === key && app.session.pending && (!IS_FUTA04 || (app.session.pending.t !== 'Bloom' && app.session.pending.t !== 'Sprout'))) return humanPlay(app.session.pending);
    app.session.tapHex(key);
    app.inspectKey = app.session.pending ? null : key;
    renderThenAutoPlay();
  }

  function onInspect(key: string | null) {
    if (IS_FUTA04) {
      if (!app.session?.sel.kind?.startsWith('bloom-mega-') || busy()) return;
      if (app.blastHoverKey !== key) { app.blastHoverKey = key; renderBoard(app.session.view,null); }
      return;
    }
    // hovering never moves a pinned tile card
    if (app.cardPinned) return;
    app.inspectKey = key;
    if (app.session) renderTooltip(app.session.view);
  }

  /** Futa04 idle touch response. Never select a tile or change the session. */
  function boinkTile(key: string) {
    if (!app.session?.view.board[key]) return;
    sound.from(boardPan(board.boardKeys, key), () => sound.hexSelect());
    if (document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tile = app.session.view.board[key]?.root
      ? board.homeEls.find(home=>home.dataset.key === key) : board.tile(key);
    if (!tile) return;
    for (const animation of tile.getAnimations()) if (animation.id === 'futa04-boink') animation.cancel();
    tile.classList.add('futa04-boink');
    const animation = anim(tile, [
      { scale:'1', rotate:'0deg' },
      { scale:'.97', rotate:'-1.2deg', offset:.25 },
      { scale:'1.025', rotate:'.8deg', offset:.6 },
      { scale:'1', rotate:'0deg' },
    ], { duration:240, easing:'ease-out', fill:'none' });
    if (!animation) { tile.classList.remove('futa04-boink'); return; }
    animation.id = 'futa04-boink';
    const clear = () => { if (!tile.getAnimations().some(a=>a.id === 'futa04-boink' && a.playState !== 'finished' && a.playState !== 'idle')) tile.classList.remove('futa04-boink'); };
    void animation.finished.then(clear,clear);
  }

  /** Step 4: tapping a home: the tree's heartbeat and rustle, or the volcano's thump and rumble. */
  function reactHome(key: string) {
    const p = board.homeEls.findIndex((g) => g.dataset.key === key);
    if (p < 0 || board.homeEls[p]!.classList.contains('strangled')) return;
    if (!app.settings.reduceMotion) pulseLandmark(board.homeEls[p]!, 'tapped');
    // a home tapped: the hex pick (it was `rustle`, which is the opponent's draw since the sound rework)
    if (p === HUMAN) sound.from(boardPan(board.boardKeys, key), () => sound.hexSelect());
    else sound.from(boardPan(board.boardKeys, key), () => sound.rumble());
  }

  /** Opens (and keeps open) the tile card for `key`, or closes it (null). Long-press does the same. */
  function pinCard(key: string | null) {
    if (IS_FUTA04) { if (key) boinkTile(key); return; }
    app.inspectKey = key;
    app.cardPinned = key !== null;
    render();
  }

  /** "Use Fruit card" in the tile card: the Fruit card and this target are picked (Confirm per "Confirm moves"). */
  function useFruitOn(key: string) {
    if (!app.session) return;
    const offer = fruitOffer(app.session.view, app.session.legal, key);
    if (!offer) return;
    sound.cardSelect();
    app.session.cancel();
    pickFruit(offer.action.card);
    app.session.tapHex(key);
    app.inspectKey = null;
    app.cardPinned = false;
    renderThenAutoPlay();
  }

  /** Picks a card in the hand; a Fruit card's first pick shows the "any strength" note once. */
  function pickFruit(id: number) {
    if (!app.session) return;
    app.session.tapCard(id);
    if (app.session.sel.card === id && app.session.view.hand.find((c) => c.id === id)?.suit === null && !app.tipsSeen.fruitAny) {
      app.anyNoteCard = id;
      app.tipsSeen = markTip(app.tipsSeen, 'fruitAny');
      store.set(TIPS_KEY, JSON.stringify(app.tipsSeen));
    }
  }

  function replayBotTurn() {
    if (!app.session || busy()) return;
    const turn = app.session.lastTurnOf(BOT);
    if (!turn.length) return;
    app.session.cancel();
    app.replaying = true;
    app.replaySpeed = REPLAY_SPEED;
    // In-game replay: a readable beat between the enemy's actions.
    app.replayBeats = true;
    sound.reset(); // the same steps pick the same variations as the first time
    app.queue.reset(turn[0]!.before.board);
    const v0 = viewFor(turn[0]!.before, HUMAN);
    app.shownScores = [v0.score, v0.opponentScore];
    for (const p of turn) {
      rememberRemoved(p.steps, p.before);
      app.queue.push(p.steps.filter((s) => s.k !== 'end' && s.k !== 'turn' && !(s.k === 'draw' && s.player === HUMAN)));
    }
    const v = app.session.view;
    app.queue.push([{ k: 'sync', board: app.session.state.board, scores: [v.score, v.opponentScore] }]);
    // It is a REPLAY, and it is the OPPONENT'S: the product's own display (the LED sign) says so
    // for the whole turn and its glass dims, the same way an online reveal marks "not ours".
    // `banner()` is deliberately a no-op on the product channels, so relying on it alone left this
    // replay with no on-screen label at all. Legacy channels keep the banner they always had.
    if (IS_FUTA04) {
      theirsDim.begin();
      if (app.smartCockpit) {
        // `immediate`: the board starts moving on this frame, so the sign must not wait out the
        // display's dwell behind the step cue already on the glass. MEASURED by removing this flag:
        // the word then appeared 856 ms into the replay (moving) / 806 ms (Reduce motion), during
        // which the sign still read "0:1" while the board was already moving. With it: 15 ms / 14 ms.
        app.smartCockpit.led('REPLAY', { immediate: true });
        app.replaySignHeld = true;
      }
    } else {
      banner(`Replay: ${OPP.Label} turn`, 'bot');
    }
    render();
    void pump();
  }

  /**
   * The same replay, ONLINE: the opponent's last turn rebuilt from the match's public history.
   *
   * It goes through the SAME machinery as offline (`queue.reset(startBoard)` → its steps → a closing
   * sync onto the live board), so the pace, the beats, Reduce motion / Speed off, Skip and the
   * product's own REPLAY sign all behave identically. The steps are only ever produced by
   * `OnlineSession.opponentTurnReplay`, which refuses unless the reconstruction was proved against
   * the live board — so a wrong position can never be shown and the board always ends where the duel
   * really is. Nothing here touches the clock, the server, the catch-up gates or the action log.
   */
  function replayOnlineOpponentTurn() {
    if (!app.session || busy()) return;
    const os = getOnlineSession();
    const turn = os?.opponentTurnReplay;
    if (!turn) return;
    // The live position, read BEFORE anything is queued: this is where the replay must end.
    const liveBoard = app.session.state.board;
    const v = app.session.view;
    const liveScores: [number, number] = [v.score, v.opponentScore];
    app.session.cancel();
    app.replaying = true;
    app.replaySpeed = REPLAY_SPEED;
    app.replayBeats = true;
    sound.reset(); // the same steps pick the same variations as the first time
    app.queue.reset(turn.startBoard);
    app.shownScores = [turn.scores[0], turn.scores[1]];
    app.queue.push(turn.steps.filter((s) => s.k !== 'end' && s.k !== 'turn'));
    // The closing sync: whatever the steps did, the board lands on the TRUE current position.
    app.queue.push([{ k: 'sync', board: liveBoard, scores: liveScores }]);
    if (IS_FUTA04) {
      theirsDim.begin();
      if (app.smartCockpit) {
        app.smartCockpit.led('REPLAY', { immediate: true });
        app.replaySignHeld = true;
      }
    } else {
      banner(`Replay: ${OPP.Label} turn`, 'bot');
    }
    render();
    void pump();
  }

  /** One entry point for the one control: online it is a rebuild, offline it is the kept turns. */
  function replayLastTurn() {
    if (app.blitzMatch) return; // Blitz has no Replay (owner, 2026-11-06)
    if (isOnlineDuel()) replayOnlineOpponentTurn();
    else replayBotTurn();
  }

  return {
    onHexTap, onInspect, pinCard, paintDraw, drawHandlers, cancelDraw, toggleReverse, bloomKindsWith,
    sayWhyAtPoint, sayWhyPile, sayWhyDrop, bloomKindsForCard, hintBloomPick, sameFaceIn, pickFruit, useFruitOn, bloomStepBack,
    drawTap, replayLastTurn, trySkipBloomToThrow,
  };
}
