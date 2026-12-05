/** One height for installed-app paint AND layout. Never infer a Safari tab from screen size. */
export const appViewport = (v: {
  width: number; height: number; visualWidth: number; visualHeight: number;
  screenWidth: number; screenHeight: number; largeHeight: number; standalone: boolean;
}): {w: number; h: number} => {
  if (!v.standalone) return {w: Math.round(v.visualWidth), h: Math.round(v.visualHeight)};
  const screenFits = v.width <= 600 && v.height > v.width && Math.abs(v.screenWidth-v.width)<=2 &&
    v.screenHeight>=v.height && v.screenHeight-v.height<v.height*.16;
  return {w: Math.round(v.width), h: Math.round(Math.max(v.height, v.largeHeight, screenFits ? v.screenHeight : 0))};
};

/**
 * A remembered size (performance pass, 2026-12-05). Reading the window's size in the middle of a
 * redraw forced the browser to lay the whole page out there and then (on phones, innerWidth and
 * innerHeight do), once per redraw. The size only changes when the window says so, so it is measured
 * once and kept until `forget` (a resize, a rotation, the keyboard, or a settle step after a resize:
 * app/layout.ts layoutSoon) or until the page becomes, or stops being, the installed app.
 */
export const viewportMemo = (measure: () => {w: number; h: number}, standalone: () => boolean) => {
  let kept: {w: number; h: number; standalone: boolean} | null = null;
  return {
    read(): {w: number; h: number} {
      const app = standalone();
      if (!kept || kept.standalone !== app) kept = {...measure(), standalone: app};
      return {w: kept.w, h: kept.h};
    },
    forget(): void { kept = null; },
  };
};

const isHomeScreenApp = () => document.documentElement.classList.contains('home-screen-app');

/** CSS knows the large viewport even when iOS's innerHeight is stale. No timer or polling. */
const measureAppViewport = (): {w: number; h: number} => {
  const standalone = isHomeScreenApp();
  let largeHeight = 0;
  if (standalone) {
    let probe = document.getElementById('app-viewport-probe');
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'app-viewport-probe';
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100lvh;visibility:hidden;pointer-events:none;contain:strict';
      document.body.append(probe);
    }
    largeHeight = probe.getBoundingClientRect().height;
  }
  const vv = window.visualViewport;
  return appViewport({width:innerWidth,height:innerHeight,visualWidth:vv?.width??innerWidth,
    visualHeight:vv?.height??innerHeight,screenWidth:screen.width,screenHeight:screen.height,largeHeight,standalone});
};

const memo = viewportMemo(measureAppViewport, isHomeScreenApp);
let watching = false;
/** Forget the remembered size: the next read measures the window again. */
export const forgetAppViewport = (): void => memo.forget();
/** The app's size, measured once and remembered until the window reports a change (see viewportMemo). */
export const readAppViewport = (): {w: number; h: number} => {
  if (!watching) {
    watching = true;
    // Every way the size can change says so here. app/layout.ts forgets as well before each layout
    // it takes (its own listeners may run first) and on each settle step, for iOS's late sizes.
    for (const target of [window, window.visualViewport]) target?.addEventListener('resize', forgetAppViewport, {passive: true});
    window.addEventListener('orientationchange', forgetAppViewport, {passive: true});
    screen.orientation?.addEventListener?.('change', forgetAppViewport);
  }
  return memo.read();
};
