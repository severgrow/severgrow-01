// The planet's geometry is shared with the server (`src/planet/geometry.ts`): the page draws the
// same tiles, ids and neighbours the server's rules use.
export * from '../../../src/planet/geometry.js';
import { PLANET_FREQUENCY, builtSpheres, type Sphere } from '../../../src/planet/geometry.js';

/** Has this thread got the planet's ground yet (built here, or taken from another thread)? */
export const sphereBuilt = (n = PLANET_FREQUENCY): boolean => builtSpheres.has(n);
/**
 * TAKE A GROUND BUILT ON ANOTHER THREAD (sphere-warm.ts). It must be `buildSphere`'s own answer for
 * the same number. The first ground wins, so a late answer can never swap the object a mounted
 * planet already holds; returns whether it was taken. This lives on the page's side, not beside
 * `buildSphere`, because the server is built from that file and has no use for it.
 */
export const adoptSphere = (sphere: Sphere): boolean => {
  if (builtSpheres.has(sphere.frequency)) return false;
  builtSpheres.set(sphere.frequency, sphere);
  return true;
};
