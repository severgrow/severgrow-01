// PACT on /test (docs/PACT.md, Phase 3): the doorway, the only part every visit loads. It puts the
// PACT key in PLAY (the /test route only: `pactOnRoute`), knows whether the match on screen is a
// PACT match, and answers the game's questions with "no" until the mode is needed. The mode itself
// (./mode.ts: the plates, the pick, Call It, the reveal and the PACT bots) is fetched only when a
// PACT match starts or resumes, so a normal match downloads none of it.
import { browserStorage } from '../../../server/src/client.js';
import type { Action, GameResult, State } from '../../../src/engine/index.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import type { FinishResult } from '../logic/log.js';
import { HARD_TOP_ROTATION } from '../logic/difficulty.js';
import { pactOnRoute } from '../test-route.js';
import type { ModeHooks, PactModeImpl, PactSnapshot } from './mode.js';
import type { PactRun } from './run.js';
import type { DeskPaneLife } from '../logic/desk-window-plan.js';
import './pact-key.css';

/** The PACT run of the match in the offline save (the plates are rebuilt from the save's moves). */
export const PACT_RUN_KEY = 'severgrow.pact.run.v1';
/** Lesson 10 (the last lesson) unlocks PACT (owner's default, 2026-12-17). */
export const PACT_UNLOCK_LESSON = 'c1-10';

export type PactHooks = ModeHooks & {
  /** Opens a practice match on this seed against this bot; the mode is told through `sessionBegun`. */
  readonly startGame: (seed: number, level: BotLevel) => unknown;
  readonly randomSeed: () => number;
  readonly closePlayMenu: () => void;
  readonly lessonTenDone: () => boolean;
  /** The unfinished offline match in the save, if any (its seed and bot). */
  readonly savedMatch: () => { seed: number; level: number } | null;
  /** Resumes that saved match (the mode is told through `armResume` and `sessionBegun`). */
  readonly resumeMatch: () => unknown;
};

export type PactMode = {
  /** True while the match on screen is a PACT match. */
  active(): boolean;
  /** Every match start and resume: is this session the PACT match that was asked for? */
  sessionBegun(seed: number): void;
  /** Continue: the stored run comes back with the save it belongs to. */
  armResume(seed: number, level: number): void;
  /** After the Who-starts ritual of a new PACT match: both secret picks. */
  pickAfterRitual(): Promise<void>;
  /** The bot's move in a PACT match (`planned`: its turn's moves already chosen ahead). */
  botMove(st: State, planned: readonly Action[], level: BotLevel, seed: number): Promise<Action>;
  /** Before each bot step: let the plates finish, and at its turn's start the bot may Call It. */
  beforeBotStep(st: State): Promise<void>;
  /** The pact points already on the board, per seat (added to the score shown). */
  scoreBonus(): [number, number];
  /** One cheap look per render: the plates follow the move log. */
  sync(): void;
  /** The reveal owns the end: the finish card waits, and the match's own motif is not played. */
  holdsFinish(): boolean;
  ownsEndMotif(): boolean;
  /** The finish card's result: totals and the pact winner (null: the engine's result stands). */
  finish(r: GameResult): { result: FinishResult; reason: string | null } | null;
  /** The finish card's Try again: another PACT match. */
  again(): void;
  /** Tests (read-only): what the plates show; null outside a PACT match or before the mode loads. */
  snapshot(): PactSnapshot | null;
  /** Both secret picks are made: the plates and the desk window's PACT pane have pacts to show. */
  sealed(): boolean;
  /** The desk window's PACT pane (a computer): both pacts on show; null outside a PACT match. */
  deskPane(host: HTMLElement): DeskPaneLife | null;
};

const lightCheck = (x: unknown): x is PactRun =>
  !!x && typeof x === 'object' && Number.isSafeInteger((x as PactRun).seed) && typeof (x as PactRun).bot === 'number';

