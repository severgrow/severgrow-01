// THE /TEST ROUTE, the one switch for features kept off live (owner, 2026-11-23: experimental modes
// and skins stay on /test so a promote never brings them to futasaku.com). Live and /test are the
// same build, published at two paths; only the path tells them apart.
export const onTestRoute = (path: string = typeof location === 'undefined' ? '/' : location.pathname): boolean =>
  /^\/test(\/|$)/.test(path);
