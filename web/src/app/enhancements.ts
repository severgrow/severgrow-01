// The player enhancements (`mountPlayerEnhancements`, awaited once by boot): card art, the player and
// online styles, the thumb layout and step guidance, the camera, the test copy's fonts and Lab,
// Practice Blitz, and the presentation modules (atmosphere, information, glass, help, the turn guide,
// the smart cockpit, the lesson breath). Literal `__CHANNEL__` build guards keep each one out of the
// bundles that must not carry it. Moved out of main.ts unchanged and mounted where it used to run.
// `app` carries main.ts's functions and getters (setters where these write) for its live state;
// nothing here keeps a copy.
import { labelPlayKeys } from './play-keys.js';
import { botSeed } from '../../../src/bots/levels.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import type { Action, RulesConfig, State } from '../../../src/engine/index.js';
import type { BlitzPractice } from '../blitz/practice.js';
import type { Lesson } from '../lessons/lessons.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { heldMoveSign } from '../logic/interaction.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { mountTutorialGate } from '../logic/tutorial-gate.js';
import type { TutorialGate } from '../logic/tutorial-gate.js';
import type { OutcomeLight } from '../player/atmosphere.js';
import type { GlassSurface } from '../player/glass-surface.js';
import { bulbOnRoute } from '../switches.js';
import { askBulb } from '../ui/botClient.js';
import type { FaceDown } from '../face-down/index.js';
import type { BoardView } from '../ui/board.js';
import type { Sound } from '../ui/sound.js';
import { $, HUMAN, store } from './shared.js';
import type { CoachProgress, DrawUi } from './shared.js';

// Literal build guards keep player enhancements out of the legacy bundle.
declare const __CHANNEL__: string;

export type EnhancementsHooks = {
  readonly applyLayout: () => void;
  blitz: BlitzPractice | null;
  readonly blitzMatch: boolean;
  readonly blitzTimeoutTurn: () => void;
  readonly blocking: () => boolean;
  readonly board: BoardView;
  readonly busy: () => boolean;
  camera: ReturnType<typeof import('../player/camera.js').installCamera> | null;
  readonly coach: CoachProgress;
  readonly draw: DrawUi;
  futa04Help: ReturnType<typeof import('../player/help.js').mountHelp> | null;
  glassSurface: GlassSurface | null;
  guideMod: ReturnType<typeof import('../player/guide.js').mountGuide> | null;
  intelState: State | null;
  lab: {
  camera: ReturnType<typeof import('../player/camera.js').installCamera>;
  overrides: () => Partial<RulesConfig>;
  thinking: (on: boolean) => void;
  watchingChanged: (w: { level: number; pause: number } | null) => void;
} | null;
  layoutKey: string;
  readonly lessonActive: () => Lesson | null;
  lessonBreath: ReturnType<typeof import('../player/lesson-breath.js').mountLessonBreath> | null;
  readonly myTurn: () => boolean;
  readonly faceDown: FaceDown | null;
  readonly onboardingActive: () => boolean;
  readonly onTutorialBlocked: () => void;
  outcomeLight: OutcomeLight | null;
  readonly placeLessonPlate: () => void;
  placeTeachingPanel: typeof import('../player/overlay-placement.js').placeTeachingPanel | null;
  readonly pregameHold: boolean;
  readonly randomSeed: () => number;
  readonly render: () => void;
  readonly renderLevelGrid: () => void;
  readonly scheduleBot: () => undefined;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly sheet: (id: string | null) => void;
  smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly startBlitzMatch: (map: CampaignLevel) => Promise<void>;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  thumbMod: { side: (w: number, h: number) => 'right' | 'left' | null; cockpit: () => 'left' | 'right'; tip: (t: string | null, thumbOn: boolean) => void } | null;
  readonly toggleMatchIntel: () => void;
  bulb: import('../bulb/mount.js').Bulb | null;
  readonly bulbMode: () => 'moves' | 'rules' | 'off';
  readonly lessonScreen: () => Promise<import('../first-games/mount.js').FirstGames | null>;
  readonly lessonForBulb: () => { level: number; move: Action | null } | null;
  readonly lessonRepaint: () => void;
  turnGuide: import('../player/turn-guide.js').TurnGuide | null;
  tutorialGate: TutorialGate | null;
  readonly tutorialTapAnywhere: () => void;
  watching: { level: Level; pause: number } | null;
};

