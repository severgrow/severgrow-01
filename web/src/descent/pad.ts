// WHERE THE GLOBE WAITS BETWEEN THE MENU AND A MATCH (owner, 2026-12-22: "One unbroken camera").
// The Planet belongs to the online layer and the board to the game; neither may import the other, so
// they meet here: the online layer says how to take its globe, the descent takes it when a match opens,
// and the match leaves behind the place on screen the globe should rise from when it is over.
import { descentOnRoute } from '../test-route.js';

/** A tile's place on screen: its centre and the distance to its neighbour's centre, CSS px. */
export type Berth = { x: number; y: number; tilePx: number };
export type Dive = { host: HTMLElement; aim: () => Berth | null; ms: number; step: (t: number) => void };
export type Craft = { dive: (o: Dive) => boolean; /** Come down quicker; `now`: be there in the next frame. */ hurry: (now?: boolean) => void; dispose: () => void };

let take: (() => Craft | null) | null = null;
let left: Berth | null = null;

/** The globe is worth keeping (frozen, no frames) between the menu and a match. */
export const parksPlanet = (): boolean => descentOnRoute();
export const offerPlanet = (from: () => Craft | null): void => { take = from; };
export const takePlanet = (): Craft | null => take?.() ?? null;
/** The match is over: the next globe behind the menu rises from here, once. */
export const leaveFrom = (at: Berth | null): void => { left = at; };
export const takeRise = (): Berth | null => { const at = left; left = null; return at; };
