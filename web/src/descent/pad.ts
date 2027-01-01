// WHERE THE GLOBE WAITS BETWEEN THE MENU AND A MATCH (owner, 2026-12-22: "One unbroken camera").
// The Planet belongs to the online layer and the board to the game; neither may import the other, so
// they meet here: the online layer says how to take its globe, the descent takes it when a match opens,
// and the match leaves behind the place on screen the globe should rise from when it is over.
import { descentOnRoute } from '../switches.js';

/** A tile's place on screen: its centre and the distance to its neighbour's centre, CSS px. */
export type Berth = {
  x: number; y: number; tilePx: number;
  /** On the globe: how squarely the ground there faces the eye (1 = flat on), and whether the globe draws my home on it. */
  lie?: number; home?: 'drawn' | 'coming' | 'none';
};
/** `step`: once a frame, how far along the camera is and where my land is on screen right after that frame was drawn. */
export type Dive = { host: HTMLElement; aim: () => Berth | null; ms: number; step: (t: number, land: Berth, rest: number) => void };
/** The way back: from `at`, after `wait` more ms; `end` once, when the camera is home or something else took it. */
export type Rise = { at: Berth; /** Resolves when the board is one tile and lies still. */ seated: Promise<void>; wait: () => number; /** The last of that wait, with the ground up: it does not run out before my home is drawn there. */ restMs: number; step: (t: number, land: Berth, rest: number) => void; end: () => void };
export type Craft = { dive: (o: Dive) => boolean; /** Come down quicker; `now`: be there in the next frame. */ hurry: (now?: boolean) => void; dispose: () => void };

let take: (() => Craft | null) | null = null;
let left: Rise | null = null;
let sight: (() => { x: number; y: number } | null) | null = null;

/** The globe is worth keeping (frozen, no frames) between the menu and a match. */
export const parksPlanet = (): boolean => descentOnRoute();
export const offerPlanet = (from: () => Craft | null): void => { take = from; };
export const takePlanet = (): Craft | null => take?.() ?? null;
/** Where my land stands on the menu's globe, known before the globe itself is there. */
export const offerSight = (from: () => { x: number; y: number } | null): void => { sight = from; };
export const landInSight = (): { x: number; y: number } | null => sight?.() ?? null;
/** A match opens with its own ceremony (the shuffle and its cover); it waits here until the board is down, and never without a globe on its way. */
let down: Promise<void> | null = null;
export const comingDown = (until: Promise<void> | null): void => { down = until; };
export const boardIsDown = async (): Promise<void> => {
  await Promise.resolve(); // (a flight begins one step after its screen opens)
  await down;
};
/** The match is over: the next globe behind the menu rises from here, once. */
export const leaveFrom = (at: Rise | null): void => { left = at; };
/** THE CARD'S OWN PLANET (owner, 2027-01-01: "only when player has tiles on the planet and the animation shows his actual
 *  tiles"): the window on the result card says where my land will stand in it, and the board of the match folds into
 *  that tile. Null: there is no board to see going (Reduce motion, the board is on the card already, no picture). */
let board: ((at: Berth) => Promise<Rise | null>) | null = null;
export const offerBoard = (from: (at: Berth) => Promise<Rise | null>): void => { board = from; };
export const boardToLand = async (at: Berth): Promise<Rise | null> => (await board?.(at).catch(() => null)) ?? null;
/** Building a globe holds the page for a moment: it waits until nothing on screen is moving. No fold, no wait. */
export const boardIsHome = async (): Promise<void> => { await left?.seated; };
export const takeRise = (): Rise | null => { const at = left; left = null; return at; };
