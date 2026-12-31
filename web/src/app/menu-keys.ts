// The menus' keys and how every key answers a press: the product menu and its PLAY submenu, the
// campaign entry and its ask sheet, the key sounds and haptics, the hand's feel under a finger, the
// pause menu with Restart, the one way out of an online duel, and the match's own keys (Confirm, the
// piles). Moved out of main.ts unchanged and mounted where it used to run, so every listener is added
// in the same order. `app` carries main.ts's functions and getters (setters where a key writes) for
// its live state; nothing here keeps a copy.
import { browserStorage } from '../../../server/src/client.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import type { Action, Player } from '../../../src/engine/index.js';
import { TUTORIAL_SEED } from '../../../src/playtest/coach.js';
import { CAMPAIGN, ONLINE } from '../../../src/strings.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { experimentalVisible, mountExperimental } from '../experimental/mount.js';
import type { ExperimentalHandle } from '../experimental/mount.js';
import { juicePlusOn } from '../switches.js';
import { touchKind } from '../juice-plus/touch-sound.js';
import type { Unlocks } from '../menu/unlocks.js';
import type { Ranked } from '../ranked/index.js';
import type { Lesson } from '../lessons/lessons.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { isCloseKey } from '../logic/close-key.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { proximity } from '../logic/draw.js';
import { hapticFor } from '../logic/feedback.js';
import { nextSort } from '../logic/hand.js';
import { LAB_PRESETS } from '../logic/lab-presets.js';
import type { LabCategory, LabPreset } from '../logic/lab-presets.js';
import type { MaterialLook } from '../logic/materials.js';
import type { Loaded } from '../logic/persist.js';
import { PRESS_SELECTOR, dragExceeded, shouldSkipPress } from '../logic/press.js';
import { scheduler } from '../logic/scheduler.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import type { Theme } from '../logic/themes.js';
import { throwPileAction } from '../logic/throw-pile.js';
import { TIPS_KEY, markTip } from '../logic/tips.js';
import type { TipId as FirstTip, parseTips } from '../logic/tips.js';
import type { mountMatchChat } from '../online/chat/view.js';
import { getOnlineSession, isOnlineDuel, setOnlineSession } from '../online/duel-runtime.js';
import type { createTheirsDim } from '../player/replay-display.js';
import { cancelStarterRitual } from '../player/starter-ritual.js';
import { centerOf } from '../ui/board.js';
import type { BoardView } from '../ui/board.js';
import { deferEntryButton } from '../ui/deferred-entry.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { CoachProgress } from './shared.js';
import type { FaceDown } from '../face-down/index.js';

export type MenuKeysHooks = {
  readonly unlocks: Unlocks;
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  /** Ranked (/test only, web/src/ranked/): null everywhere else. */
  readonly ranked: Ranked | null;
  activeMatchChat: ReturnType<typeof mountMatchChat> | null;
  readonly applyLab: (preset: LabPreset) => void;
  readonly bind: (id: string, fn: () => void) => void;
  readonly blocking: () => boolean;
  readonly board: BoardView;
  campaignAsk: { next: CampaignLevel; saved: CampaignLevel } | null;
  readonly campaignReplay: boolean;
  readonly campaignResume: () => { level: CampaignLevel; saved: Loaded<CoachProgress>; } | null;
  readonly cancelSel: () => void;
  readonly closePlayMenu: (animated?: boolean) => void;
  readonly continueCampaignMatch: (r: { level: CampaignLevel; saved: Loaded<CoachProgress>; }) => void;
  readonly continueGame: () => void | Promise<void>;
  readonly enterCampaign: () => void;
  readonly exitTutorial: () => void;
  readonly fastForward: () => void;
  readonly hideGameOver: () => void;
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  readonly labActiveId: string | null;
  labCategory: LabCategory;
  readonly layoutMenu: (canContinue: boolean) => void;
  readonly lessonActive: () => Lesson | null;
  readonly look: () => MaterialLook;
  readonly motionOn: () => boolean;
  readonly myTurn: () => boolean;
  readonly onlineGateShut: () => boolean;
  onlineResign: (() => void) | null;
  readonly openHowToReference: () => void;
  readonly openPlayMenu: () => void;
  readonly pinCard: (key: string | null) => void;
  readonly randomSeed: () => number;
  readonly render: () => void;
  readonly renderSettingsLab: () => void;
  readonly renderTutorialSheet: () => void;
  readonly requestRestart: () => void;
  readonly restartCurrentMatch: () => Promise<void>;
  readonly restoreLab: () => void;
  readonly revealWaitNotice: () => void;
  readonly save: () => boolean | undefined;
  readonly saveSettings: () => boolean;
  readonly session: Session | null;
  settings: Settings;
  readonly sheet: (id: string | null) => void;
  readonly showBreakdown: (p: Player) => void;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly sound: Sound;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly startTutorial: (chapter?: number, track?: string) => void;
  readonly startTutorialFromMenu: () => void;
  readonly syncMenuResume: () => boolean;
  readonly syncResignMenu: () => void;
  readonly theirsDim: ReturnType<typeof createTheirsDim>;
  readonly theme: () => Theme;
  tipOpen: FirstTip | null;
  tipsSeen: ReturnType<typeof parseTips>;
  readonly tutorialReplay: boolean;
  readonly sayWhyPile: (pile: 'deck' | 'discard') => void;
  readonly useFruitOn: (key: string) => void;
};

