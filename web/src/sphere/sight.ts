// WHERE YOUR LAND STANDS ON THE WHOLE GLOBE (owner, 2026-12-23: the flight between the Planet and a match
// "should have something common like a home tile ... alligned nicely"): on the centre line, high on the disc,
// above the logo, so it is in sight before the camera goes down and is still in sight when it is back. Pure.

/** Camera distance in planet radii. */
export const EYE = 3.6;
/** How far your land is tipped up from the middle of the disc, radians. */
export const SIGHT_TIP = .84;
/** How far above the disc's centre that is on screen, for a disc of this radius. */
export const sightRise = (radius: number): number => (radius * Math.sin(SIGHT_TIP) * Math.sqrt(EYE * EYE - 1)) / (EYE - Math.cos(SIGHT_TIP));
