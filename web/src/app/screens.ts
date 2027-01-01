// Screens and the menu: a screen's arrival, the Play menu and its layout, `showScreen`, the
// menu's mode, the tutorial chrome, the sheets (open, close, focus, the veil), How to play, the
// Practice difficulty step, the ticket shelf and the level grid. Moved out of main.ts unchanged and
// mounted where it used to run. `app` carries main.ts's functions and getters (setters where these
// write) for its live state; nothing here keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import { CAMPAIGN, HELP, MENU, PAUSE, PLANET, TUTORIAL } from '../../../src/strings.js';
import { accountsConfiguredInThisBuild, paintEarlyAccountKey } from '../accounts/menu-key.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { CHANNEL, FEATURES, IS_FUTA04, IS_TEST } from '../channel.js';
import { paintBetaLine } from '../feedback/beta-line.js';
import { paintBuildTag } from '../feedback/build-tag.js';
import { teachingLessons } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import { campaignEntry, LAST_MODE_KEY, parseLastMode } from '../logic/campaign.js';
import { defaultDifficultyForLevel, DIFFICULTIES, DIFFICULTY_STEP_KEY, opponentFor, parseDifficultyStep, stepLevelFor } from '../logic/difficulty.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { howToReferenceHtml } from '../logic/howto-reference.js';
import { decodeSave, SAVE_KEY } from '../logic/persist.js';
import type { Loaded } from '../logic/persist.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import type { TipId as FirstTip } from '../logic/tips.js';
import { sayHtml } from '../logic/mouse-words.js';
import { paintPracticeStreakKeys } from '../menu/practice-streak-keys.js';
import { installMenuSuggestion } from '../menu/suggestion.js';
import { mountShutDoors, paintDoor } from '../menu/shut-door.js';
import type { Unlocks } from '../menu/unlocks.js';
import { onlineBuildEnabled } from '../online/config.js';
import { isOnlineDuel } from '../online/duel-runtime.js';
import { hideLobbySurfaces } from '../online/lobby-exit.js';
import { practiceStreaks, practiceStreaksRevealed, syncPracticeStreaks } from '../online/practice-streak-sync.js';
import { requestTrainingTicket, seedPlayerId } from '../online/seed-settle.js';
import { fillTicketShelf } from '../online/ticket-shelf.js';
import type { GlassSurface } from '../player/glass-surface.js';
import { cancelStarterRitual } from '../player/starter-ritual.js';
import type { BoardView } from '../ui/board.js';
import { enterSurface, exitSurface, INTERFACE_MOTION, interfaceMotionAllowed, resetSurface, seenAfter } from '../ui/interface-motion.js';
import { refreshBackdropGate } from '../ui/render-gate.js';
import { screenArrival } from '../ui/screen-motion.js';
import type { ScreenName } from '../ui/screen-motion.js';
import { growFromKey, leaveToKey, pressedKey } from '../ui/key-grow.js';
import type { KeyBox } from '../ui/key-grow.js';
import { SCREEN_GROW, growOrigin, growsFrom } from '../ui/screen-grow.js';
import type { Sound } from '../ui/sound.js';
import { $, store } from './shared.js';
import type { CoachProgress, DrawUi } from './shared.js';

export type ScreensHooks = {
  readonly unlocks: Unlocks;
  readonly accountClears: readonly number[] | null;
  readonly blitz: BlitzPractice | null;
  readonly board: BoardView;
  readonly branding: typeof import('../player/branding.js') | null;
  readonly camera: ReturnType<typeof import('../player/camera.js').installCamera> | null;
  readonly campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  readonly campaignResume: () => { level: CampaignLevel; saved: Loaded<CoachProgress>; } | null;
  readonly clearLessonSaveNotice: () => void;
  closingSheet: HTMLElement | null;
  readonly coach: CoachProgress;
  readonly drainInstallInvite: () => void;
  readonly draw: DrawUi;
  readonly fillMenuStatus: () => void;
  readonly glassSurface: GlassSurface | null;
  readonly guidanceOff: () => boolean;
  readonly hideGameOver: () => void;
  readonly hideLessonPlate: () => void;
  readonly lessonActive: () => Lesson | null;
  lessonHoldingScore: boolean;
  readonly onboardingActive: () => boolean;
  readonly onlineResign: (() => void) | null;
  openSheet: HTMLElement | null;
  readonly placeOppSeat: () => void;
  readonly PLATE_SCALE: 0.985;
  readonly prefsSync: { now: () => void } | null;
  pregameHold: boolean;
  readonly randomSeed: () => number;
  readonly render: () => void;
  readonly renderCampaignScreen: () => void;
  readonly renderHistory: () => void;
  readonly resetLessonRepeat: () => void;
  route: ScreenName | null;
  readonly saveSettings: () => boolean;
  readonly session: Session | null;
  readonly setPaused: (on: boolean) => void;
  settings: Settings;
  sheetExit: number;
  sheetOpener: HTMLElement | null;
  readonly sheetReturns: { to: string; focus: HTMLElement | null }[];
  shownScreen: 'menu' | 'levels' | 'campaign' | 'game' | null;
  readonly showTip: (id: FirstTip) => void;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  startGameGeneration: number;
  readonly syncSettingsForm: () => void;
  readonly syncTurnRim: () => void;
  readonly syncTutorialGate: () => void;
  tutorialDisplayKey: string;
  readonly updateFuta04Help: () => void;
};

