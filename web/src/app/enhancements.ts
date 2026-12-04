// The player enhancements (`mountPlayerEnhancements`, awaited once by boot): card art, the player and
// online styles, the thumb layout and step guidance, the camera, the test copy's fonts and Lab,
// Practice Blitz, and the presentation modules (atmosphere, information, glass, help, the turn guide,
// the smart cockpit, the lesson breath). Literal `__CHANNEL__` build guards keep each one out of the
// bundles that must not carry it. Moved out of main.ts unchanged and mounted where it used to run.
// `app` carries main.ts's functions and getters (setters where these write) for its live state;
// nothing here keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import type { RulesConfig, State } from '../../../src/engine/index.js';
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
  } = app;

  async function mountPlayerEnhancements() {
    const loads: Promise<unknown>[] = [];
    // Card art: start decode before fonts/thumb/camera finish so the crossfade can land early.
    if (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05')) {
      void import('../player/cards.js').then((m) => m.mountCards());
    }
    if (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'test' || __CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05')) {
      app.placeTeachingPanel = (await import('../player/overlay-placement.js')).placeTeachingPanel;
      loads.push(import('../player/player-css.js').then(async (m) => {
        const style = document.createElement('style'); style.id = 'player-styles'; style.textContent = m.PLAYER_CSS; document.head.append(style);
        const onlineCss = await import('../online/online-css.js');
        if (!document.getElementById('online-styles')) {
          const os = document.createElement('style');
          os.id = 'online-styles';
          os.textContent = onlineCss.ONLINE_CSS;
          document.head.append(os);
        }
        app.layoutKey = ''; applyLayout(); if (app.session) render();
      }));
      loads.push(import('../player/thumb.js').then((t) => {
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
        return import('../player/guide.js').then((g) => {
          app.guideMod = g.mountGuide({ reduceMotion: () => app.settings.reduceMotion });
          if (app.session) render();
        });
      }));
      app.camera = (await import('../player/camera.js')).installCamera(board.svg, $('board-wrap'), {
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

    if (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05')) {
      loads.push(import('../player/fonts.js').then((f) => f.applyFont('new')));
    }


    // Practice Blitz. The channel guard keeps its module out of the futa04 product build entirely.
    if (typeof __CHANNEL__ !== 'undefined' && __CHANNEL__ === 'futa05') {
      loads.push(import('../blitz/practice.js').then((m) => {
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
    if (typeof __CHANNEL__ !== 'undefined' && (__CHANNEL__ === 'futa04' || __CHANNEL__ === 'futa-test' || __CHANNEL__ === 'futa05')) {
      // Fetch independent presentation modules together; keep their mount order unchanged.
      const [atmosphere,information,cards,glass,help,cockpit,breath,turnGuideModule] = await Promise.all([
        import('../player/atmosphere.js'),import('../player/information.js'),import('../player/cards.js'),
        import('../player/glass-surface.js'),import('../player/help.js'),import('../player/smart-cockpit.js'),
        import('../player/lesson-breath.js'),import('../player/turn-guide.js'),
      ]);
      app.outcomeLight = atmosphere.mountAtmosphere();
      information.mountInformation();
      cards.mountCards();
      app.glassSurface = glass.mountGlassSurface(() => {
        $('futa04-help-button').setAttribute('aria-expanded','false');
        $('futa04-help-button').focus();
      });
      app.tutorialGate = mountTutorialGate({
        onBlocked: onTutorialBlocked,
        onBlockedTap: tutorialTapAnywhere,
        isPaintDragging: () => !!app.draw.ptr || app.draw.shape.length > 0,
      });
      // The bulb is Match Intel, always (owner, 2026-11-11: "match intel stays match intel").
      app.futa04Help = help.mountHelp({ sheet, onBulb: () => toggleMatchIntel() });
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
        guide: { available: () => !!app.turnGuide?.available(), on: () => !!app.turnGuide?.on(), toggle: () => app.turnGuide?.toggle(), label: turnGuideModule.TURN_GUIDE_LABEL },
      });
      app.lessonBreath = breath.mountLessonBreath();
      app.layoutKey = '';
      if (app.session) render();
    }
  }
  return { mountPlayerEnhancements };
}