export function mountEnhancements(app: EnhancementsHooks) {
  const {
    applyLayout, blitzTimeoutTurn, blocking, board, busy, lessonActive, myTurn,
    onboardingActive, onTutorialBlocked, placeLessonPlate, randomSeed, render, renderLevelGrid,
    scheduleBot, sheet, sound, startBlitzMatch, startGame, toggleMatchIntel, tutorialTapAnywhere,
    bulbMode, lessonScreen, lessonForBulb, lessonRepaint,
  } = app;

  /** Start a download now and await it later: its failure still throws where it is awaited. */
  const soon = <T,>(load: Promise<T>): Promise<T> => { load.catch(() => undefined); return load; };

  async function mountPlayerEnhancements() {
    const loads: Promise<unknown>[] = [];
    // EVERY PART THE PLAYER MOUNTS IS ASKED FOR AT ONCE (performance pass, 2026-12-06). They were
    // fetched in a chain: the teaching panel, then the camera, then the styles, the thumb and the
    // fonts, then (after all of those) the cockpit, the glass and the guides; each link one more round
    // trip on a phone link before the menu's cover could lift. The MOUNTS keep their order below; only
    // the downloads start together (measured in docs/PERFORMANCE-RELIABILITY-2026-11.md).
    const presentation = (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05'))
      ? soon(Promise.all([
        import('../player/atmosphere.js'), import('../player/information.js'), import('../player/cards.js'),
        import('../player/glass-surface.js'), import('../player/help.js'), import('../player/smart-cockpit.js'),
        import('../player/lesson-breath.js'), import('../player/turn-guide.js'),
        bulbOnRoute() ? import('../bulb/mount.js') : null,
      ])) : null;
    const playerParts = (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'test' || __CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05'))
      ? {
        overlay: soon(import('../player/overlay-placement.js')), camera: soon(import('../player/camera.js')),
        playerCss: soon(import('../player/player-css.js')), onlineCss: soon(import('../online/online-css.js')),
        thumb: soon(import('../player/thumb.js')), guide: soon(import('../player/guide.js')),
      } : null;
    const productFonts = (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05'))
      ? soon(import('../player/fonts.js')) : null;
    // Practice Blitz. The channel guard keeps its module out of the futa04 product build entirely.
    const blitzPractice = (typeof __CHANNEL__ !== 'undefined' && __CHANNEL__ === 'futa05') ? soon(import('../blitz/practice.js')) : null;
    // The card styling (no pictures: those wait for the app's ready signal, player/cards.ts).
    if (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05')) {
      void import('../player/cards.js').then((m) => m.mountCards());
    }
    if (playerParts) {
      app.placeTeachingPanel = (await playerParts.overlay).placeTeachingPanel;
      loads.push(playerParts.playerCss.then(async (m) => {
        const style = document.createElement('style'); style.id = 'player-styles'; style.textContent = m.PLAYER_CSS; document.head.append(style);
        const onlineCss = await playerParts.onlineCss;
        if (!document.getElementById('online-styles')) {
          const os = document.createElement('style');
          os.id = 'online-styles';
          os.textContent = onlineCss.ONLINE_CSS;
          document.head.append(os);
        }
        app.layoutKey = ''; applyLayout(); if (app.session) render();
      }));
      loads.push(playerParts.thumb.then((t) => {
        app.thumbMod = t.mountThumb({
          relayout: () => {
            app.layoutKey = '';
            render();
            applyLayout();
          },
          reduceMotion: () => app.settings.reduceMotion,
        });
        app.layoutKey = '';
        applyLayout();
        if (app.session) render();
        // the step guidance (its setting sits under the phone layout rows)
        return playerParts.guide.then((g) => {
          app.guideMod = g.mountGuide({ reduceMotion: () => app.settings.reduceMotion });
          if (app.session) render();
        });
      }));
      app.camera = (await playerParts.camera).installCamera(board.svg, $('board-wrap'), {
        reduceMotion: () => app.settings.reduceMotion,
        changed: () => { app.smartCockpit?.sync(); if (lessonActive()) placeLessonPlate(); },
      });
    }
    if (typeof __CHANNEL__ !== 'undefined' && __CHANNEL__ === 'test') {
      loads.push(import('../player/fonts.js').then((f) => f.applyFont()));
      loads.push(import('../lab-mode/panel.js').then((m) => {
        app.lab = m.mountLab({
          sheet,
          play: (_o, level) => startGame(randomSeed(), level as Level),
          watch: (level, green, pause) => startGame(randomSeed(), level as Level, { level: green as Level, pause }),
          setWatch: (w) => {
            app.watching = w ? { level: w.level as Level, pause: w.pause } : null;
            document.body.classList.toggle('lab-watching', !!app.watching);
            render();
            scheduleBot();
          },
          board: board.svg,
          boardWrap: $('board-wrap'),
          camera: app.camera,
        });
      }));
    }

    if (productFonts) loads.push(productFonts.then((f) => f.applyFont('new')));

    if (blitzPractice) {
      loads.push(blitzPractice.then((m) => {
        app.blitz = m.mountBlitzPractice({
          store,
          randomSeed,
          startMatch: (map) => { void startBlitzMatch(map); },
          unlock: () => sound.unlock(),
          state: () => app.session?.state ?? null,
          isMatch: () => app.blitzMatch,
          busy: () => busy(),
          hold: () => app.pregameHold,
          homeKey: () => board.rootKey(HUMAN),
          reduceMotion: () => app.settings.reduceMotion,
          opponentShowing: () => blocking(),
          clockHost: () => document.getElementById('smart-panel'),
          tick: () => sound.press(),
          onTimeout: () => blitzTimeoutTurn(),
        });
        // The Practice grid may already have been painted while this async mount was loading.
        if (app.blitz) renderLevelGrid();
      }));
    }

    await Promise.all(loads);
    if (presentation) {
      // Fetched with everything else at the top; mounted here, in their unchanged order.
      const [atmosphere,information,cards,glass,help,cockpit,breath,turnGuideModule,bulbModule] = await presentation;
      app.outcomeLight = atmosphere.mountAtmosphere();
      information.mountInformation();
      cards.mountCards();
      app.glassSurface = glass.mountGlassSurface(() => {
        $('futa04-help-button').setAttribute('aria-expanded','false');
        $('futa04-help-button').focus();
        if (app.session && lessonActive()) render(); // the lesson rested under the window (app/lessons.ts reading): it goes on
      });
      app.tutorialGate = mountTutorialGate({
        onBlocked: onTutorialBlocked,
        onBlockedTap: tutorialTapAnywhere,
        isPaintDragging: () => !!app.draw.ptr || app.draw.shape.length > 0,
      });
      // The bulb is Match Intel, always (owner, 2026-11-11: "match intel stays match intel").
      app.futa04Help = help.mountHelp({ sheet, onBulb: () => {
        // an open window closes; the old Tutorial's bulb stays what it was
        if (app.bulb && !app.glassSurface?.isOpen() && !app.coach.tutorial) app.bulb.tap(); else toggleMatchIntel();
      } });
      // The Intel key exists only now: announce its key (I) with the others (play-keys.ts).
      labelPlayKeys();
      // THE TURN GUIDE (owner, 2026-11-11): "?" in the context key for everyone, every turn; pressed, it
      // lights the rest of the turn one step at a time with the levels' glow — no window, no words.
      app.turnGuide = turnGuideModule.mountTurnGuide({
        position: () => app.session && !$('game').hidden && app.session.state.phase !== 'GAME_OVER'
          ? { view: app.session.view, legal: myTurn() && !blocking() ? app.session.legal : [] } : null,
        selectedCard: () => app.session?.sel?.card ?? null,
        // The Tutorial and the levels light their own way; a replay has no moves to guide.
        busy: () => !!app.coach.tutorial || !!lessonActive() || onboardingActive() || !!app.watching,
        light: (selectors) => {
          if (!app.glassSurface) return;
          if (!selectors.length) { if (app.glassSurface.mode?.() === 'tutorial' && !app.coach.tutorial && !lessonActive()) app.glassSurface.hide(); return; }
          if (app.glassSurface.isOpen() && app.glassSurface.mode?.() === 'intel') { app.glassSurface.close(); app.intelState = null; }
          app.glassSurface.tutorial('', 0, selectors, {
            shape: 'hex', outline: true, inCockpit: true, tier: 'guide', stepKey: `turn-guide:${selectors.join(',')}`,
            reduceMotion: app.settings.reduceMotion, arrow: false,
          });
        },
        changed: () => { if (app.session) render(); },
      });
      app.smartCockpit = cockpit.mountSmartCockpit({
        heldMove: () => app.session ? heldMoveSign(app.session.view.phase, app.session.sel, app.session.view.hand.find((c) => c.id === app.session!.sel.card)?.suit === null) : null,
        // the bulb took over what "?" did: the key then shows only when there is something to do
        ...(bulbModule ? {} : { guide: { available: () => !!app.turnGuide?.available(), on: () => !!app.turnGuide?.on(), toggle: () => app.turnGuide?.toggle(), label: turnGuideModule.TURN_GUIDE_LABEL } }),
      });
      if (bulbModule) app.bulb = bulbModule.mountBulb($<HTMLButtonElement>('futa04-help-button'), {
        position: () => {
          const s = app.session;
          if (!s || $('game').hidden || s.state.phase === 'GAME_OVER' || app.watching || app.pregameHold) return null;
          const mine = myTurn() && !busy() && !blocking();
          return { state: s.state, view: s.view, legal: mine ? s.legal : [], mine };
        },
        mode: bulbMode, lesson: lessonForBulb, screen: lessonScreen, repaint: lessonRepaint, store,
        card: () => app.session?.sel?.card ?? null,
        ask: (view, card) => askBulb(view, botSeed(view.turnNumber + 1, 8, view.turnNumber, view.hand.length), card),
        light: (selectors, stepKey) => {
          if (!selectors.length) { if (app.glassSurface?.mode() === 'tutorial') app.glassSurface.hide(); return; }
          app.glassSurface?.tutorial('', 0, selectors, { shape: 'hex', lesson: true, inCockpit: true, tier: 'guide', stepKey, reduceMotion: app.settings.reduceMotion, arrow: false });
        },
        rules: () => { if (app.bulb && !app.faceDown?.help()) toggleMatchIntel(); },
      });
      app.lessonBreath = breath.mountLessonBreath();
      app.layoutKey = '';
      if (app.session) render();
    }
  }
  return { mountPlayerEnhancements };
}