export function mountScreens(app: ScreensHooks) {
  const {
    board, branding, campaignResume, clearLessonSaveNotice, drainInstallInvite, fillMenuStatus,
    guidanceOff, hideGameOver, hideLessonPlate, lessonActive, onboardingActive, placeOppSeat,
    PLATE_SCALE, randomSeed, render, renderCampaignScreen, renderHistory, resetLessonRepeat,
    saveSettings, setPaused, sheetReturns, showTip, sound, startGame, syncSettingsForm, syncTurnRim,
    syncTutorialGate, updateFuta04Help,
  } = app;

  mountShutDoors(document, () => { sound.unlock(); sound.illegal(); }, () => !app.settings.reduceMotion);

  const TRAINING_REWARD_TICKET_KEY = 'severgrow.seeds.training-ticket.v1';
  /** The head of each full screen: the row that lands one short beat after the screen's body. */
  const SCREEN_HEAD: Record<'menu' | 'levels' | 'campaign', string> = {
    menu: '.menu-stack',
    levels: '.levels-head',
    campaign: '.levels-head',
  };

  /**
   * Arrive a whole screen on the shared beat: the body travels, then its own head follows one stagger
   * later (owner, 2026-11-02: "if we have existing ones make them more visible and smooth"). Both
   * calls are the SAME primitives a sheet uses; the direction is the only new decision
   * (`ui/screen-motion.ts`). Nothing here delays input — an arriving screen is tappable on its first
   * frame, and the head's delay is pure paint.
   */
  function arriveScreen(el: HTMLElement, head: Element | null, from: ScreenName | null, to: ScreenName, grow = false): void {
    const arrival = screenArrival(from, to, !interfaceMotionAllowed());
    if (head instanceof HTMLElement) {
      if (arrival.duration > 0) {
        resetSurface(head);
        enterSurface(head, { travel: arrival.head, delay: arrival.stagger, duration: arrival.duration });
      } else resetSurface(head);
    }
    // A screen opened from a key the player can see grows out of that key (`ui/screen-grow.ts`):
    // no travel, the key's centre as the origin (set by the caller), the same beat and curve.
    if (grow && arrival.duration > 0) enterSurface(el, { travel: 0, scale: SCREEN_GROW, duration: arrival.duration });
    else enterSurface(el, { travel: arrival.travel, duration: arrival.duration });
  }

  /**
   * The PLAY submenu (product menu only). It is not one of the four screens: it is a doorway that
   * replaces the menu, exactly as the online hub does. Opening anything else closes it.
   */
  function closePlayMenu(animated = false) {
    const menu = $('play-menu');
    const head = menu.querySelector<HTMLElement>(SCREEN_HEAD.levels);
    if (head) resetSurface(head);
    if (menu.hidden) {
      syncBrandMark();
      return;
    }
    if (!animated) {
      menu.hidden = true;
      resetSurface(menu);
      delete menu.dataset.grow;
      menu.style.removeProperty('transform-origin');
      syncBrandMark();
      return;
    }
    // The way back out of PLAY is the menu's arrival seen from behind. A doorway that grew out of
    // the PLAY key folds back into it (the origin is still the key's centre); one that rose leaves
    // downward while the menu rises under it. Either way the pair reads as one move, not two.
    const grown = menu.dataset.grow === '1';
    delete menu.dataset.grow;
    const onDone = () => { menu.hidden = true; menu.style.removeProperty('transform-origin'); };
    exitSurface(menu, grown ? { travel: 0, scale: SCREEN_GROW, onDone } : { travel: 6, scale: 0.99, onDone });
    syncBrandMark();
  }
  function openPlayMenu() {
    const menu = $('play-menu');
    // Read the PLAY key before any write (one layout read in the press, never a forced one). The
    // doorway grows out of it only when the player could see it: from the menu, not a deep link.
    const key = document.getElementById('menu-play');
    const box = key && !$('menu').hidden ? key.getBoundingClientRect() : null;
    const grow = growsFrom(box);
    if (grow) {
      menu.style.transformOrigin = growOrigin(box);
      menu.dataset.grow = '1';
    } else {
      menu.style.removeProperty('transform-origin');
      delete menu.dataset.grow;
    }
    menu.hidden = false;
    $('menu').hidden = true;
    resetSurface($('menu'));
    arriveScreen(menu, menu.querySelector(SCREEN_HEAD.levels), 'menu', 'play', grow);
    // The menu is still the screen underneath the submenu. Keeping that fact (rather than nulling
    // it) lets a redundant late boot `showScreen('menu')` leave the player's open submenu alone.
    app.shownScreen = 'menu';
    app.route = 'play';
    syncBrandMark();
    window.dispatchEvent(new CustomEvent('futasaku:screen', { detail: 'play-menu' }));
  }
  /**
   * One leader per screen (owner direction, 2026-10-15): the ONE action that carries the cream fill,
   * everything else the quiet ghost contour. No third button treatment exists on these screens.
   */
  function setLead(btn: HTMLElement, lead: boolean) {
    btn.classList.toggle('primary', lead);
    btn.classList.toggle('ghost', !lead);
  }
  /**
   * The saved-game resume — "Continue", or the campaign's "Resume". On the LEGACY channels it is the
   * main menu's way back into a saved match and is recomputed EVERY time the menu is shown, outside
   * the "the screen did not change" guard, so a fresh boot, reload and submenu return all agree with
   * storage. On the PRODUCT channels (owner decision, 2026-10-19) the main menu has NO resume at all:
   * the player enters the level and is asked there. Returns whether the button is shown, for the rest
   * of the menu's own layout.
   */
  function syncMenuResume(): boolean {
    const saved = decodeSave<CoachProgress>(store.get(SAVE_KEY));
    const campaignCanContinue = FEATURES.campaign && !!campaignResume();
    const resumeCampaign = campaignCanContinue && parseLastMode(store.get(LAST_MODE_KEY)) === 'campaign';
    const resumeClassic = !!saved && saved.state.phase !== 'GAME_OVER' && !resumeCampaign;
    const canContinue = resumeCampaign || resumeClassic;
    // Owner decision (2026-10-19): NO continue/resume button on the product main menu. A saved match
    // is offered when the player enters its level from PLAY (see askCampaignStart), never here.
    const showContinue = canContinue && !FEATURES.campaign;
    const btn = $('menu-continue');
    btn.hidden = !showContinue;
    btn.classList.remove('version-btn');
    const continueLabel = resumeCampaign ? CAMPAIGN.resume : resumeClassic && saved!.coach?.tutorial ? 'Continue tutorial' : 'Continue';
    btn.textContent = continueLabel;
    btn.setAttribute('aria-label', continueLabel);
    return showContinue;
  }
  /**
   * THE CAMPAIGN'S SUGGESTION (menu/suggestion.ts). Built once at module scope — the same place the
   * press primitive and the hand's breath are installed — so every later menu pass is one pure read
   * and one class toggle, with no listener, timer or storage of its own.
   */
  const menuSuggestion = installMenuSuggestion();
  /** One light on the menu: the Planet's key has it from the win that opened it until it is opened once, then PLAY again. */
  const planetLight = (): void => {
    const world = $('menu-world'), fresh = !world.hidden && app.unlocks.freshPlanet();
    if (fresh) $('menu-play').classList.remove('suggest');
    else if (world.classList.contains('suggest')) menuSuggestion.paint(app.campaignProgress, app.accountClears);
    world.classList.toggle('suggest', fresh);
  };
  $('menu-world').addEventListener('click', () => { app.unlocks.planetOpened(); planetLight(); });
  /**
   * Every control of the product menu that depends only on compile-time channel flags, the saved-game
   * storage and `src/strings.ts` — never the network. Extracted from `showScreen` so boot can lay the
   * menu out in its SYNCHRONOUS prefix (before the first `await`): a first-time tester then sees a way
   * to play with the first paint, not after the async player mounts. SIGN IN is painted here too, from
   * what the device already knows (owner, 2026-10-22: it used to arrive up to a second after the other
   * keys); the accounts module re-checks Google in the background and owns the key once it mounts.
   * `canContinue` is the saved-game resume decision (see `syncMenuResume`), passed in so the caller
   * keeps recomputing it on every menu show.
   */
  function layoutMenu(canContinue: boolean) {
    // ---- the product menu (owner direction, 2026-10-15, option 'split') ----
    // On the product channels the menu is EXACTLY PLAY, TERRITORY and SETTINGS (owner decision,
    // 2026-10-19). PLAY is its single leading action. SIGN IN, Continue and Tutorial are not part of
    // it; the legacy channels keep the flat menu they are used to.
    const online = onlineBuildEnabled();
    $('menu-play').hidden = !FEATURES.campaign;
    // The key's word goes into its own node, so the suggestion's halo and the key's own label can
    // never be wiped by a layout pass.
    $('menu-play-label').textContent = MENU.play;
    $('menu-play').setAttribute('aria-label', MENU.play);
    $('play-title').textContent = MENU.playTitle;
    // The bottom row is a GROUP (owner brief, 2026-10-21): SIGN IN (or the player's name) on the left,
    // Settings on the right. Its spoken name comes from the one strings module.
    $('menu-foot').setAttribute('aria-label', MENU.footerLabel);
    paintEarlyAccountKey($('menu-login') as HTMLButtonElement, accountsConfiguredInThisBuild());
    paintBetaLine(document.getElementById('menu-beta'));
    void paintBuildTag(document.getElementById('menu-beta'));
    // The account key's words are owned by the accounts module, not by this layout pass: a signed-out
    // guest sees MENU.login, a signed-in player sees their NAME, and both are the SAME key (one entry,
    // one flow, one place). Writing MENU.login here would stomp the name on every return to the menu.
    // The label of the Territory entry is its own node (owner brief, 2026-10-20): the entry also
    // carries the player's Seeds and tile counts, painted by web/src/online/lobby-ui.ts from ONE
    // menu-show read. Writing the button's textContent here would wipe both read-outs, so this pass
    // writes the label.
    $('menu-world-label').textContent = MENU.world;
    $('menu-world').setAttribute('aria-label', MENU.world);
    // THE PLANET (/test/ only): the same entry under its staging name, written into the same node.
    if (FEATURES.planet) {
      $('menu-world-label').textContent = PLANET.title;
      $('menu-world').setAttribute('aria-label', PLANET.menu);
    }
    // The world map is a TOP-LEVEL entry of this menu, never one of PLAY's children. It appears
    // only when the build has an online endpoint to read the map from.
    $('menu-world').hidden = !(FEATURES.campaign && online && app.unlocks.open('planet'));
    if (FEATURES.campaign) {
      setLead($('menu-play'), true);
      setLead($('menu-continue'), false);
      setLead($('menu-world'), false);
      // Inside PLAY exactly one entry leads: LEVEL <n>, the campaign (owner, 2026-10-22). Play online
      // and Practice match are the next tier down and the back control is the quietest of all.
      const cmp = $('menu-campaign');
      cmp.hidden = false;
      // The entry and the press now come from ONE decision (campaignEntry), so the label can no longer
      // disagree with what opens. With every built level complete there is no next level to name, so
      // the entry opens the chapter list instead of claiming LEVEL <n>.
      const entry = campaignEntry(app.campaignProgress, campaignResume()?.level ?? null);
      // The caption UNDER the LEVEL <n> entry in the PLAY submenu (owner review, 2026-10-23). It used
      // to sit on the main menu as "CAMPAIGN — LEVEL 1", which read as a mode of its own competing with
      // PLAY. The entry already says the level number, so this line says what the entry cannot: how far
      // through that level's chapter the player is. It is painted from the SAME `entry` decision, so it
      // can never describe a different level from the one the entry opens; when the entry opens the
      // chapter list instead there is no level to describe, so the line stands down rather than being
      // invented. Read-only, out of the tab order, and silent (aria-live=off in the markup).
      const target = entry.kind === 'list' ? null : entry.kind === 'ask' ? entry.next : entry.level;
      // Owner direction (2026-10-23): the caption counts the ten LESSON levels (1-10 are the
      // tutorial), not the campaign chapter - "lessons" is only true of those. It is shown only while
      // the entry still opens a lesson; once all ten are won the entry opens level 11, which is not a
      // lesson, so the line retires itself rather than sitting there as permanent "10 of 10"
      // furniture describing a word that no longer applies.
      const readout = $('play-readout');
      const lessons = teachingLessons();
      const lessonsDone = lessons.filter((l) => app.campaignProgress.completed.includes(`c1-${String(l.level).padStart(2, '0')}`)).length;
      const lessonsTotal = lessons.length;
      const stillTeaching = !!target && lessonsDone < lessonsTotal && lessons.some((l) => l.level === target.number);
      // What a later level opens is never announced: a mode simply appears (owner, 2026-12-27).
      readout.textContent = stillTeaching ? CAMPAIGN.lessonsCompleted(lessonsDone, lessonsTotal) : '';
      readout.hidden = readout.textContent === '';
      // THE CAMPAIGN'S SUGGESTION (owner, 2026-11-02): the slight cream halo on PLAY and on the LEVEL
      // key, painted from the SAME record this pass already reads, unioned with any ACCOUNT answer
      // already on the device. One pure read and two class toggles; it retires itself the moment c1-10
      // is cleared in either source. No lamps, no count, no animation.
      menuSuggestion.paint(app.campaignProgress, app.accountClears);
      planetLight();
      if (entry.kind === 'list') {
        cmp.textContent = MENU.levels;
        cmp.setAttribute('aria-label', MENU.levelsAria);
      } else {
        const current = entry.kind === 'ask' ? entry.next.number : entry.level.number;
        cmp.textContent = MENU.level(current);
        cmp.setAttribute('aria-label', MENU.levelAria(current));
      }
      paintDoor($('menu-online'), online && app.unlocks.open('online'), online ? app.unlocks.shut('online') : null);
      paintDoor($('menu-new'), app.unlocks.open('practice'), app.unlocks.shut('practice'));
      // Modes open as you play (menu/unlocks.ts): a mode that is not open yet is not there at all.
      const faceDown = document.getElementById('menu-face-down');
      if (faceDown) {
        faceDown.hidden = !app.unlocks.open('face-down');
        faceDown.classList.toggle('suggest', app.unlocks.freshFaceDown());
      }
      const ranked = document.getElementById('menu-ranked');
      if (ranked) ranked.hidden = !online || !app.unlocks.open('ranked');
      const experimental = document.getElementById('menu-experimental');
      if (experimental) experimental.hidden = !app.unlocks.open('face-down');
      // LEVEL <n> carries the cream fill inside PLAY (owner, 2026-10-22: "highlight 'level n'
      // instead" of Play online); Play online is a quiet ghost key like Practice match.
      setLead($('menu-online'), false);
      setLead(cmp, true);
      // There is deliberately NO "Levels" entry (owner, 2026-10-16): the player does not get access to
      // the whole list. LEVEL <n> above starts the next level they have NOT completed, and that is the
      // only way in. The list still renders; the finish card's "Back to campaign" is where the campaign
      // hands off to it once no next level is left.
      $('menu-new').textContent = MENU.training;
      $('menu-new').setAttribute('aria-label', `${MENU.training}. Play against the computer.`);
      setLead($('menu-new'), false);
      $('levels-heading').textContent = MENU.trainingTitle;
    } else {
      // Every other channel keeps the flat menu it is used to: one "Play offline" that opens the
      // picker, and no submenu at all. Untouched, so their own suites need no change.
      $('menu-campaign').hidden = true;
      $('play-readout').hidden = true;
      $('menu-new').hidden = false;
      $('menu-new').textContent = 'Play offline';
      $('menu-new').setAttribute('aria-label', 'Play offline');
      $('menu-new').classList.toggle('primary', !canContinue);
      $('menu-new').classList.toggle('ghost', canContinue);
      $('levels-heading').textContent = 'Choose difficulty';
    }
    $('menu-tutorial').classList.remove('primary');
    $('menu-tutorial').classList.add('ghost');
    // The Tutorial is HIDDEN on the product channels (owner, 2026-10-19): levels 1-10 ARE the tutorial
    // now, so a second guided run in the menu would teach the same thing twice and confuse the order.
    // The code path is kept intact and the entry still exists on non-campaign channels, so the old
    // guided run can come back by flipping this one line.
    $('menu-tutorial').hidden = FEATURES.campaign;
    // Continue is HIDDEN on the product channels (owner decision, 2026-10-19): there is NO resume on
    // the main menu. The player enters the level from PLAY and is asked there (askCampaignStart).
    // Hidden, not deleted, so the legacy channels keep their Continue; `[hidden]` is display:none,
    // so it leaves no gap in the button column.
    $('menu-continue').hidden = FEATURES.campaign || !canContinue;
    // Rename the one tutorial entry from src/strings.ts (single source).
    $('menu-tutorial').textContent = HELP.tutorial;
    $('menu-tutorial').setAttribute('aria-label', HELP.tutorial);
    // Laid out: every key is now in its final state, so the column may show (style.css).
    $('menu').dataset.laidOut = '1';
  }
  /** The board's rise (`v075-board-rise`, polish-075.css): twice `--dur-consequence`. */
  const BOARD_RISE_MS = 528;
  function showScreen(name: 'menu' | 'levels' | 'campaign' | 'game') {
    // Any screen that is not the match itself means the ritual's moment is over. This is the last
    // safety net for a navigation route that bypasses teardown or beginSession.
    if (name !== 'game') {
      cancelStarterRitual();
      // Invalidate a startGame still waiting on the ritual, so it cannot paint into the next screen.
      app.startGameGeneration++;
      app.pregameHold = false;
    }
    const same = app.shownScreen === name;
    // The doorways (PLAY, the online hub) sit on top of the menu without it changing, so `shownScreen`
    // cannot say where the player actually is. `route` can: it is what the next move measures its
    // direction against (owner, 2026-11-02: a forward move and a back move must read differently).
    const leavingPlay = app.route === 'play' && name === 'menu' && !$('play-menu').hidden;
    // A redundant call to show the menu must not tear down the submenu the player has just opened.
    // (Boot finishes after async mounts and used to reset the screen here; the back key closes it.)
    if (same && name === 'menu' && !$('play-menu').hidden && !leavingPlay) return;
    const from = app.route ?? app.shownScreen;
    app.shownScreen = name;
    app.route = name;
    closePlayMenu(name === 'menu');
    $('menu').hidden = name !== 'menu';
    $('levels').hidden = name !== 'levels';
    $('campaign').hidden = name !== 'campaign';
    $('game').hidden = name !== 'game';
    if (name === 'game' && !same) app.settings = { ...app.settings, handSort: 'number' };
    if (name === 'game' && !same) seenAfter(document.getElementById('board-wrap'), BOARD_RISE_MS);
    // EXPERIMENTAL Blitz: leaving the board takes its draining ring and vignette with it, and a
    // clock that was running must not end a match nobody is looking at.
    if (name !== 'game') app.blitz?.sync();
    if (name !== 'menu') clearLessonSaveNotice();
    // A full-screen change gets the same arrival as a surface, EXCEPT the game: the board is the live
    // object and must never slide or fade under the player's finger. A forward move rises from below,
    // the way back drops from above, and the screen's own head lands one short beat later. Hiding a
    // screen resets its surface animation (and its head's), so nothing can finish on a screen the
    // player has already left.
    for (const [id, key] of [['menu', 'menu'], ['levels', 'levels'], ['campaign', 'campaign']] as const) {
      const el = $(id);
      const head = el.querySelector<HTMLElement>(SCREEN_HEAD[key]);
      if (name === key) arriveScreen(el, head, from, key);
      else {
        resetSurface(el);
        if (head) resetSurface(head);
      }
    }
    // The plate is fixed to the viewport (not inside #game), so leaving the board must take it too.
    if (name !== 'game') {
      resetLessonRepeat();
      hideLessonPlate();
    }
    // EVERY lobby screen leaves with any screen change, the Territory map included (owner report,
    // 2026-10-28: accepting a challenge left the map painted over the duel). This is the safety net:
    // it knows the same one list the lobby uses, so no entry point — present or future — can leave a
    // lobby screen stacked on the board. The visible screen's own exit beat is started by
    // `leaveForMatch()` before this runs, and `hideLobbySurfaces` lets a closing screen finish it.
    hideLobbySurfaces();
    window.dispatchEvent(new CustomEvent('futasaku:screen', { detail: name }));
    if (name === 'levels') {
      renderLevelGrid();
    }
    if (name === 'campaign') {
      renderCampaignScreen();
    }
    if (name === 'menu') {
      // The resume is recomputed on EVERY menu show — outside the `!same` guard below — so a fresh
      // boot, a reload or a return from a submenu can never leave the player without their way back
      // into a saved match (see syncMenuResume).
      const canContinue = syncMenuResume();
      if (!same) {
        // ---- the menu's own layout: re-rendered only when the screen actually changed ----
        layoutMenu(canContinue);
      }
    }
    hideGameOver();
    render();
    // The seat anchor is placed whenever the map band becomes visible; from then on only a layout
    // or resize moves it (`applyLayout` schedules it when its key changes).
    if (name === 'game' && IS_FUTA04) requestAnimationFrame(placeOppSeat);
    if (name === 'menu') {
      drainInstallInvite();
      window.dispatchEvent(new Event('futasaku:menu'));
    }
  }

  function syncTutorialMenuExit() {
    const exitBtn = document.getElementById('gm-exit-tutorial') as HTMLButtonElement | null;
    const resumeBtn = document.getElementById('gm-resume') as HTMLButtonElement | null;
    if (!exitBtn) return;
    const inTutorial = !!app.coach.tutorial;
    exitBtn.hidden = !inTutorial;
    exitBtn.textContent = TUTORIAL.exit;
    if (resumeBtn) {
      resumeBtn.classList.toggle('primary', !inTutorial);
      resumeBtn.classList.toggle('ghost', inTutorial);
    }
  }

  /** The pause menu's Resign belongs to an open online duel only; it is reached with one confirm. */
  function syncResignMenu() {
    const btn = document.getElementById('gm-resign') as HTMLButtonElement | null;
    if (btn) btn.hidden = !(isOnlineDuel() && !!app.onlineResign);
  }

  /**
   * The pause panel's mode word, in the corner plate opposite Settings. It is a read-out, never a
   * control: the title already says "Paused" (or LEVEL n in a campaign match), so this names the
   * KIND of match instead of repeating it.
   */
  function syncMenuMode() {
    const el = document.getElementById('gm-mode');
    if (!el) return;
    // In a campaign the corner names the level itself (the heading no longer does): the player still
    // knows exactly where they are, without a second level title competing with "Paused".
    el.textContent = app.campaignLevel
      ? CAMPAIGN.levelLabel(app.campaignLevel.number)
      : isOnlineDuel() ? PAUSE.duelMode : PAUSE.practiceMode;
    // A duel's clock does not stop because this plate is open. Say so, in one quiet line.
    const clock = document.getElementById('gm-clock-note');
    if (clock) {
      clock.textContent = PAUSE.clockRuns;
      clock.hidden = !isOnlineDuel();
    }
  }

  let lessonChromeOn = false;
  /** Keep #hud-menu crisp/tappable for the whole tutorial (gate + focus dim + free play). */
  function syncTutorialChrome() {
    // Onboarding still borrows the tutorial window, which pads the map. A lesson must not: its words
    // sit in the cockpit, and the board stays the size of a normal match.
    const lessonOn = !!lessonActive() && !guidanceOff();
    const on = !!app.coach.tutorial || onboardingActive();
    document.documentElement.classList.toggle('futa04-tutorial', on);
    document.documentElement.classList.toggle('futa04-lesson', lessonOn);
    if (lessonOn) {
      const root = document.documentElement.style;
      root.removeProperty('--tutorial-pad-top');
      root.removeProperty('--tutorial-pad-bottom');
      root.removeProperty('--tutorial-glass-h');
    }
    if (!lessonOn) hideLessonPlate();
    if (lessonChromeOn && !lessonOn) {
      if (app.lessonHoldingScore) { app.lessonHoldingScore = false; app.smartCockpit?.holdScore?.(false); }
      else app.smartCockpit?.led?.(null);
    }
    lessonChromeOn = lessonOn;
    syncTutorialMenuExit();
  }

  /** Closing (Escape, scrim, Close) returns focus to the control that opened the sheet. */
  function restoreSheetFocus() {
    const target = app.sheetOpener;
    app.sheetOpener = null;
    // A sheet chained on top, or the lesson glass, owns focus now. Only a sheet that is actually
    // painted counts: the install prompt keeps a `.sheet` inside itself while it is hidden.
    const chained = [...document.querySelectorAll<HTMLElement>('.sheet')].some((el) => !el.hidden && !!el.getClientRects().length);
    if (chained || app.glassSurface?.isOpen()) return;
    // A window of another family (Report a problem) opened from this sheet and already holds the keyboard.
    const held = document.activeElement?.closest<HTMLElement>('[aria-modal="true"]');
    if (held && held !== app.closingSheet && held.getClientRects().length && !held.hidden && !held.classList.contains('sheet')) return;
    // The opener may have gone with the screen it lived on (a campaign sheet, a new game): then
    // there is nothing honest to focus and the page keeps whatever focus it has.
    if (target?.isConnected && target.getClientRects().length) target.focus();
  }

  /** The one opener/closer of a sheet. `sheet()` decides where a close RETURNS before calling this. */
  /**
   * THE VEIL (owner, 2026-10-23): on the Futasaku channels, while a sheet (the pause panel, or one it
   * opened) or the finish card is up over a match, the match is blurred and darkened beneath the dark
   * glass (html.game-veiled in style.css). Called wherever either of them opens or closes.
   */
  function syncVeil(veilShowing = false) {
    const inMatch = !$('game').hidden;
    const over = !!app.openSheet || !$('gameover').hidden;
    document.documentElement.classList.toggle('game-veiled', IS_FUTA04 && inMatch && over);
    // THE SAME MOMENT STOPS THE WORK BEHIND IT: a backdrop-filter over a moving layer is recomposited
    // every frame, and the planet's WebGL loop is not reachable from CSS. One call, at the edge only.
    // A sheet being opened (or still fading out) is a veil the gate need not measure (ui/render-gate.ts).
    refreshBackdropGate(document, veilShowing);
    syncBrandMark();
  }

  /**
   * WHICH SURFACE OWNS THE MARK (owner, 2026-10-24: "have nearly every page have the logo somewhere"
   * — but never two on one). Exactly one surface carries it:
   *   - the main menu: the big logo (#logo);
   *   - a match or a submenu (and any sheet opened over either): the crisp corner badge
   *     (#hud-brand), which is app-level and above the veils so pausing can never blur it;
   *   - the finish plate: its own mark (#go-brand), INSIDE the card at its top-left corner (owner
   *     feedback, 2026-11-11: "brand mark goes top-left, like in the game"), so the corner stands
   *     down and the plate never shows two marks;
   *   - the Planet: its own header mark (#online-brand). The other online screens are submenus like
   *     PLAY and Practice, so they wear the corner badge too (2026-12-21).
   * A sheet opened from the MAIN MENU changes nothing: the menu's big logo is still the screen's mark
   * (the sheet only veils it), so the badge does not appear and the screen never shows two.
   */
  function syncBrandMark() {
    if (!branding) return;
    // A surface folding back into its key is already gone: the menu under it has its own big logo.
    const up = (id: string) => { const el = document.getElementById(id); return !!el && !el.hidden && el.dataset.ixState !== 'closing'; };
    const planet = up('online-world-screen');
    const result = !$('gameover').hidden;
    const inMatch = !$('game').hidden;
    const submenu = ['levels', 'play-menu', 'online-hub', 'online-waiting', 'online-join'].some(up);
    branding.setBrandMark(!result && !planet && (inMatch || submenu));
  }
  /**
   * `opener` is where the key that asked for this sheet was (`ui/key-grow.ts`): the sheet grows out
   * of it. Null when no key did (the Escape key, a return to the sheet below): it rises as before.
   */
  function openSheetNow(id: string | null, wasOpen: boolean, opener: KeyBox | null = pressedKey()) {
    if (id && app.glassSurface?.isOpen()) {
      app.glassSurface.hide();
      $('futa04-help-button').setAttribute('aria-expanded','false');
    }
    // Remember the opener once per chain: opening Settings from the pause menu must still give the
    // keyboard back to the control that opened the pause menu, not to a button the sheet replaced.
    if (id && !wasOpen && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      app.sheetOpener = document.activeElement;
    }
    const previous = app.openSheet;
    const next = id ? $(id) : null;
    app.openSheet = next;
    // A DIFFERENT sheet replaces the old one: hide it at once (a fading ghost over the new surface
    // would be a second, false surface). Only a real close gets the exit choreography.
    if (next && previous && previous !== next) {
      resetSurface(previous);
      previous.hidden = true;
    }
    // the in-game menu pauses the game; How to play and Settings opened from it keep it paused
    if (id === 'sheet-menu') {
      setPaused(true);
      syncTutorialMenuExit();
      syncResignMenu();
      syncMenuMode();
      if (FEATURES.slimHeader) fillMenuStatus();
    }
    else if (id === null) setPaused(false);
    // The sheet opening, or the one closing (it fades out first), covers the screen this frame.
    syncVeil(!!next || (wasOpen && !!previous));
    if (next) {
      // A sheet now covers the board: any finger that was on it has stopped meaning anything there
      // (and on the iPhone its lift may never reach the board): release the map, the tile press and
      // the painting stroke, so nothing is left half-pressed when the sheet closes.
      app.camera?.release();
      board.releasePress();
      if (app.draw.ptr) app.draw.ptr = null;
      app.sheetExit++; // any pending close is now stale
      if (app.closingSheet && app.closingSheet !== next) {
        resetSurface(app.closingSheet);
        app.closingSheet.hidden = true;
        app.closingSheet = null;
      }
      app.closingSheet = null;
      $('scrim').hidden = false;
      next.hidden = false;
      if (id === 'sheet-settings') { syncSettingsForm(); app.prefsSync?.now(); }
      if (id === 'sheet-history') renderHistory();
      if (id === 'sheet-howto') renderHowTo();
      // The backdrop only changes density; it never travels. The surface becomes present.
      enterSurface($('scrim'), { travel: 0, scale: 1, duration: 150 });
      // A PLATE (owner, 2026-10-26: "we worked on animations of opening menus ... not the
      // settings/paused menu — did we do anything there at all?"). It did animate, and it animates on
      // every sheet — but the shared open curve (`easeOpen`, cubic-bezier(0.22,1,0.36,1)) is so
      // front-loaded that ~87% of the movement lands in the first ~50ms: about three frames. On a
      // compact card like Match Intel that still reads as a breath. On a full-height plate the centre
      // of the panel barely moves and it covers the very backdrop you would compare it against, so the
      // eye catches only the fade and the plate looks like it was simply there.
      // The cure stays inside the one vocabulary (open ≤ 320ms, travel ≤ 16px, scale ≥ 95%): a plate
      // takes the STRONGEST arrival the tokens allow, so its edges move ~10px a side and the size
      // change is a clear 1.5% — and, since 2026-11-02, its own head follows one short beat later, so
      // the eye has a second, ordered event to read instead of one diffuse fade.
      const plate = !next.classList.contains('confirm-sheet');
      // Opened from a key the player can see, it grows out of that key; otherwise the plate's rise.
      if (!growFromKey(next, opener)) enterSurface(next, plate ? { travel: INTERFACE_MOTION.screen, scale: PLATE_SCALE } : {});
      const sheetHead = next.querySelector<HTMLElement>('.sheet-head');
      if (plate && sheetHead) {
        resetSurface(sheetHead);
        enterSurface(sheetHead, { travel: INTERFACE_MOTION.travel, delay: INTERFACE_MOTION.stagger });
      } else if (sheetHead) resetSurface(sheetHead);
      next.querySelector<HTMLElement>('[data-close], button:not([hidden])')?.focus();
    } else if (wasOpen) {
      // CLOSING. Pause is released NOW (the game resumes and an online clock is never "frozen" by a
      // fading panel); the plate simply takes 150ms to leave. The node stays inert and untappable
      // while it fades, then hidden, and focus returns to the control that opened the chain.
      const token = ++app.sheetExit;
      const closing = previous;
      app.closingSheet = closing;
      const scrim = $('scrim');
      const finishClose = () => {
        // A stale close must not touch a surface the player has already reopened. (A different
        // surface replacing it is handled at the OPEN path, which resets and hides the old node.)
        if (token !== app.sheetExit) return;
        if (closing) closing.hidden = true;
        if (app.closingSheet === closing) app.closingSheet = null;
        scrim.hidden = true;
        restoreSheetFocus();
      };
      // A sheet that grew out of its key folds back into it; one that rose sinks as it always has.
      const leave = closing ? leaveToKey(closing, { travel: Math.round(INTERFACE_MOTION.travel * 1.5), scale: 0.99, onDone: finishClose }) : null;
      const leaveScrim = exitSurface(scrim, { travel: 0, scale: 1, onDone: () => undefined });
      // With motion off the surface calls back at once. A scrim that cannot animate only loses its
      // own fade; it must never shorten the surface's exit.
      if (!leave) finishClose();
      else if (!leaveScrim) scrim.hidden = true;
    } else {
      $('scrim').hidden = true;
    }
    if (IS_FUTA04) {
      document.documentElement.classList.toggle('futa04-information-blocked', !!app.openSheet);
      updateFuta04Help();
    }
    if (app.coach.tutorial) {
      syncTutorialGate();
      // Opening a sheet hides the glass; closing restores the current lesson window.
      if (!app.openSheet) {
        app.tutorialDisplayKey = '';
        render();
      }
    }
    // A sheet covers (or uncovers) the board, and a pause is released on close: the rim's own answer
    // changes here, so repaint it without waiting for some other render.
    syncTurnRim();
  }

  /**
   * Show `id` (null closes), returning a chained sheet to its opener first. The rule at the door:
   * while something is open and a DIFFERENT sheet is asked for, remember the one below and the
   * control that asked for the next one; on close, land back on it and restore that control's focus.
   */
  function sheet(id: string | null) {
    if (id === null && app.openSheet && sheetReturns.length > 0) {
      const back = sheetReturns.pop()!;
      openSheetNow(back.to, true, null); // the way back: the sheet below was not opened by this press
      // The opener may have been removed with the screen that held it; focus only a painted control.
      if (back.focus?.isConnected && back.focus.getClientRects().length) back.focus.focus();
      return;
    }
    if (!app.openSheet) sheetReturns.length = 0;
    if (id && app.openSheet && app.openSheet.id !== id) {
      sheetReturns.push({
        to: app.openSheet.id,
        focus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      });
    }
    openSheetNow(id, !!app.openSheet);
    if (!id && app.route === 'menu') drainInstallInvite();
  }

  /** Close the WHOLE chain (a chained confirmation must not hand back to the pause plate when the
   *  action it confirmed is about to replace the screen). Focus is left to the new screen. */
  function closeAllSheets(): void {
    sheetReturns.length = 0;
    app.sheetOpener = null;
    openSheetNow(null, !!app.openSheet);
  }

  /** Legacy channels (no glass surface) still show the reference in the old sheet. */
  function renderHowTo() {
    $('howto-body').innerHTML = sayHtml(howToReferenceHtml(app.session?.state.config, CHANNEL !== 'futa05'));
  }

  /** New matches choose one of five named tiers; the tier's map and bot level go in with the match. */
  document.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tip]');
    if (t && (t.dataset.tip === 'fruit' || t.dataset.tip === 'strengthen' || (IS_FUTA04 && t.dataset.tip === 'draw'))) showTip(t.dataset.tip);
  });

  /**
   * The pending one-game carry-over (a win steps the tier's next game up, a loss steps it down). It
   * lives in the browser, is read by the ONE tier that earned it, and is cleared the moment that
   * tier's next game starts. Restored from `d282dfd` and pointed at the three TRAINING tiers.
   */
  const readDifficultyStep = () => parseDifficultyStep(store.get(DIFFICULTY_STEP_KEY));
  /** Records the level a finished game earned, or clears THIS tier's pending step when it earned none. */
  const writeDifficultyStep = (id: DifficultyId, level: Level | null) => {
    if (level !== null) store.set(DIFFICULTY_STEP_KEY, JSON.stringify({ id, level }));
    else if (readDifficultyStep()?.id === id) store.remove(DIFFICULTY_STEP_KEY);
  };

  /** The level a tier's next game plays (its carry-over step, else the tier's own level). */
  const tierLevelOf = (tier: (typeof DIFFICULTIES)[number]): number =>
    stepLevelFor(readDifficultyStep(), tier.id as DifficultyId) ?? tier.level;

  /** Keep one ready Training ticket per Practice tier (online/ticket-shelf.ts). Silent, never blocks. */
  function refillTicketShelf(): void {
    if (!onlineBuildEnabled() || IS_TEST) return;
    void fillTicketShelf(
      store,
      seedPlayerId(),
      DIFFICULTIES.map((tier) => ({ tier: tier.id, tierLevel: tierLevelOf(tier) })),
      (tierLevel) => opponentFor(tierLevel as Level, randomSeed()),
      (botLevel) => requestTrainingTicket(botLevel),
    ).catch(() => undefined);
  }

  /**
   * THE TAP'S TICKET IS FETCHED LONG BEFORE THE TAP (owner, 2026-11-15: "find a way for it to be
   * instant ... its just offline practice match, shouldnt me loading long").
   *
   * A practice win is only payable if the match was dealt from a ticket's seed — the server replays the
   * proof from `ticket.seed` (server/src/seeds/service.ts, `verifyTrainingProof`) — so the ticket has to
   * be in hand before the deal, which is why the start used to sit on the guest mint and the ticket.
   * None of that has to happen at the tap: the picker already fetches every tier when it opens, and this
   * fetches the tier the player is on as soon as the app is up, so the whole menu session is spent
   * getting it ready. The shelf is a cache, not a spend: a ticket already held is never re-requested and
   * expires in seven days, so a boot on which nothing changed costs no request at all.
   */
  function warmTicketShelfAtBoot(): void {
    if (!onlineBuildEnabled() || IS_TEST) return;
    const selected = store.get('severgrow.difficulty') ?? defaultDifficultyForLevel(app.settings.level);
    const tier = DIFFICULTIES.find((t) => t.id === selected) ?? DIFFICULTIES[0]!;
    void fillTicketShelf(
      store,
      seedPlayerId(),
      [{ tier: tier.id, tierLevel: tierLevelOf(tier) }],
      (tierLevel) => opponentFor(tierLevel as Level, randomSeed()),
      (botLevel) => requestTrainingTicket(botLevel),
    ).catch(() => undefined);
  }

  function renderLevelGrid() {
    // The Practice menu is open: get each tier's ticket ready before the tap.
    refillTicketShelf();
    const grid = $('level-grid');
    grid.replaceChildren(
      ...DIFFICULTIES.map((tier) => {
        const b = document.createElement('button');
        b.type = 'button';
        const selected = store.get('severgrow.difficulty') ?? defaultDifficultyForLevel(app.settings.level);
        b.className = `btn big level-tile difficulty-tile${selected === tier.id ? ' primary on' : ' ghost'}`;
        b.dataset.difficulty = tier.id;
        // Visible label is CAPS via CSS; keep the spoken name title-case.
        const spoken = tier.label.charAt(0) + tier.label.slice(1).toLowerCase();
        b.setAttribute('aria-label', `${spoken}. Play a practice match against the computer at this difficulty.`);
        b.textContent = tier.label;
        b.addEventListener('click', () => {
          sound.unlock();
          const seed = randomSeed();
          // The carry-over is spent here: this game plays it, the next one is back to the tier's own
          // level unless a finished game moves it again. A step earned by ANOTHER tier stays put.
          const pending = readDifficultyStep();
          const level = stepLevelFor(pending, tier.id as DifficultyId) ?? tier.level;
          if (pending?.id === tier.id) writeDifficultyStep(tier.id as DifficultyId, null);
          store.set('severgrow.difficulty', tier.id);
          app.settings = { ...app.settings, level };
          saveSettings();
          startGame(seed, level, null, null, tier.id as DifficultyId);
        });
        return b;
      }),
    );
    // EXPERIMENTAL Blitz (/test/ only): the fourth Practice tier, appended OUTSIDE DIFFICULTIES so the
    // three training tiers and the menu pinned by their tests are untouched. Off everywhere else.
    app.blitz?.appendTile(grid);
    // PRACTICE STREAKS (owner, 2026-11-18): each key's current and best streak, then the account's own
    // numbers (another device's games) the moment they arrive.
    if (FEATURES.practiceStreaks) {
      paintPracticeStreakKeys(grid, practiceStreaks().view(), { revealed: practiceStreaksRevealed() });
      void syncPracticeStreaks();
    }
  }
  // The keys repaint whenever a streak changes (a finished game, the account's answer), in place.
  if (FEATURES.practiceStreaks) practiceStreaks().onChange(() => {
    const grid = document.getElementById('level-grid');
    if (grid?.querySelector('.difficulty-tile')) {
      paintPracticeStreakKeys(grid, practiceStreaks().view(), { revealed: practiceStreaksRevealed() });
    }
  });
  return {
    TRAINING_REWARD_TICKET_KEY, closePlayMenu, openPlayMenu, syncMenuResume, layoutMenu, showScreen,
    syncResignMenu, syncTutorialChrome, syncVeil, sheet, closeAllSheets, writeDifficultyStep,
    refillTicketShelf, warmTicketShelfAtBoot, renderLevelGrid, syncBrandMark,
  };
}
