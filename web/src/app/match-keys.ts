// The match's own keys and gestures: the drag layer on top of the taps, the tool keys (skip, replay
// the last turn, undo), the finish card's keys (rematch/next level, board, menu, RESULT, replay, the
// biggest cut, share), the coach's keys, the sound and vibration tests, the Settings switches and
// sliders, and the keyboard (arrows over the board, Enter, Esc, 1-9). Moved out of main.ts unchanged
// and mounted where it used to run, so every listener is added in the same order. `app` carries
// main.ts's functions and getters (setters where a key writes) for its live state; nothing here
// keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import { nextCampaignLevel } from '../../../src/campaign/index.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { coordKey, parseKey, viewFor } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { GAME_TITLE, ONLINE, OPP, SETTINGS } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { CUT_REPLAY_SPEED } from '../logic/cut.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { PILE_GRAB_PX } from '../logic/drag.js';
import { DESK_IDLE, comboFor, deskHover, drawStarts, keyStep, paintEnter } from '../logic/draw.js';
import type { Combo } from '../logic/draw.js';
import { hapticFor } from '../logic/feedback.js';
import { gameHighlights } from '../logic/highlights.js';
import { EMPTY_SEL } from '../logic/interaction.js';
import type { Sel } from '../logic/interaction.js';
import type { Session } from '../logic/session.js';
import { chooseSoundLevel, soundLevel } from '../logic/settings.js';
import type { Settings } from '../logic/settings.js';
import { undoIntent } from '../logic/undo.js';
import { escapeOpensMenu, labelPlayKeys, playKeyAction, pressPlayKey } from './play-keys.js';
import { hexName } from '../names.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { runRematch } from '../online/rematch.js';
import type { mountMenuSoundKey } from '../player/menu-sound-key.js';
import type { BoardView } from '../ui/board.js';
import { mountDragLayer } from '../ui/drag-layer.js';
import { mountFader } from '../ui/fader.js';
import { shareCard } from '../ui/sharecard.js';
import { vibrate } from '../ui/sound.js';
import { canBuzz } from '../juice-plus/native-haptics.js';
import { DROP_LAND, flyLanding } from '../juice-plus/drop-landing.js';
import { REFUSED, flyRefused } from '../juice-plus/refused-drop.js';
import { MOTION } from '../logic/motion.js';
import { juicePlusOn } from '../switches.js';
import type { Sound } from '../ui/sound.js';
import type { TurnPill } from '../ui/turnpill.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { FaceDown } from '../face-down/index.js';
import { spokenTile } from '../face-down/words.js';
import { kindUnder } from '../../../src/facedown/index.js';
import type { CoachProgress, DrawUi, OnlineLobbyCtl } from './shared.js';

export type MatchKeysHooks = {
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  readonly applyTheme: () => void;
  readonly asksConfirm: (a: Action) => boolean;
  readonly beginBloomKind: (kind: string, cardId?: number | null) => boolean;
  readonly bind: (id: string, fn: () => void) => void;
  readonly blitz: BlitzPractice | null;
  readonly blitzMatch: boolean;
  readonly bloomKindsForCard: (id: number) => { kinds: string[]; kind: string; label: string; count: number; }[];
  bloomMenu: boolean;
  readonly bloomPick: readonly number[];
  readonly bloomStepBack: () => boolean;
  readonly board: BoardView;
  readonly busy: () => boolean;
  readonly campaignLevel: CampaignLevel | null;
  readonly campaignReplay: boolean;
  readonly cancelDraw: (msg?: string | null) => void;
  readonly cancelSel: () => void;
  readonly canReplayLastTurn: () => boolean;
  readonly cardPinned: boolean;
  readonly closeFinishResult: (instant?: boolean) => void;
  readonly coach: CoachProgress;
  coachWhyOpen: boolean;
  readonly currentAdvice: () => Advice | null;
  dragHoverKey: string | null;
  dragSel: Sel | null;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly drawCombo: () => Combo | null;
  readonly drawTap: (c: Combo, key: string, type: string) => void;
  readonly fastForward: () => void;
  readonly finishResultOpen: boolean;
  firstToolTips: () => void;
  readonly flyBack: (from: HTMLElement, to: HTMLElement, f: number, home?: boolean) => void;
  focusKey: string | null;
  readonly gameLevel: BotLevel;
  gameOverDismissed: boolean;
  readonly goExtrasOpen: boolean;
  guideGoal: Action | null;
  readonly hideGameOver: () => void;
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  inspectKey: string | null;
  readonly lessonRepeatOpen: boolean;
  readonly menuSoundKey: ReturnType<typeof mountMenuSoundKey>;
  readonly music: { withSound: () => void } | null;
  readonly motion: () => number;
  readonly myTurn: () => boolean;
  readonly onCardTap: (id: number) => void;
  readonly onHexTap: (key: string) => void;
  readonly onlineLobbyCtl: OnlineLobbyCtl | null;
  readonly onlineReveal: () => boolean;
  readonly openFinishResult: () => void;
  readonly openReplayForFinish: () => Promise<void>;
  readonly openSheet: HTMLElement | null;
  readonly paintDraw: () => void;
  readonly pill: TurnPill;
  readonly pump: () => Promise<void>;
  readonly queue: AnimQueue;
  readonly randomSeed: () => number;
  readonly refreshBoardDrag: () => void;
  readonly rememberRemoved: (steps: readonly Step[], before: State) => void;
  readonly render: () => void;
  reopenGameOver: boolean;
  replaying: boolean;
  readonly replayLastTurn: () => void;
  replaySpeed: number;
  resultAdvance: boolean;
  readonly revealWaitNotice: () => void;
  /** Keep a D/T press on a shut pile while the opponent's turn is on screen (app/held-tap.ts). */
  readonly holdTap: (pile: 'deck' | 'discard') => boolean;
  readonly save: () => boolean | undefined;
  readonly saveSettings: () => boolean;
  readonly sayWhyDrop: (card: number, key: string) => void;
  readonly session: Session | null;
  readonly setGoExtrasOpen: (open: boolean) => void;
  settings: Settings;
  readonly sheet: (id: string | null) => void;
  shownScores: [number, number];
  showOpps: boolean;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly startBlitzMatch: (map: CampaignLevel) => Promise<void>;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly tearDownOnlineDuel: () => void;
  readonly timeScale: () => number;
  readonly toggleLessonRepeat: () => void;
  readonly trySkipBloomToThrow: () => boolean;
  readonly tutorialReplay: boolean;
  readonly undoMove: () => void;
};

