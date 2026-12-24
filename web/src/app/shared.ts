// Small stateless helpers and types that main.ts and the app/ modules share (moved out of main.ts
// unchanged when it was split). Nothing here holds state or runs anything when it loads.
import type { Action, Player } from '../../../src/engine/index.js';
import type { TipId } from '../../../src/playtest/coach.js';
import type { Desk, Pt } from '../logic/draw.js';
import type { Beats } from '../logic/emptyturn.js';
import type { EndgamePlanet } from '../online/endgame-planet.js';
import type { DeskPaneLife } from '../logic/desk-window-plan.js';

export const HUMAN: Player = 0;
export const BOT: Player = 1;

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* the in-memory Lab still works */ }
  },
};

export type CoachProgress = { step: number; taught: TipId[]; known: string[]; choice: number; summaryDone: boolean; tutorial?: { chapter: number; step: number; version?: 2 | 3; track?: string } };
export const freshCoach = (): CoachProgress => ({ step: 0, taught: [], known: [], choice: 0, summaryDone: false });

/** The online lobby's handle, kept by main.ts once the lobby module has mounted. */
export type OnlineLobbyCtl = {
  openHub(): Promise<void>;
  rematch(finishedMatchId?: string | null): Promise<void>;
  /** The Territory map (the menu's own entry); the finish card's planet pane calls its own mount. */
  openWorld(from: 'hub' | 'menu'): void;
  /** THE PLANET ON THE FINISH CARD: built by the lobby, which owns the client and the identity. */
  mountEndgamePlanet(host: HTMLElement, level: () => number | null, onBalance?: (balance: number | null) => void, onUnavailable?: () => void): EndgamePlanet | null;
  /** THE PLANET IN THE DESK WINDOW (app/desk-window.ts): the same pane, read-only, beside a match. */
  mountDeskPlanet?(host: HTMLElement, level: () => number | null): DeskPaneLife | null;
  /** THE GLOBAL CHAT IN THE DESK WINDOW: the Planet's own chat, lent to the match while its pane shows. */
  mountDeskWorld?(host: HTMLElement): DeskPaneLife | null;
  /** Leave the lobby for a match: the one transition every entry point uses. */
  leaveForMatch(): void;
  /** The wallet's balance, one cheap read (the finish card's window choice, logic/finish-window.ts). */
  seedBalance?(): Promise<number | null>;
};

/** A finger or mouse painting a Bloom, and the painting's own state (main.ts keeps the live `draw`). */
export type Ptr = { id: number; last: Pt; start: Pt; moved: boolean; downKey: string | null; type: string; cur: string | null; viewport: string };
export type DrawUi = {
  shape: string[]; reverse: boolean; desk: Desk; ptr: Ptr | null; msg: string | null;
  mouseLast?: Pt | null; redraw?: boolean; suggested?: boolean;
  /** Natural first tile from beginBloomKind — first tap must not undo it. */
  autoStart?: boolean;
};

/** One mark of the animation pump's timeline (main.ts keeps the live `animMarks`; see `animLog`). */
export type AnimMark = { t: number; ev: string } & Record<string, number | string | boolean>;

/**
 * The opponent's whole turn, worked out at its start (Step 2): each action is the same one the
 * bot would pick step by step (its View and seeded randomness only), so knowing them early only
 * sets the pace: an empty turn (draw, end, throw) is quick, about EMPTY_TURN_MS.
 */
export type BotPlan = { keys: string[]; actions: Action[]; beats: Beats };
