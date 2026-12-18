// A match's session: `randomSeed`, `beginSession` (a new session, its reset state, the first
// render), `dealIn` (the hand flies in from the deck), the test copy's header trims (the weak-spot
// icons, the slim header with its read-out) and `fillMenuStatus` (the pause panel's scores, turn and
// keys). Moved out of main.ts unchanged and mounted where it used to run; the two load-time header
// trims run inside the mount in the same order. `app` carries main.ts's functions and getters
// (setters where these write) for its live state; nothing here keeps a copy.
import type { Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { viewFor } from '../../../src/engine/index.js';
import type { Action, Card, Player, State, Tile } from '../../../src/engine/index.js';
import { HELP, OPP, PAUSE } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { FEATURES } from '../channel.js';
import { lessonAllows } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import { AnimQueue } from '../logic/anim.js';
import { setSlimHud } from '../logic/layout.js';
import type { MaterialLook } from '../logic/materials.js';
import type { UndoNudge } from '../logic/mistakes.js';
import { EASE, MOTION, PINNED } from '../logic/motion.js';
import { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import type { Stats } from '../logic/stats.js';
import type { Theme } from '../logic/themes.js';
import { isOnlineDuel } from '../online/duel-runtime.js';
import type { OutcomeLight } from '../player/atmosphere.js';
import type { GlassSurface } from '../player/glass-surface.js';
import { cancelStarterRitual } from '../player/starter-ritual.js';
import type { BoardView } from '../ui/board.js';
import { anim } from '../ui/effects.js';
import { setCampaignSkins, setPracticeOpponent } from '../ui/skinChoice.js';
import type { Sound } from '../ui/sound.js';
import { $, freshCoach, HUMAN } from './shared.js';
import type { CoachProgress } from './shared.js';
import type { PactMode } from '../pact-mode/index.js';

export type SessionHooks = {
  /** PACT (/test only, web/src/pact-mode/): null off the /test route. */
  readonly pact: PactMode | null;
  readonly applyLayout: () => void;
  readonly blitz: BlitzPractice | null;
  bloomPick: number[];
  readonly board: BoardView;
  botBusy: boolean;
  readonly campaignLevel: CampaignLevel | null;
  coach: CoachProgress;
  epoch: number;
  finalShown: boolean;
  focusKey: string | null;
  gameOverDismissed: boolean;
  readonly glassSurface: GlassSurface | null;
  goCounted: boolean;
  goSeedSettled: boolean;
  goSeedShown: string | null;
  goSeedSlot: boolean;
  goSeedsSettleRun: number;
  handSettled: boolean;
  readonly hiddenCards: Set<number>;
  readonly hideLessonPlate: () => void;
  inspectKey: string | null;
  intelState: State | null;
  lastAmbBoard: State['board'] | null;
  lastBoard: unknown;
  lastDeckSeen: number;
  readonly lessonNow: Lesson | null;
  readonly look: () => MaterialLook;
  readonly motion: () => number;
  nudgesThisMatch: number;
  readonly outcomeLight: OutcomeLight | null;
  perfUnsub: (() => void) | null;
  pregameHold: boolean;
  pumping: boolean;
  queue: AnimQueue;
  readonly releaseThrowSwell: () => void;
  readonly render: () => void;
  replaying: boolean;
  readonly resetLessonRuntime: () => void;
  scars: { key: string; owner: Player; age: number; tile?: Tile }[];
  readonly scheduleBot: () => undefined;
  scoreUnsub: (() => void) | null;
  session: Session | null;
  readonly settings: Settings;
  readonly sheet: (id: string | null) => void;
  shownDiscard: Card[];
  shownScores: [number, number];
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  startGameGeneration: number;
  readonly stats: Stats;
  readonly theme: () => Theme;
  throwHeld: Card | null;
  readonly timeScale: () => number;
  turnWasMine: boolean | null;
  tutorialDisplayKey: string;
  readonly tutorialReplay: boolean;
  tutorialTransitionPending: boolean;
  undoNudgeShown: (UndoNudge & { state: State }) | null;
  readonly waiters: Set<() => void>;
  readonly watching: { level: Level; pause: number } | null;
};

export function mountSession(app: SessionHooks) {
  const {
    applyLayout, board, hiddenCards, hideLessonPlate, look, motion, releaseThrowSwell, render,
    resetLessonRuntime, scheduleBot, sheet, showScreen, sound, theme, timeScale,
  } = app;

  // ---------- starting games ----------

  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000_000;

  function beginSession(state: State, c: CoachProgress | null, log: readonly Action[] = [], base: State | null = null, holdForRitual = false) {
    app.turnWasMine = null; // a new game never opens with a hand-off cue
    // A match started from anywhere supersedes a ritual belonging to an older one.
    cancelStarterRitual();
    app.startGameGeneration++;
    app.pregameHold = holdForRitual;
    app.epoch++;
    resetLessonRuntime();
    hideLessonPlate();
    app.handSettled = true;
    app.tutorialTransitionPending = false;
    app.tutorialDisplayKey = '';
    app.glassSurface?.hide();
    app.intelState=null;
    for (const w of [...app.waiters]) w();
    // A previous match may still be counting its score when New Game is tapped.
    // Its next scheduler frame must never write into this match's scoreboard.
    app.scoreUnsub?.();
    app.scoreUnsub = null;
    app.perfUnsub?.();
    app.perfUnsub = null;
    for (const id of ['score-you', 'score-bot']) $(id).getAnimations().forEach(animation => animation.cancel());
    app.pumping = false;
    // A new match starts with a settled pile, whatever the previous one was doing.
    releaseThrowSwell();
    // A practice game's opponent wears a random set, decided by this game's seed (ui/practice-skin.ts).
    setPracticeOpponent(!app.campaignLevel && !app.tutorialReplay && !c?.tutorial && !app.watching ? state.seed : null);
    setCampaignSkins(app.campaignLevel && !app.watching ? app.campaignLevel.number : null);
    app.session = new Session(state, HUMAN, log, base);
    app.bloomPick = [];
    // A new match forgets the previous match's undo nudges (logic/mistakes.ts).
    app.undoNudgeShown = null;
    app.nudgesThisMatch = 0;
    // A lesson never offers a power before the level that teaches it (Bloom from level 5).
    { const l = app.lessonNow && app.campaignLevel?.number === app.lessonNow.level ? app.lessonNow : null; app.session.allow = l ? (a) => lessonAllows(l, a) : null; }
    app.finalShown = false;
    app.lastDeckSeen = -1;
    app.goCounted = false;
    app.goSeedSettled = false;
    app.goSeedSlot = false;
    app.goSeedShown = null;
    // A new game's card must never be painted by the previous game's settle (see settleSeedsForCard).
    app.goSeedsSettleRun += 1;
    app.replaying = false;
    app.coach = c ? { ...c, choice: 0 } : freshCoach(); // the coach shows only its best move
    app.queue = new AnimQueue(state.board);
    const v = viewFor(state, HUMAN);
    app.shownScores = [v.score, v.opponentScore];
    app.shownDiscard = [...v.discard];
    hiddenCards.clear();
    app.throwHeld = null;
    app.scars = [];
    app.inspectKey = null;
    app.focusKey = null;
    app.gameOverDismissed = false;
    app.botBusy = false;
    board.setup(state.config, state.terrain, theme().style, look(), theme().id);
    app.lastAmbBoard = null;
    applyLayout();
    app.lastBoard = null;
    showScreen('game');
    app.smartCockpit?.reset(v.score,v.opponentScore);
    // The sign opens up as the player plays more games (capped): led-flavour rivalCapFor, led-art.
    app.smartCockpit?.personality(app.stats.played);
    app.outcomeLight?.reset();
    // EXPERIMENTAL Blitz: a new match (or a resume) starts its clock clean; a non-Blitz match hides it.
    app.blitz?.beginMatch();
    // PACT (/test only): is this session the PACT match that was asked for? (a resume missing its
    // picks holds the bot here until they are made)
    app.pact?.sessionBegun(state.seed);
    scheduleBot();
  }


  /** Part 3 G: the opening deal: the hand flies in from the deck, card by card (Eye candy). */
  function dealIn(afterScheduled?: (dealSeconds: number) => void) {
    app.handSettled = false;
    // No deal animation (Eye candy off, Reduce motion, Speed off): the hand arrives at once, as one short cue.
    if (!app.settings.eyeCandy || motion() === 0 || timeScale() === 0) { app.handSettled = true; if (app.settings.sound) sound.shuffle(); afterScheduled?.(0.3); return; }
    requestAnimationFrame(() => {
      const from = $('deck').getBoundingClientRect();
      const flying: Animation[] = [];
      const dealt = document.querySelectorAll<HTMLElement>('#hand .card');
      dealt.forEach((card, i) => {
        // one soft card for each card of the hand, on the frame it lands (scheduled on the audio clock)
        if (app.settings.sound) sound.dealCard(i, dealt.length, (i * MOTION.ack + PINNED.humanDraw * 0.82) * timeScale() / 1000);
        const r = card.getBoundingClientRect();
        const animation = anim(card, [{ translate: `${from.left - r.left}px ${from.top - r.top}px`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: PINNED.humanDraw * timeScale(), delay: i * MOTION.ack * timeScale(), easing: EASE.settle, fill: 'backwards' });
        if (animation) flying.push(animation);
      });
      // What follows the deal (the first turn's ring) is scheduled AFTER its cards, a beat past the last one.
      afterScheduled?.(dealt.length ? ((dealt.length - 1) * MOTION.ack + PINNED.humanDraw) * timeScale() / 1000 + 0.14 : 0);
      if (!flying.length) { app.handSettled = true; if (app.lessonNow) render(); return; }
      // The real signal: every deal animation has finished (delay included). The light waits for it.
      // Only a lesson reads this flag, so only a lesson repaints here: a late repaint in a normal
      // game could hide the How-to sheet the player is reading.
      void Promise.all(flying.map((a) => a.finished.catch(() => undefined))).then(() => {
        app.handSettled = true;
        if (app.lessonNow) render();
      });
    });
  }
  /** The replay button: hidden in the test copy (its code stays). */
  const REPLAY_BUTTON = FEATURES.replay;
  /** The test copy: the weak-spot corner icons are gone (their signals live on the map and the tile card). */
  if (!FEATURES.weakTools) for (const id of ['tool-weak', 'tool-targets']) document.getElementById(id)?.remove();
  // product channels: the header keeps only the menu button and the score bar; the scores, the turn
  // and History move into the pause panel's read-out (no player marks there: the colours say who is who)
  if (FEATURES.slimHeader) {
    setSlimHud(true);
    document.documentElement.classList.add('slim-hud');
    // The read-out is part of the panel's markup (index.html): reveal it and label the opponent's
    // side. Nothing is built here, so the panel has ONE author and the legacy channels never see it.
    const status = document.getElementById('gm-status');
    if (status) {
      status.hidden = false;
      const bot = status.querySelector('.gm-bot small');
      if (bot) bot.textContent = OPP.label; // the plain word beside a score ("Opponent"), not the possessive
    }
    // History is a quiet row of the action column, not a second control inside the read-out.
    const history = document.getElementById('gm-history');
    if (history) {
      history.hidden = false;
      history.addEventListener('click', () => sheet('sheet-history'));
    }
  }
  /** The test copy's menu: the scores and the turn, as the header used to show them. */
  function fillMenuStatus() {
    const you = document.getElementById('gm-score-you');
    if (!you) return;
    you.textContent = $('score-you').textContent;
    $('gm-score-bot').textContent = $('score-bot').textContent;
    const turn = $('gm-turn');
    turn.className = `gm-turn ${$('turn').className}`;
    turn.innerHTML = $('turn').innerHTML;
    // The copied pill carries the match label ("Level 1") under the turn word. In a campaign the
    // corner read-out above "Paused" already says it (syncMenuMode runs first), so the plate showed
    // LEVEL 1 twice. Drop the copy only when it repeats the corner word; a practice match keeps its
    // difficulty ("Medium"), which the corner ("Practice") does not say.
    const modeWord = document.getElementById('gm-mode')?.textContent?.trim().toLowerCase() ?? '';
    const matchWord = turn.querySelector('small');
    if (matchWord && modeWord && matchWord.textContent?.trim().toLowerCase() === modeWord) matchWord.remove();
    // Which level this is lives in the corner read-out, not in the heading: the heading anchors the
    // state (Paused / Match menu), and a campaign level names itself in the mode line. Owner brief,
    // 2026-10-22: a pause should read as one state, not as a page with a level title.
    const title = document.getElementById('gm-title');
    if (title) title.textContent = isOnlineDuel() ? PAUSE.matchTitle : PAUSE.title;
    const resume = document.getElementById('gm-resume');
    if (resume) {
      const words = isOnlineDuel() ? PAUSE.returnToMatch : PAUSE.resume;
      resume.textContent = words;
      resume.setAttribute('aria-label', words);
    }
    // Restart is the current match's own key offline. A server duel cannot be restarted from one
    // side, so the key is simply absent there; Resign is the honest way out (with its confirm).
    const restart = document.getElementById('gm-new');
    if (restart) {
      const words = app.campaignLevel ? PAUSE.restartLevel : PAUSE.restartMatch;
      restart.textContent = words;
      restart.setAttribute('aria-label', words);
      restart.hidden = isOnlineDuel() || !!app.coach.tutorial;
    }
    const main = document.getElementById('gm-main');
    if (main) {
      main.textContent = PAUSE.mainMenu;
      // In a real-time duel "Main menu" would be a second, unexplained way to forfeit; the live
      // module's own "Leave real time" carries that confirm. So the quiet key steps aside there.
      main.hidden = document.documentElement.classList.contains('live-on');
    }
    // The two compact helpers and the lead are painted from the one strings module, so the i18n pass
    // changes them in one file (the markup carries the no-JS fallback, as every other key does).
    // They are icon tools: the spoken label is the full name, the word under the icon its short form.
    const tool = (id: string, label: string, word: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.setAttribute('aria-label', label);
      const w = el.querySelector('.gm-tool-word');
      if (w) w.textContent = word;
    };
    tool('gm-howto', HELP.howToTitle, PAUSE.howToShort);
    tool('gm-history', PAUSE.history, PAUSE.historyShort);
  }
  return { randomSeed, beginSession, dealIn, REPLAY_BUTTON, fillMenuStatus };
}
