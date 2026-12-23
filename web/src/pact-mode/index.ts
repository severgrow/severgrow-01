// PACT on /test (docs/PACT.md, Phase 3): the doorway, the only part every visit loads. It puts the
// PACT key in PLAY (the /test route only: `pactOnRoute`), knows whether the match on screen is a
// PACT match, and answers the game's questions with "no" until the mode is needed. The mode itself
// (./mode.ts: the strip, the pick, the powers, the guess and the PACT bots) is fetched only when a
// PACT match starts or resumes, so a normal match downloads none of it.
import { browserStorage } from '../../../server/src/client.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { HARD_TOP_ROTATION } from '../logic/difficulty.js';
import { pactOnRoute } from '../test-route.js';
import type { ModeHooks, PactModeImpl, PactSnapshot } from './mode.js';
import type { PactRun } from './run.js';
import type { DeskPaneLife } from '../logic/desk-window-plan.js';
import './pact-key.css';

/** The PACT table of the match in the offline save. */
export const PACT_RUN_KEY = 'severgrow.pact.run.v1';
/** Level 20, the end of the second chapter, unlocks PACT (owner, 2026-12-23: "it'll be unlocked after lvl 20"). */
export const PACT_UNLOCK_LEVEL = 'c2-20';

export type PactHooks = ModeHooks & {
  /** Opens a practice match on this seed against this bot; the mode is told through `sessionBegun`. */
  readonly startGame: (seed: number, level: BotLevel) => unknown;
  readonly randomSeed: () => number;
  readonly closePlayMenu: () => void;
  readonly unlocked: () => boolean;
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
  /** Before each bot step: the table finishes speaking, then the bot picks, guesses or uses its power. */
  beforeBotStep(): Promise<void>;
  /** One cheap look per render: is it time to pick, and what does the key's lamp show? */
  sync(): void;
  /** A moment at the table is still playing: the finish card waits for it. */
  holdsFinish(): boolean;
  /** The finish card's reason with what they held; null outside a PACT match. */
  endLine(reason: string): string | null;
  /** The finish card's Try again: another PACT match. */
  again(): void;
  /** Tests (read-only): what the table shows; null outside a PACT match or before the mode loads. */
  snapshot(): PactSnapshot | null;
  /** The three powers are on the table: the desk window's PACT pane has something to show. */
  laid(): boolean;
  /** The desk window's PACT pane (a computer): the table on show; null outside a PACT match. */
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
  key.innerHTML = '<span class="pact-key-word">PACT</span><i class="pact-dot" aria-hidden="true"></i><span class="pact-key-lock" aria-hidden="true">After level 20</span>';
  const syncKey = () => {
    const open = hooks.unlocked();
    key.disabled = !open;
    key.dataset.locked = open ? '0' : '1';
    key.setAttribute('aria-label', open ? 'PACT' : 'PACT, opens after level 20');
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
  // A /test link may name the first seed (`?pactseed=123`), so a browser check replays the same deal
  // and the same match.
  let forced = /[?&]pactseed=(\d{1,9})(?:&|$)/.exec(location.search)?.[1] ?? null;
  const startPact = async () => {
    const m = await load();
    const seed = forced !== null ? Number(forced) : hooks.randomSeed();
    forced = null;
    const level = HARD_TOP_ROTATION[(seed >>> 0) % HARD_TOP_ROTATION.length]!;
    armed = { run: m.newRun(seed, level), fresh: true };
    await hooks.startGame(seed, level);
  };
  key.addEventListener('click', () => {
    if (!hooks.unlocked()) return;
    hooks.closePlayMenu();
    // An unfinished PACT match (left, or the page reloaded) comes back with its table; it is never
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
      // A resumed match waits until its table is back: a move must never be made before it (`open`).
      if (!take.fresh) hooks.setPregameHold(true);
      void load().then((m) => { if (my === begun && current === take.run) m.open(take.run, { fresh: take.fresh }); });
    },
    armResume(seed, level) {
      const run = readStored();
      armed = run && run.seed === seed && run.bot === level ? { run, fresh: false } : null;
    },
    beforeBotStep: () => (current ? load().then((m) => m.beforeBotStep()) : Promise.resolve()),
    sync: () => { if (current) impl?.sync(); },
    holdsFinish: () => !!current && !!impl?.holdsFinish(),
    endLine: (reason) => (current && impl ? impl.endLine(reason) : null),
    snapshot: () => (current && impl ? impl.snapshot() : null),
    laid: () => !!current && !!impl?.laid(),
    deskPane: (host) => (current && impl ? impl.deskPane(host) : null),
    again: () => { void startPact(); },
  };
}