export function mountPactMode(hooks: PactHooks): PactMode | null {
  if (!pactOnRoute()) return null;
  const storage = browserStorage();
  let impl: PactModeImpl | null = null;
  let loading: Promise<PactModeImpl> | null = null;
  /** A run waiting for its session: a new match about to begin, or a stored one being resumed. */
  let armed: { run: PactRun; fresh: boolean } | null = null;
  let current: PactRun | null = null;
  let begun = 0;

  const load = (): Promise<PactModeImpl> => {
    loading ??= import('./mode.js').then((m) => (impl = m.createPactMode(hooks, {
      save: (run) => { try { storage?.set(PACT_RUN_KEY, JSON.stringify(run)); } catch { /* private mode: this visit only */ } },
    })));
    return loading;
  };

  const readStored = (): PactRun | null => {
    try {
      const run = JSON.parse(storage?.get(PACT_RUN_KEY) ?? 'null') as unknown;
      return lightCheck(run) ? run : null;
    } catch {
      return null;
    }
  };

  // ---------- the PLAY key ----------
  const key = document.createElement('button');
  key.id = 'menu-pact';
  key.className = 'btn ghost big pact-key';
  key.type = 'button';
  key.innerHTML = '<span class="pact-key-word">PACT</span><i class="pact-dot" aria-hidden="true"></i><span class="pact-key-lock" aria-hidden="true">After lesson 10</span>';
  const syncKey = () => {
    const open = hooks.lessonTenDone();
    key.disabled = !open;
    key.dataset.locked = open ? '0' : '1';
    key.setAttribute('aria-label', open ? 'PACT' : 'PACT, opens after lesson 10');
  };
  const actions = document.getElementById('play-actions');
  if (actions) {
    // After the three PLAY entries, before Experimental (the newest experiment sits last).
    const experimental = document.getElementById('menu-experimental');
    if (experimental?.parentElement === actions) actions.insertBefore(key, experimental);
    else actions.append(key);
    syncKey();
    window.addEventListener('futasaku:screen', (e) => { if ((e as CustomEvent).detail === 'play-menu') syncKey(); });
  }
  // A /test link may name the first seed and the week (`?pactseed=123&pactweek=2026-W51`), so a
  // browser check replays the same deal and the same match whatever the date.
  let forced = /[?&]pactseed=(\d{1,9})(?:&|$)/.exec(location.search)?.[1] ?? null;
  const week = /[?&]pactweek=(\d{4}-W\d{2})(?:&|$)/.exec(location.search)?.[1];
  const startPact = async () => {
    const m = await load();
    const seed = forced !== null ? Number(forced) : hooks.randomSeed();
    forced = null;
    const level = HARD_TOP_ROTATION[(seed >>> 0) % HARD_TOP_ROTATION.length]!;
    armed = { run: m.newRun(seed, level, week), fresh: true };
    await hooks.startGame(seed, level);
  };
  key.addEventListener('click', () => {
    if (!hooks.lessonTenDone()) return;
    hooks.closePlayMenu();
    // An unfinished PACT match (left, or the page reloaded) comes back with its plates; it is never
    // overwritten by a new one, the same promise the practice match makes.
    const stored = readStored();
    const saved = stored ? hooks.savedMatch() : null;
    if (stored && saved && saved.seed === stored.seed && saved.level === stored.bot) {
      void hooks.resumeMatch();
      return;
    }
    void startPact();
  });

  return {
    active: () => current !== null,
    sessionBegun(seed) {
      const my = ++begun;
      const take = armed && armed.run.seed === seed ? armed : null;
      armed = null;
      if (!take) {
        current = null;
        impl?.close();
        // A different match took the save's place: its PACT run can never be resumed again.
        try { storage?.remove(PACT_RUN_KEY); } catch { /* nothing to forget */ }
        return;
      }
      current = take.run;
      // A resumed match still missing its picks holds the bot until they are made (`open`).
      if (!take.fresh && !take.run.picks[0]) hooks.setPregameHold(true);
      void load().then((m) => { if (my === begun && current === take.run) m.open(take.run, { fresh: take.fresh }); });
    },
    armResume(seed, level) {
      const run = readStored();
      armed = run && run.seed === seed && run.bot === level ? { run, fresh: false } : null;
    },
    pickAfterRitual: () => (current ? load().then((m) => m.pick()) : Promise.resolve()),
    botMove: (st, planned, level, seed) => load().then((m) => m.botMove(st, planned, level, seed)),
    beforeBotStep: (st) => (current ? load().then((m) => m.beforeBotStep(st)) : Promise.resolve()),
    scoreBonus: () => (current && impl ? impl.scoreBonus() : [0, 0]),
    sync: () => { if (current) impl?.sync(); },
    holdsFinish: () => !!current && (impl ? impl.holdsFinish() : true),
    ownsEndMotif: () => !!current && !!impl?.ownsEndMotif(),
    finish: (r) => (current && impl ? impl.finish(r) : null),
    snapshot: () => (current && impl ? impl.snapshot() : null),
    sealed: () => !!current && !!impl?.sealed(),
    deskPane: (host) => (current && impl ? impl.deskPane(host) : null),
    again: () => { void startPact(); },
  };
}