export function mountMatchKeys(app: MatchKeysHooks) {
  const {
    applyTheme, asksConfirm, beginBloomKind, bind, bloomKindsForCard, bloomStepBack, board, busy,
    cancelDraw, cancelSel, canReplayLastTurn, closeFinishResult, currentAdvice, DRAW0, drawCombo, drawTap,
    fastForward, flyBack, hideGameOver, humanPlay, motion, myTurn, onCardTap, onHexTap, onlineReveal,
    openFinishResult, openReplayForFinish, paintDraw, pill, pump, randomSeed, refreshBoardDrag,
    rememberRemoved, render, replayLastTurn, revealWaitNotice, save, saveSettings, sayWhyDrop, setGoExtrasOpen, sheet,
    showScreen, sound, startBlitzMatch, startCampaignLevel, startGame, tearDownOnlineDuel, timeScale,
    toggleLessonRepeat, trySkipBloomToThrow, undoMove,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  let dragInv: DOMMatrix | null = null;

  // ---------- drag layer (an extra path on top of the taps) ----------
  // A drag only ever plays an action the engine already lists as legal, so it can never fire
  // something a tap could not in the same state. A move under 10px stays a tap: this layer
  // only steps in past the threshold, and it suppresses the click that would otherwise
  // double-fire a committed drag. Taps, buttons, the Confirm setting and board painting are
  // untouched.
  const dragLayer = mountDragLayer({
    canDrag: () => !!app.session && myTurn() && !busy() && app.session.state.phase !== 'GAME_OVER',
    view: () => app.session?.view ?? null,
    legal: () => (app.session && myTurn() && !busy() ? app.session.legal : []),
    sel: () => app.session?.sel ?? EMPTY_SEL,
    keyAt: (x, y) => board.keyAtClient(x, y, dragInv),
    pointOf: (key) => {
      const p = board.screenPoint(key);
      return { x: p.x, y: p.y };
    },
    overDiscardPile: (x, y) => {
      // Throw drop: discard pile (+ grab radius / band above it) and cockpit chrome, but not
      // the action buttons / bloom menu / context controls, and not the hand.
      const discard = $('discard');
      const r = discard.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      if (Math.hypot(dx, dy) <= PILE_GRAB_PX) return true;
      // Common aim: drag up into the column above the pile.
      if (x >= r.left - PILE_GRAB_PX && x <= r.right + PILE_GRAB_PX && y < r.top && y >= r.top - 140) return true;
      if (!IS_FUTA04 || !app.session || app.session.view.phase !== 'DISCARD') return false;
      const box = document.getElementById('futa04-box');
      if (!box) return false;
      const br = box.getBoundingClientRect();
      if (x < br.left || x > br.right || y < br.top || y > br.bottom) return false;
      const stack = typeof document.elementsFromPoint === 'function'
        ? document.elementsFromPoint(x, y)
        : [document.elementFromPoint(x, y)].filter((el): el is Element => !!el);
      for (const el of stack) {
        if (el.closest?.('.drag-ghost, #smart-led-window, #smart-led-bloom, #smart-spill')) continue;
        if (el.closest?.('#hand, #futa04-actions, #smart-context, #smart-bloom, #moves, button, .bloom-options, .bloom-toggle')) return false;
        if (el.closest?.('#discard, #futa04-box')) return true;
      }
      return false;
    },
    bloomReverse: () => app.draw.reverse,
    setThrowZone: (on) => {
      document.getElementById('futa04-box')?.classList.toggle('drag-throw-zone', on);
    },
    commit: (a, _mode, from) => {
      // A pile tap / drag draws at once. Drag/flick throw commits on release (the gesture is
      // the confirmation); card taps still select / deselect.
      if (a.t === 'Draw') {
        vibrate(app.settings.vibration, 12);
        return humanPlay(a);
      }
      if (IS_FUTA04 && a.t === 'Discard') {
        vibrate(app.settings.vibration, 12);
        // Every throw gesture gets the boomerang now (owner, 2026-10-25): the swipe, and the drop on
        // the pile. `from` is the released ghost's box, so the flight continues where the card was.
        return humanPlay(a, from ? { flightFrom: from } : {});
      }
      if (asksConfirm(a)) {
        app.session?.preset(a);
        render();
        return;
      }
      humanPlay(a);
    },
    // A started move shorter than SWIPE_TAP_PX is still a tap: it selects, or deselects the card
    // the player already picked (never throws — that is what confused testers).
    tap: (cardId) => onCardTap(cardId),
    openBloom: (cardId, key) => {
      if (!app.session) return;
      app.session.cancel();
      const groups = bloomKindsForCard(cardId);
      if (groups.length === 1) {
        beginBloomKind(groups[0]!.kind, cardId);
        // Drag-drop onto a legal start is the player's first tile (not an auto-plant).
        const combo = comboFor(app.session.view, app.session.legal, app.session.sel);
        const reverse = app.draw.reverse;
        if (combo && key && drawStarts(combo, reverse).has(key)) {
          app.draw = { ...DRAW0, reverse, shape: paintEnter(combo, [], key, reverse) };
        }
      } else {
        app.session.sel = { card: cardId, hex: null, kind: null, option: 0 };
        app.bloomMenu = groups.length > 1;
      }
      render();
      if (app.draw.shape.length) paintDraw();
    },
    led: (word) => app.smartCockpit?.led(word === 'MEGA' ? 'BLAST' : word),
    onShape: (shape) => {
      // Mirror a Bloom drag into the board's existing paint ghost, only when the board is not
      // itself being painted (one gesture at a time). Empty clears it.
      if (!app.session || app.draw.ptr) return;
      if (!shape.length) {
        app.draw = { ...app.draw, shape: [] };
        board.ghost(null);
        return;
      }
      app.draw = { ...app.draw, shape: [...shape], msg: null };
      paintDraw();
    },
    onCardFocus: (cardId) => {
      if (!app.session) {
        app.dragSel = null;
        return;
      }
      if (cardId === null) {
        app.dragSel = null;
        refreshBoardDrag();
        return;
      }
      const kind = app.session.sel.kind?.startsWith('bloom-') ? app.session.sel.kind : null;
      app.dragSel = { card: cardId, hex: null, kind, option: 0 };
      refreshBoardDrag();
    },
    onRecipeFocus: (kind) => {
      app.dragSel = kind ? { card: null, hex: null, kind, option: 0 } : null;
      refreshBoardDrag();
    },
    onHoverKey: (key) => {
      if (app.dragHoverKey === key) return;
      app.dragHoverKey = key;
      refreshBoardDrag();
    },
    onDragBegin: () => {
      // Measure the screen-to-board matrix once per drag, not once per pointer move.
      dragInv = board.screenCTMInverse();
    },
    onDragEnd: () => {
      dragInv = null;
      app.dragHoverKey = null;
    },
    onEnterTarget: () => {
      const hp = hapticFor('press', app.settings);
      if (hp) vibrate(true, hp as number | number[]);
    },
    reducedMotion: () => app.settings.reduceMotion || motion() === 0,
    flyBack: (from, to) => flyBack(from, to, timeScale(), true),
    land: (a, from) => {
      // Juice pass 6: a single-card Grow that plays now lands from the finger (juice-plus/drop-landing.ts).
      if (!juicePlusOn() || a.t !== 'Sprout' || asksConfirm(a) || motion() === 0 || app.settings.reduceMotion) return;
      const hex = document.querySelector(`#board .hex-cell[data-key="${coordKey(a.coord)}"] > path.hex`);
      if (hex) flyLanding(from, hex, DROP_LAND.ms * timeScale());
    },
    refused: (from, to, card, key) => {
      if (card !== null) sayWhyDrop(card, key);
      if (!juicePlusOn()) return false;
      // Juice pass 4: the same "no" a refused move gives (app/play.ts), plus the card's head-shake.
      if (app.settings.sound) sound.illegal();
      vibrate(app.settings.vibration, REFUSED.buzzMs);
      if (motion() !== 0 && !app.settings.reduceMotion) flyRefused(from, to, MOTION.move * timeScale());
      return true;
    },
  });
  dragLayer.attachHand($('hand'));
  dragLayer.attachDeck($('deck'));
  dragLayer.attachDiscard($('discard'));
  dragLayer.attachCombinations($('game'));
  // Tap empty board chrome (gaps — not hexes/targets/ghosts) after Grow → skip Bloom to Throw,
  // or step back one Bloom paint hex. Capture is off so draw/paint handlers win on real hexes.
  $('board-wrap').addEventListener('pointerup', (event) => {
    if (!IS_FUTA04 || event.button === 2) return;
    const t = event.target as Element | null;
    if (!t) return;
    if (t.closest('.hex-cell, .target, .ghost, .ghost-tile, .receptive-well, .selected, button, a, .card, #hand, #moves, #futa04-actions')) return;
    // A hit on the SVG grid that resolves to a hex is painting / placing — leave it alone.
    if (t.closest('#board') && board.keyAtClient(event.clientX, event.clientY)) return;
    if (trySkipBloomToThrow()) return;
    if (bloomStepBack()) return;
  });
  if (FEATURES.weakTools) bind('tool-weak', () => {
    app.settings = { ...app.settings, weakSpots: !app.settings.weakSpots };
    saveSettings();
    render();
  });
  if (FEATURES.weakTools) bind('tool-targets', () => {
    app.showOpps = !app.showOpps;
    render();
  });
  bind('tool-skip', () => {
    pill.skip();
    fastForward();
  });
  bind('tool-replay', () => {
    if ($('tool-replay').hasAttribute('data-lesson-repeat')) toggleLessonRepeat();
    else replayLastTurn();
  });
  // Step 3 item 7: the corner tools' tooltips: hover (mouse), long-press (touch), and once
  // automatically the first time they appear (one at a time, a few seconds each)
  {
    const tip = $('ctool-tip');
    let timer = 0;
    const show = (b: HTMLElement, ms = 0) => {
      const wrap = $('board-wrap').getBoundingClientRect();
      const r = b.getBoundingClientRect();
      tip.textContent = b.dataset.tip ?? '';
      tip.hidden = false;
      const right = r.left - wrap.left > wrap.width / 2;
      const below = r.top - wrap.top < wrap.height / 2;
      tip.style.left = right ? '' : `${r.left - wrap.left}px`;
      tip.style.right = right ? `${wrap.right - r.right}px` : '';
      tip.style.top = below ? `${r.bottom - wrap.top + 6}px` : '';
      tip.style.bottom = below ? '' : `${wrap.bottom - r.top + 6}px`;
      clearTimeout(timer);
      if (ms) timer = window.setTimeout(() => (tip.hidden = true), ms);
    };
    const hide = () => {
      clearTimeout(timer);
      tip.hidden = true;
    };
    for (const b of document.querySelectorAll<HTMLElement>('.ctool')) {
      b.title = '';
      b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(b));
      b.addEventListener('pointerleave', hide);
      let press = 0;
      b.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse') press = window.setTimeout(() => show(b, 2200), 450);
      });
      for (const ev of ['pointerup', 'pointercancel'] as const) b.addEventListener(ev, () => clearTimeout(press));
    }
    const KEY = 'severgrow.ctools.seen';
    /** The first time the tools show in a game: name each once (shield, then target). */
    app.firstToolTips = () => {
      if (!FEATURES.weakTools || store.get(KEY)) return;
      store.set(KEY, '1');
      const tools = ['tool-weak', 'tool-targets'].map((id) => document.getElementById(id)).filter((b): b is HTMLElement => !!b && !b.hidden);
      tools.forEach((b, i) => window.setTimeout(() => show(b, 2400), 900 + i * 2700));
    };
  }
  bind('tool-undo', () => {
    if ($('tool-undo').hasAttribute('data-lesson-repeat')) return toggleLessonRepeat();
    if (!app.session) return;
    // ONE PRESS takes back the last move (owner, 2026-10-25: "undo shouldnt need 2 taps"). The
    // decision is one pure function (logic/undo) because `session.pending` is DERIVED from the pick:
    // asking it first spent the press clearing the pick, and only the second press reached undo().
    const online = isOnlineDuel();
    const intent = undoIntent({
      // The SAME question the enable line above asks. Online the offline `session` is rebuilt after
      // every move, so its undo stack is always empty: the draft that can be taken back lives on the
      // OnlineSession. Reading `session.canUndo` here lit the button but never reached `undoMove()`.
      canUndo: online ? !!getOnlineSession()?.canUndo : app.session.canUndo,
      // A drawn placement waiting for Confirm, or a Bloom being painted: drawn, never played.
      hasStagedPreview: !!app.session.presetMove || !!app.draw.shape.length || app.draw.desk.phase === 'live' || !!app.draw.ptr,
      hasSelection: app.session.sel.card !== null || app.session.sel.hex !== null || app.session.sel.kind !== null,
      online,
    });
    if (intent === 'undo') return undoMove();
    if (intent === 'cancel') {
      cancelSel();
      app.smartCockpit?.hint('UNDONE');
      return;
    }
    // `none`: nothing was moved and nothing is waiting. The same slot may be showing Replay — online
    // too, where the turn is rebuilt from the match's public history instead of the kept turns.
    if (canReplayLastTurn()) replayLastTurn();
  });
  bind('go-rematch', () => {
    const { campaignLevel, campaignReplay, tutorialReplay } = app;
    // One advance per finish card (owner brief, 2026-10-22): the leading key is the largest target on
    // the screen and is tappable twice in a fast hand. `resultAdvance` is released by the new session
    // (startGame) or by the rematch promise, never by a guessed timer.
    if (app.resultAdvance) return;
    app.resultAdvance = true;
    if (isOnlineDuel()) {
      // Rematch: the finished session is torn down FIRST (nothing leaks into the new match), then a
      // fresh match is created and the existing invite/share screen is shown. Hiding #game keeps a
      // stray resize render from painting the finished board's overlay over the opaque invite screen.
      hideGameOver();
      $('game').hidden = true;
      // The finished duel's id, read BEFORE the teardown clears the session: the server pairs both
      // players' presses on it (a mutual rematch, 2026-10-22).
      const finishedMatchId = getOnlineSession()?.driver.snapshot().matchId ?? null;
      void runRematch({
        tearDown: tearDownOnlineDuel,
        createMatch: () => app.onlineLobbyCtl?.rematch(finishedMatchId) ?? Promise.resolve(),
      }).finally(() => {
        app.resultAdvance = false;
      });
      return;
    }
    // A TUTORIAL replay returns to where it came from: Settings → Tutorial. It must never hand the
    // player to the campaign's next level (owner, 2026-10-24).
    if (tutorialReplay) {
      hideGameOver();
      app.resultAdvance = false;
      showScreen('menu');
      sheet('sheet-settings');
      sheet('sheet-tutorial');
      return;
    }
    // A WON campaign level leads with the next one (owner direction, 2026-10-16): the player never
    // walks back to the level list to pick it. The next level comes from the level DATA, so the last
    // built level honestly has none: that same button is then the way out, back to the level list. A
    // REPLAY of a level behind the place also has no NEXT to march through — the card's own
    // `finishLead` says the level list, so this press goes there. A loss, and a plain offline game,
    // restart what was just played — exactly as before.
    const wonNow = app.session?.state.phase === 'GAME_OVER' && app.session.state.result?.winner === HUMAN;
    if (campaignLevel && wonNow) {
      const next = campaignReplay ? null : nextCampaignLevel(campaignLevel.number);
      if (next) return startCampaignLevel(next);
    }
    // A campaign retry — and now also the last built level and a replay of an older one (owner brief,
    // 2026-11-11: no "Back to levels" on the card, so the same level is played again instead) — restarts
    // the SAME level from its fixed seed (never a random one).
    if (campaignLevel) return startCampaignLevel(campaignLevel);
    // EXPERIMENTAL Blitz: "Try again"/"Play again" opens the NEXT Blitz match — a new random board,
    // and the ladder's level as it stands after the game just finished (two losses -> bot 8).
    if (app.blitzMatch && app.blitz) {
      hideGameOver();
      app.resultAdvance = false;
      void startBlitzMatch(app.blitz.newMap());
      return;
    }
    if (app.faceDown?.active()) {
      hideGameOver();
      app.resultAdvance = false;
      app.faceDown.again();
      return;
    }
    startGame(randomSeed(), app.gameLevel);
  });
  // The finish card's ONE disclosure (classic cards only; the planet card's details live in RESULT).
  bind('go-more', () => setGoExtrasOpen(!app.goExtrasOpen));
  bind('go-board', () => {
    // CLASSIC CARDS ONLY (the planet card hides this key and shows the board in RESULT).
    app.gameOverDismissed = true;
    hideGameOver();
    render();
  });
  bind('go-menu', () => {
    const toMatches = $('go-menu').dataset.target === 'matches';
    hideGameOver();
    // Leaving a duel must tear the session down, exactly like Back to matches (the match stays
    // resumable on the server). On the planet card the fourth key IS Back to matches (owner brief,
    // 2026-11-11); the locked-line card keeps its old Back to menu.
    if (isOnlineDuel()) {
      tearDownOnlineDuel();
      $('game').hidden = true;
      if (toMatches) { void app.onlineLobbyCtl?.openHub(); return; }
    }
    showScreen('menu');
  });
  // THE RESULT WINDOW (owner brief, 2026-11-11): the details, the final board and the quiet extras.
  bind('go-result', () => openFinishResult());
  bind('go-result-close', () => closeFinishResult());
  bind('go-result-scrim', () => closeFinishResult());
  // The replay of the whole match (owner brief, 2026-10-25): one tap on the finish card, any mode.
  bind('go-replay', () => void openReplayForFinish());
  /** Overhaul item 20: replay the game's biggest cut (from the board just before it), then come back. */
  function replayBiggestCut(): void {
    const p = app.session?.biggestCut;
    if (!app.session || !p || busy()) return;
    closeFinishResult(true);
    app.gameOverDismissed = true;
    app.reopenGameOver = true;
    app.replaying = true;
    app.replaySpeed = CUT_REPLAY_SPEED;
    app.queue.reset(p.before.board);
    const v0 = viewFor(p.before, HUMAN);
    app.shownScores = [v0.score, v0.opponentScore];
    rememberRemoved(p.steps, p.before);
    app.queue.push(p.steps.filter((s) => s.k !== 'end' && s.k !== 'turn' && s.k !== 'draw'));
    const v = app.session.view;
    app.queue.push([{ k: 'sync', board: app.session.state.board, scores: [v.score, v.opponentScore] }]);
    render();
    void pump();
  }
  bind('go-cut', replayBiggestCut);
  bind('go-result-cut', replayBiggestCut);
  // Overhaul item 20: a picture of the result for the share sheet (or saved); nothing is uploaded.
  // ONLINE builds the card from the online display state, so the button can never be a silent no-op.
  const onShareSaved = (r: string) => {
    if (r === 'saved') $('go-share').textContent = ONLINE.shareSaved;
  };
  function shareFinishResult(): void {
    const os = isOnlineDuel() ? getOnlineSession() : null;
    if (os) {
      const info = os.finishInfo();
      if (!info) return;
      const hl = info.highlights.filter((h) => h.value > 0).map((h) => `${h.title}: ${h.text}`);
      void shareCard({
        game: GAME_TITLE,
        title: $('go-title').textContent ?? '',
        sub: $('go-sub').textContent ?? '',
        score: [info.scores[0], info.scores[1]],
        highlights: hl,
        board: os.state.board,
        radius: os.state.config.boardRadius,
        cells: os.state.config.board?.cells,
        me: HUMAN,
        // The card's two names (owner, 2026-11-12): the opponent's real display name, and the
        // product's own word for this side.
        names: [ONLINE.scoreYou, info.opponentName ?? ONLINE.opponentFallback],
      }).then(onShareSaved);
      return;
    }
    const st = app.session?.state;
    if (!st?.result) return;
    const hl = gameHighlights(st.history ?? [], HUMAN).filter((h) => h.value > 0).map((h) => `${h.title}: ${h.text}`);
    void shareCard({
      game: GAME_TITLE,
      title: $('go-title').textContent ?? '',
      sub: $('go-sub').textContent ?? '',
      score: [st.result.scores[HUMAN], st.result.scores[BOT]],
      highlights: hl,
      board: st.board,
      radius: st.config.boardRadius,
      cells: st.config.board?.cells,
      me: HUMAN,
      // Offline: the two sides in the product's own words (no invented player name).
      names: [ONLINE.scoreYou, OPP.label],
    }).then(onShareSaved);
  }
  bind('go-share', shareFinishResult);
  bind('go-result-share', shareFinishResult);
  // The classic card's practice way out; the planet card carries the same key inside RESULT.
  // RESULT keeps the keyboard while it is up: Escape closes it, Tab cycles inside its plate.
  $('go-result-pane').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeFinishResult();
      return;
    }
    if (e.key !== 'Tab' || !app.finishResultOpen) return;
    const keys = [...$('go-result-sheet').querySelectorAll<HTMLElement>('button:not([hidden])')];
    if (!keys.length) return;
    const first = keys[0]!, last = keys[keys.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // The classic card's practice way out; the planet card carries the same key inside RESULT.
  bind('go-result-difficulty', () => $('go-other').click());

  bind('coach-show', () => {
    // "Show me where": an arrow points at each thing to tap, one step at a time.
    const advice = currentAdvice();
    if (!app.session || !advice) return;
    app.guideGoal = app.guideGoal ? null : advice.action;
    if (app.guideGoal) app.session.cancel();
    render();
  });
  bind('coach-why-btn', () => {
    app.coachWhyOpen = !app.coachWhyOpen;
    render();
  });
  // Sound and vibration can't be checked from a computer: let the player test them here.
  const canVibrate = canBuzz();
  bind('test-sound', () => {
    sound.unlock();
    const was = sound.enabled;
    sound.enabled = true;
    // A short tour of the recordings: a key, a tile landing, a Bloom, the win.
    sound.press();
    setTimeout(() => sound.click(), 90);
    setTimeout(() => sound.place(5, 9, 0, true), 450);
    setTimeout(() => sound.bloom(), 900);
    setTimeout(() => sound.win(), 1500);
    setTimeout(() => (sound.enabled = was), 3200);
    $('test-note').textContent = "You should hear a key, a tile landing, a Bloom and the win. Nothing? Check your phone's silent switch and volume.";
  });
  bind('test-vibration', () => {
    vibrate(true, [60, 60, 120]);
    $('test-note').textContent = canVibrate ? 'Your phone should buzz three times.' : "This phone's browser doesn't let websites vibrate (iPhones never do).";
  });
  bind('coach-summary-ok', () => {
    app.coach.summaryDone = true;
    save();
    render();
  });

  for (const input of document.querySelectorAll<HTMLInputElement>('[data-setting]')) {
    input.addEventListener('change', () => {
      const k = input.dataset.setting as keyof Settings;
      app.settings = { ...app.settings, [k]: input.checked };
      saveSettings();
      // Every switch flicks (the owner's ui.toggle_on / ui.toggle_off).
      if (app.settings.sound) { sound.unlock(); sound.toggle(input.checked); }
      if (k === 'music') {
        sound.unlock();
        sound.setMusic(app.settings.music);
      }
      // Turning the Guide back on makes the player "new" again (player/how-to-guide.ts).
      if (k === 'reduceMotion' || k === 'largeText' || k === 'eyeCandy') applyTheme();
      else render();
    });
  }

  // SOUND IS A FADER (owner, 2026-12-13; ui/fader.ts). All the way down is off; anything else is the
  // level, heard at once. The level is saved when the player lets go, with a click at that level.
  const soundRow = document.getElementById('sound-fader-row');
  if (soundRow) {
    // The level sound had when the player took hold of the cap (null: nobody is holding it).
    let rest: number | null = null;
    mountFader(soundRow, {
      id: 'sound-fader', label: SETTINGS.soundVolume, level: soundLevel(app.settings),
      moved: (level) => {
        const was = app.settings.sound;
        rest ??= app.settings.sfxVolume;
        app.settings = chooseSoundLevel(app.settings, level, rest);
        sound.enabled = app.settings.sound;
        if (app.settings.sound) sound.unlock();
        sound.setMix(app.settings);
        if (was !== app.settings.sound) {
          app.menuSoundKey.refresh();
          // (the game's own toggle sound, as the switch made it; turning sound off is silent)
          sound.toggle(app.settings.sound);
          // (music the player never chose comes with the sounds, quietly: music/mount.ts)
          if (app.settings.sound) app.music?.withSound();
        }
      },
      released: () => {
        rest = null;
        // (the player's own choice in Settings: the menu's key no longer holds the game's sounds)
        app.menuSoundKey.chose('sound');
        saveSettings();
        // (an iPhone lets a page start sound only as a touch ENDS, never mid-drag: wake it again here)
        if (app.settings.sound) sound.unlock();
        if (app.settings.sound) sound.click();
        render();
      },
    });
  }

  // Step 7: the music volume slider of the classic line (its own bus; the limiter is on the master)
  for (const input of document.querySelectorAll<HTMLInputElement>('[data-volume]')) {
    input.addEventListener('input', () => {
      const k = input.dataset.volume as 'sfxVolume' | 'musicVolume';
      app.settings = { ...app.settings, [k]: Number(input.value) };
      sound.unlock();
      sound.setMix(app.settings);
    });
    input.addEventListener('change', () => {
      saveSettings();
      if (input.dataset.volume === 'sfxVolume' && app.settings.sound) sound.click();
    });
  }

  // Escape (and the phone's Back, which asks the same way) presses no key: the sheet closes with its own sound.
  const closeSheetAloud = () => { if (app.openSheet && app.settings.sound) sound.close(); sheet(null); };
  const escapeState = () => ({ sel: app.session?.sel ?? EMPTY_SEL, bloomPick: app.bloomPick, inspectKey: app.inspectKey, cardPinned: app.cardPinned });
  // Keyboard: arrows move over the board, Enter picks, Esc cancels or closes; 1-9 pick cards.
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      if (app.finishResultOpen) closeFinishResult();
      else if (app.openSheet) closeSheetAloud();
      else if (app.lessonRepeatOpen) toggleLessonRepeat();
      // Esc skips an animation, but never the enemy's turn: that is the Skip control's job alone.
      else if (onlineReveal()) revealWaitNotice();
      else if (busy()) fastForward();
      // Esc first stops the shape being painted; again, it cancels the bloom
      else if (drawCombo() && (app.draw.shape.length || app.draw.desk.phase === 'live' || app.draw.ptr)) cancelDraw();
      // Nothing left to cancel: Esc opens the match menu, as the phone's Back does (app-back.ts).
      // Decided once every listener has had the key: a drawer or prompt that closes on this Esc
      // marks it handled (the cockpit's Bloom recipes listen after this one).
      else if (app.session && !$('game').hidden && escapeOpensMenu(escapeState())) {
        setTimeout(() => {
          if (e.defaultPrevented || app.openSheet || !app.session || $('game').hidden || !escapeOpensMenu(escapeState())) return;
          labelPlayKeys();
          $('hud-menu').click();
        }, 0);
      } else cancelSel();
      return;
    }
    if (app.openSheet || !app.session || $('game').hidden) return;
    const target = e.target as HTMLElement;
    if (/^[1-9]$/.test(e.key) && target.tagName !== 'INPUT') {
      document.querySelectorAll<HTMLButtonElement>('#hand [data-card]')[Number(e.key) - 1]?.click();
      return;
    }
    // Step 7: whole turns from the keyboard (play-keys.ts): D draws from the deck, T takes the throw
    // pile, U or Z undoes, S sorts the hand, I opens Match Intel. Ctrl/Cmd chords stay the browser's.
    const playKey = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ? null : playKeyAction(e);
    if (playKey) {
      labelPlayKeys();
      // A shut pile during the opponent's turn keeps the key press for a moment (app/held-tap.ts).
      if (!pressPlayKey(playKey) && !e.repeat && (playKey === 'deck' || playKey === 'discard')) app.holdTap(playKey);
      return;
    }
    if (target.id !== 'board') return;
    const dir = ARROWS[e.key];
    if (dir) {
      e.preventDefault();
      const keys = board.boardKeys;
      app.focusKey = keyStep(app.focusKey ?? keys[Math.floor(keys.length / 2)]!, e.key, new Set(keys));
      const dc = drawCombo();
      if (dc && app.draw.desk.phase === 'live') {
        app.draw = { ...app.draw, desk: deskHover(app.draw.desk, app.focusKey) };
        paintDraw();
      }
      app.inspectKey = dc ? null : app.focusKey;
      render();
      $('board').setAttribute('aria-label', `Board: ${describeHex(app.focusKey)}`);
    } else if ((e.key === 'Enter' || e.key === ' ') && app.session.presetMove && drawCombo()) {
      e.preventDefault();
      humanPlay(app.session.presetMove);
    } else if ((e.key === 'Enter' || e.key === ' ') && app.focusKey) {
      e.preventDefault();
      const dc = drawCombo();
      if (dc) drawTap(dc, app.focusKey, 'keyboard');
      else onHexTap(app.focusKey);
    } else if (e.key === 'Backspace' && drawCombo()) {
      e.preventDefault();
      if (app.draw.desk.phase === 'live') app.draw = { ...app.draw, desk: DESK_IDLE };
      else app.draw = { ...app.draw, shape: app.draw.shape.slice(0, -1) };
      paintDraw();
    }
  });

  // Right-click with a mouse (desktop pass D2): cancel a drawn path or what is picked, as Esc does,
  // but never open the match menu with it. The board cancels its own drawing first (ui/board.ts);
  // app/desk-mouse.ts keeps the browser's menu away. A long press on a touch screen is not this.
  let lastPointer = 'mouse';
  $('game').addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, { capture: true, passive: true });
  $('game').addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented || lastPointer !== 'mouse' || !app.session || app.openSheet) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
    e.preventDefault();
    if (drawCombo() && (app.draw.shape.length || app.draw.desk.phase === 'live' || app.draw.ptr)) cancelDraw();
    else if (!escapeOpensMenu(escapeState())) cancelSel();
  });

  labelPlayKeys();

  function describeHex(key: string) {
    const v = app.session!.view;
    const t = v.board[key];
    const name = hexName(parseKey(key), v.config.boardRadius);
    if (v.terrain[key] === 'rock') return `${name}, rock`;
    if (!t) return `${name}, empty${v.terrain[key] === 'rich' ? ' gold hex' : ''}`;
    return `${name}, ${t.owner === HUMAN ? 'your' : OPP.noun} ${t.root ? 'root' : app.faceDown?.active() ? spokenTile(t.owner === HUMAN, t.strength, !!kindUnder(t)) : `tile, strength ${t.strength}`}`;
  }
}
