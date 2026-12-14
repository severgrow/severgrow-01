// The planet's ground, worked out off the page's own thread (sphere-warm.ts says why). It answers
// once, with exactly what `buildSphere()` returns, and is then closed by the page.
import { buildSphere } from './geometry.js';

(self as unknown as { postMessage(message: unknown): void }).postMessage(buildSphere());