export function mountMenuKeys(app: MenuKeysHooks) {
  const {
    applyLab, bind, blocking, board, campaignResume, cancelSel, closePlayMenu, continueCampaignMatch,
    continueGame, enterCampaign, exitTutorial, fastForward, hideGameOver, humanPlay, layoutMenu, lessonActive,
    look, motionOn, myTurn, onlineGateShut, openHowToReference, openPlayMenu, pinCard, randomSeed, render,
    renderSettingsLab, renderTutorialSheet, requestRestart, restartCurrentMatch, restoreLab, revealWaitNotice,
    save, saveSettings, sheet, showBreakdown, showScreen, sound, startCampaignLevel, startGame, startTutorial,
    startTutorialFromMenu, syncMenuResume, syncResignMenu, theirsDim, theme, sayWhyPile, useFruitOn,
  } = app;

  // ---------- the product menu: SIGN IN + PLAY, and the PLAY submenu ----------

  /**
   * The product menu (owner direction, 2026-10-15) puts the offline modes and the duel lobby behind
   * ONE doorway, PLAY. The three entries are MOVED into the submenu's column rather than duplicated,
   * so each keeps its id, its existing handler and its words: the online hub's own click binding, the
   * campaign screen binding, and the training picker below. The legacy channels never see the submenu
   * and keep the flat menu they are used to, so their own tests are untouched.
   *
   * The ARRAY IS THE VISUAL ORDER (`append` one by one, in order), so it is also the tab order and the
   * screen reader's order. Owner decision (2026-10-20): LEVEL is the FIRST entry, above Play online -
   * the offline campaign is the thing a player opens most, and it leads the column. Since 2026-10-22 it
   * also carries the cream fill (the one leader inside PLAY); Play online is a quiet ghost key.
   */
  const PLAY_MENU_ENTRIES = ['menu-campaign', 'menu-online', 'menu-new'] as const;
  if (FEATURES.campaign) {
    const actions = document.getElementById('play-actions');
    if (actions) for (const id of PLAY_MENU_ENTRIES) actions.append($(id));
    // The chapter caption is a DETAIL of the LEVEL entry, so it is placed directly under it in the
    // column (moved, not copied). It has no id of its own in the entry list and no handler: it can
    // never become a fourth destination or enter the tab order.
    $('menu-campaign').after($('play-readout'));
  }

  // Face Down (/test only) sits after the three ways to play.
  if (app.faceDown) document.getElementById('play-actions')?.append(app.faceDown.key);
  // Ranked is the other way to play people: right under Play online.
  if (app.ranked && FEATURES.campaign) $('menu-online').after(app.ranked.key);

  // EXPERIMENTAL MODES (owner, 2026-11-23): the poker duel and Spores, behind one key at the end of the
  // PLAY submenu. Hidden from normal players: the key exists only on the /test/ route (or with
  // ?experimental), so a promote never shows it. Everything else lives in web/src/experimental/.
  if (FEATURES.campaign && experimentalVisible(location.pathname, location.search)) {
    const key = document.createElement('button');
    key.id = 'menu-experimental';
    key.className = 'btn ghost big';
    key.type = 'button';
    key.textContent = 'Experimental';
    document.getElementById('play-actions')?.append(key);
    let experimental: ExperimentalHandle | null = null;
    const openExperimental = () => {
      experimental ??= mountExperimental({ theme, look, reduceMotion: () => !motionOn(), onExit: () => openPlayMenu() });
      experimental.open();
    };
    key.addEventListener('click', () => {
      closePlayMenu();
      openExperimental();
    });
    // test links open a mode directly: ?experimental=poker or ?experimental=spores
    if (/[?&]experimental=(poker|spores)/.test(location.search)) queueMicrotask(openExperimental);
  }
  // With only the levels open there is nothing to choose: PLAY starts the level itself (menu/unlocks.ts).
  bind('menu-play', () => (app.unlocks.straightIn() ? enterCampaign() : openPlayMenu()));
  bind('play-back', () => {
    // The submenu keeps the menu underneath (see openPlayMenu), so returning repaints its own state
    // explicitly rather than relying on showScreen's "the screen changed" branch. `showScreen` owns
    // the doorway's exit and the menu's arrival, so the pair is one move.
    layoutMenu(syncMenuResume());
    showScreen('menu');
  });
  // Keep a tap made while the optional online module is still mounting; replay it once ready.
  const onlineEntryIntent = deferEntryButton($<HTMLButtonElement>('menu-online'));
  // The hub takes over the whole screen; the submenu must not stay behind it.
  $('menu-online').addEventListener('click', () => closePlayMenu());

  bind('menu-new', () => {
    if (!$('menu-continue').hidden && !window.confirm('Start a new game? The saved game will be lost.')) return;
    showScreen('levels');
  });
  for (const [sel, p] of [['.hud .score.you', HUMAN], ['.hud .score.bot', BOT]] as const) {
    const el = document.querySelector<HTMLElement>(sel)!;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.addEventListener('click', () => showBreakdown(p));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') showBreakdown(p);
    });
  }
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target as Element | null)?.closest?.('.hud .score, #score-pop')) $('score-pop').hidden = true;
  });
  bind('levels-back', () => showScreen('menu'));
  // LEVEL <n> in the PLAY submenu goes STRAIGHT into the game (owner, 2026-10-16: "it should take you
  // straight to the game - dont show the whole levels and chapters"). It is the same entry the
  // tutorial hands off to and the campaign screen's own leading button uses: resume an unfinished
  // campaign match, otherwise open the player's current level. The owner then removed the "Levels"
  // entry (2026-10-16), so this is now the ONLY way to start a level and the list is reached only from
  // the finish card once the campaign runs out of next levels.
  bind('menu-campaign', () => enterCampaign());
  bind('campaign-back', () => showScreen('menu'));
  bind('campaign-continue', () => enterCampaign());
  // The ask sheet. Since the entry anchors on the PLACE (owner, 2026-10-24), `campaignEntry` only
  // raises it when the saved match IS the place (`next.id === saved.id`); the different-level wording
  // below is kept for a direct caller, not reachable through the entry any more.
  bind('csa-resume', () => {
    app.campaignAsk = null;
    sheet(null);
    const resume = campaignResume();
    if (resume) continueCampaignMatch(resume);
  });
  bind('csa-start', () => {
    const ask = app.campaignAsk;
    app.campaignAsk = null;
    sheet(null);
    if (ask) startCampaignLevel(ask.next);
  });
  // Overhaul item 11: every button answers a press the same way: a 0.97 press (CSS), a soft
  // tick (Sound) and, with Effects High, a tiny tap (Vibration). Nothing plays before a tap.
  // Sound is a CONSUMER of the phase 0 press seam, never a second primitive: the same pointerdown
  // gets a quiet tick, the lift gets the click, and a drag (a paint, not a tap) gets neither.
  const BUTTON_SELECTOR = '.btn, .ctool, .undo-chip, .seg-btn, .chip, .icon-only, .hand-sort, .level-tile, .world-challenge-chip, .world-challenge-primary, .world-challenge-secondary, .world-claim-button';
  let soundPress: { el: Element; x: number; y: number; id: number; cancelled: boolean } | null = null;
  /** A key: any button-like surface, the planet's and every sheet's included, but not a card or a tile. */
  const anyKey = (el: Element): boolean => !!el.closest(BUTTON_SELECTOR)
    || (!!el.closest('button, [role="button"]') && !el.closest('.hand-slot, .card, #board, .board, svg'));
  const pressableAt = (target: EventTarget | null): Element | null => {
    const el = target instanceof Element ? target.closest(PRESS_SELECTOR) : null;
    return el && !shouldSkipPress(el as unknown as Parameters<typeof shouldSkipPress>[0]) ? el : null;
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = pressableAt(e.target);
      if (!el) return;
      sound.unlock();
      // THE KEY'S TWO HALVES (the owner's recordings): press on the finger, release on the lift. A big
      // key (PLAY, Find match, Create) is one firm clack on the finger instead; a Back key answers on
      // its lift with the dull click. Cards and hexes answer with their own action's sound.
      // Every key is one click (owner, 2026-11-05: one sound per kind of button, the planet's keys and
      // sheets included). Cards and board tiles answer with their own pick instead.
      if (app.settings.sound) {
        // A Close key speaks with the close sound in place of the click (logic/close-key.ts).
        if (anyKey(el)) { if (isCloseKey(el)) sound.close(); else sound.press(); }
        else if (juicePlusOn()) {
          // juice-plus 3: a live card or pile answers the finger itself (juice-plus/touch-sound.ts)
          const phase = app.session?.view.phase;
          const mine = !!app.session && myTurn() && !blocking();
          const kind = touchKind(el, { cards: mine && (phase === 'ACT' || phase === 'DISCARD'), piles: mine });
          if (kind === 'card') sound.cardTouch();
          else if (kind === 'pile') sound.pileTouch();
          else sound.tick();
        } else sound.tick();
      }
      soundPress = { el, x: e.clientX, y: e.clientY, id: e.pointerId, cancelled: false };
      const b = el.closest(BUTTON_SELECTOR);
      if (!b || (b as HTMLButtonElement).disabled) return;
      const hp = hapticFor('press', app.settings);
      if (hp) vibrate(true, hp as number | number[]);
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!soundPress || soundPress.id !== e.pointerId || soundPress.cancelled) return;
      if (dragExceeded(soundPress.x, soundPress.y, e.clientX, e.clientY)) soundPress.cancelled = true;
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    'pointerup',
    (e) => {
      const p = soundPress;
      soundPress = null;
      if (!p || p.cancelled || p.id !== e.pointerId) return;
      // Lift is the click layer; only button-like surfaces get it. Cards and hexes already click
      // with their action, so they are not clicked twice.
      // The lift is silent with the recordings (one click per key); the bare engine still clicks.
      if (anyKey(p.el) && app.settings.sound) sound.click();
    },
    { capture: true, passive: true },
  );
  document.addEventListener('pointercancel', () => (soundPress = null), { capture: true, passive: true });
  bind('hand-sort', () => {
    app.settings = { ...app.settings, handSort: nextSort(app.settings.handSort) };
    saveSettings();
    render();
  });
  // overhaul item 7: legal hexes brighten softly as the finger or mouse comes near
  {
    let last: { x: number; y: number } | null = null;
    const glowNear = () => {
      const targets = board.svg.querySelectorAll<SVGPathElement>('.l-over .target');
      if (!targets.length) return;
      const m = board.svg.getScreenCTM();
      const p = last && m ? new DOMPoint(last.x, last.y).matrixTransform(m.inverse()) : null;
      for (const t of targets) {
        const key = t.dataset.key ?? t.getAttribute('data-key');
        const c = key ? centerOf(key) : null;
        const near = p && c ? proximity(Math.hypot(p.x - c.x, p.y - c.y)) : 0;
        t.style.setProperty('--near', near.toFixed(2));
      }
    };
    const track = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
      // Several pointer moves in one frame collapse into one job (coalesced, non-urgent).
      scheduler.request('board-near', glowNear);
    };
    board.svg.addEventListener('pointermove', track);
    board.svg.addEventListener('pointerdown', track);
    board.svg.addEventListener('pointerleave', () => {
      last = null;
      scheduler.request('board-near', glowNear);
    });
  }
  // desktop: a card tilts a few degrees toward the pointer
  // the test copy: a fan lying over the map is see-through until I touch it
  let fanSleep = 0;
  $('dock').addEventListener(
    'pointerdown',
    () => {
      if (!FEATURES.mapBehindCards) return;
      document.documentElement.classList.add('fan-awake');
      clearTimeout(fanSleep);
      fanSleep = window.setTimeout(() => document.documentElement.classList.remove('fan-awake'), 3000);
    },
    { capture: true, passive: true },
  );
  $('hand').addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || app.settings.reduceMotion) return;
    const card = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--tilt-x', `${(((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(1)}deg`);
    card.style.setProperty('--tilt-y', `${(((e.clientY - r.top) / r.height - 0.5) * -6).toFixed(1)}deg`);
    // AAA 5 (ui/card-light.css): the lamp's sheen sits where the pointer is on the face (0..1).
    card.style.setProperty('--sheen-x', ((e.clientX - r.left) / r.width).toFixed(3));
    card.style.setProperty('--sheen-y', ((e.clientY - r.top) / r.height).toFixed(3));
  });
  $('hand').addEventListener('pointerout', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.card');
    card?.style.removeProperty('--tilt-x');
    card?.style.removeProperty('--tilt-y');
    card?.style.removeProperty('--sheen-x');
    card?.style.removeProperty('--sheen-y');
  });
  /**
   * The ONE way out of an online duel. Every exit route — the pause menu's Main menu and New game,
   * the finish screen's Back to menu, Back to matches and Change difficulty, and the lobby's Back —
   * stops the session through here, so no route can leave the client believing a duel is still open.
   * The match itself stays on the server: leaving and returning is a resume, never a cancel.
   */
  function tearDownOnlineDuel(): void {
    app.activeMatchChat?.stop();
    app.activeMatchChat = null;
    cancelStarterRitual();
    getOnlineSession()?.driver.stop();
    setOnlineSession(null);
    app.onlineResign = null;
    syncResignMenu();
    // The only exit from a duel: a dim left on while a replay was in flight must never survive it.
    theirsDim.clear();
    const hud = document.getElementById('duel-hud');
    if (hud) hud.hidden = true;
  }

  bind('go-other', () => {
    hideGameOver();
    // Classic practice only: the difficulty list. The campaign's "Back to levels" is gone (owner
    // brief, 2026-11-11), so a campaign card can never reach here.
    showScreen('levels');
  });
  bind('menu-continue', () => continueGame());
  bind('menu-tutorial', () => {
    if (!IS_FUTA04) {
      startGame(TUTORIAL_SEED,7);
      return;
    }
    // One entry: start the guided run from its top.
    startTutorialFromMenu();
  });
  bind('menu-settings', () => sheet('sheet-settings'));
  bind('settings-tutorial', () => {
    renderTutorialSheet();
    sheet('sheet-tutorial');
  });
  ($('settings-lab') as HTMLDetailsElement).addEventListener('toggle', () => {
    renderSettingsLab();
    const section = $('settings-lab') as HTMLDetailsElement;
    if (section.open) requestAnimationFrame(() => section.scrollIntoView({ block: 'start', behavior: app.settings.reduceMotion ? 'instant' : 'smooth' }));
  });
  bind('lab-restore', restoreLab);
  bind('lab-surprise', () => {
    const choices = LAB_PRESETS.filter((preset) => preset.id !== app.labActiveId);
    const preset = choices[crypto.getRandomValues(new Uint32Array(1))[0]! % choices.length]!;
    app.labCategory = preset.category;
    applyLab(preset);
  });
  /**
   * A finished match has no menu to open. The result card is the screen then, and the HUD keys stay
   * in the DOM (the top bar is not covered by the card), so a tap used to open "Paused" over the
   * result — the plate's own header and Settings key painted above the outcome (owner's 2026-10-23
   * audit). The guard is the finished state itself, so it holds whether the match ended a moment ago
   * or the player is reading the card a minute later.
   */
  const matchIsFinished = (): boolean => !$('gameover').hidden;
  bind('hud-menu', () => { if (!matchIsFinished()) sheet('sheet-menu'); });
  bind('hud-history', () => { if (!matchIsFinished()) sheet('sheet-history'); });
  bind('gm-exit-tutorial', () => {
    sheet(null);
    exitTutorial();
  });
  bind('gm-resume', () => sheet(null));
  bind('gm-new', () => requestRestart());
  bind('restart-confirm', () => void restartCurrentMatch());
  bind('restart-cancel', () => sheet(null));
  bind('rest-ok', () => sheet(null));
  bind('gm-howto', () => openHowToReference());
  bind('gm-settings', () => sheet('sheet-settings'));
  bind('gm-resign', () => {
    const resign = app.onlineResign;
    if (!resign) return;
    if (!window.confirm(ONLINE.resignConfirm)) return;
    sheet(null);
    resign();
  });
  const LESSON_SAVE_NOTICE_KEY = 'severgrow.lesson-device-save-notice.v1';
  let lessonSaveNoticeTimer = 0;
  function clearLessonSaveNotice() {
    clearTimeout(lessonSaveNoticeTimer);
    const notice = $('lesson-save-notice');
    notice.hidden = true;
    notice.textContent = '';
  }
  function announceLessonSave() {
    const notice = $('lesson-save-notice');
    notice.hidden = false;
    notice.textContent = CAMPAIGN.savedOnDevice;
    lessonSaveNoticeTimer = window.setTimeout(clearLessonSaveNotice, 3000);
  }

  bind('gm-main', () => {
    sheet(null);
    fastForward();
    const announceSave = !!lessonActive() && !app.tutorialReplay && !app.campaignReplay &&
      app.session?.state.phase !== 'GAME_OVER' && readAccountIdentity(browserStorage())?.kind !== 'account' &&
      !store.get(LESSON_SAVE_NOTICE_KEY) && save() && store.set(LESSON_SAVE_NOTICE_KEY, '1');
    if (isOnlineDuel()) tearDownOnlineDuel();
    showScreen('menu');
    if (announceSave) announceLessonSave();
  });
  bind('restart-tutorial', () => {
    if (!IS_FUTA04) {
      sheet(null);
      startGame(randomSeed());
      return;
    }
    sheet(null);
    startTutorial();
  });
  // The dimmed backdrop presses no key, so the sheet's own close is its sound (Escape and the phone's
  // Back do the same in match-keys.ts). The backdrop is only there while a sheet is.
  const closeSheetAloud = () => { if (app.settings.sound) sound.close(); sheet(null); };
  bind('scrim', () => closeSheetAloud());
  for (const b of document.querySelectorAll<HTMLElement>('[data-close]')) b.addEventListener('click', () => sheet(null));

  bind('confirm-play', () => {
    if (!app.session) return;
    const a = app.session.pending;
    if (a) humanPlay(a);
  });
  bind('confirm-cancel', () => cancelSel());
  bind('confirm-info', () => {
    const k = $('confirm-info').dataset.key;
    if (k) pinCard(k);
  });
  $('tooltip').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-fruit]');
    if (b) useFruitOn(b.dataset.fruit!);
  });
  bind('first-tip-ok', () => {
    if (app.tipOpen) {
      app.tipsSeen = markTip(app.tipsSeen, app.tipOpen);
      store.set(TIPS_KEY, JSON.stringify(app.tipsSeen));
    }
    app.tipOpen = null;
    render();
  });
  bind('deck', () => {
    // The gate first: a tap on the deck mid-reveal used to skip the replay AND commit a Draw.
    if (onlineGateShut()) return revealWaitNotice();
    if (blocking()) fastForward();
    const a = myTurn() ? app.session!.legal.find((x) => x.t === 'Draw' && x.from === 'deck') : undefined;
    if (a) humanPlay(a);
    else sayWhyPile('deck');
  });
  bind('discard', () => {
    if (onlineGateShut()) return revealWaitNotice();
    if (blocking()) fastForward();
    // The Throw step: the picked card goes onto the pile. This is the third throw gesture (tap the
    // pile while a card is picked); a tap on the card itself only selects/deselects. Nothing picked,
    // nothing thrown. Every mode, online too (humanPlay routes it).
    const toss = myTurn() && app.session ? throwPileAction(app.session.view.phase, app.session.pending, app.session.legal) : null;
    if (toss) return humanPlay(toss);
    const a = myTurn() ? app.session!.legal.find((x) => x.t === 'Draw' && x.from === 'discard') : undefined;
    if (a) humanPlay(a);
    else sayWhyPile('discard');
  });
  return { clearLessonSaveNotice, tearDownOnlineDuel, onlineEntryIntent };
}
