// App icon shortcuts (2026-12-16, "final 20" item 7). The installed app's icon offers Practice, Play
// online and The Planet (web/public/manifest.webmanifest "shortcuts"). Each opens ./?open=<target>;
// this presses the same menu keys a player would, once each is on screen and enabled, then cleans
// the address so a reload starts at the menu. No polling: one MutationObserver, gone after 10 s.

export const LAUNCH_TARGETS = {
  practice: ['menu-play', 'menu-new'],
  online: ['menu-play', 'menu-online'],
  planet: ['menu-world'],
} as const satisfies Record<string, readonly string[]>;

export type LaunchTarget = keyof typeof LAUNCH_TARGETS;

export const launchTarget = (params: URLSearchParams): LaunchTarget | null => {
  const v = params.get('open');
  return v && Object.hasOwn(LAUNCH_TARGETS, v) ? (v as LaunchTarget) : null;
};

const ready = (el: HTMLElement | null): el is HTMLElement =>
  !!el && !el.hidden && !(el as HTMLButtonElement).disabled && !el.closest('[hidden]') && el.getClientRects().length > 0;

export const mountLaunchShortcuts = (params: URLSearchParams, { doc = document, win = window, giveUpMs = 10_000 } = {}): void => {
  const target = launchTarget(params);
  if (!target) return;
  const url = new URL(win.location.href);
  url.searchParams.delete('open');
  win.history.replaceState(win.history.state, '', url.pathname + url.search + url.hash);
  const steps = [...LAUNCH_TARGETS[target]];
  let observer: MutationObserver | null = null;
  const stop = () => { observer?.disconnect(); observer = null; };
  const advance = () => {
    while (steps.length) {
      const el = doc.getElementById(steps[0]!);
      if (!ready(el)) return;
      steps.shift();
      el.click();
    }
    stop();
  };
  observer = new MutationObserver(advance);
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'class'] });
  win.setTimeout(stop, giveUpMs);
  advance();
};
