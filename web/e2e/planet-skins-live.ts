// THE PLANET'S SKINS AT THE LIVE ADDRESS (0.9, 2026-12-08: skins are live at futasaku.com).
// The same proof as planet-skins.ts (each owner's set painted with no owner frame, the overhang,
// the homes, an older map without a skin field, the picker's save, and the settled planet asking
// for no frame and no texture upload), run at "/" instead of "/test/".
process.env.PLANET_ROUTE = '/';
await import('./planet-skins.js');
export {};
