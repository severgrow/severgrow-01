// THE APP's shell, wired to the page (docs/NATIVE-APPS.md). Only an app build runs this: main.ts
// calls it behind `IS_NATIVE`, a build-time constant, so in a browser build the calls and the
// plugin imports below are dead code and the bundler drops them.
//
// What the shell adds, and nothing else:
//   - the launch picture stays up until the game says it is ready (no white or half-drawn frame);
//   - Android's Back button closes what is open; on the bare menu it puts the app away;
//   - a finished sign-in comes back from the phone's browser by the app's own link;
//   - an invite link (futasaku.com/#/join/CODE) opened on the phone lands on the join screen.
import type { PluginListenerHandle } from '@capacitor/core';
import { backAction, joinHashFromLink, signInReturnSearch } from './shell.js';

/** A link the phone handed to the app. Sign-in returns restart the page with the code in its address. */
const openLink = (link: string): void => {
  const search = signInReturnSearch(link);
  if (search) {
    void import('@capacitor/browser').then(({ Browser }) => Browser.close()).catch(() => undefined);
    // The page's own sign-in code reads `?code=` at start-up, exactly as it does in a browser.
    location.replace(location.pathname + search);
    return;
  }
  const join = joinHashFromLink(link);
  if (join) {
    // The lobby reads a join link at start-up (online/lobby-ui.ts handleBootHash).
    location.replace(location.pathname + join);
    location.reload();
  }
};

const visible = (el: Element | null): boolean => !!el && !(el as HTMLElement).hidden && (el as HTMLElement).offsetParent !== null;

const pressEscape = (): void => {
  const target = (document.activeElement as HTMLElement | null) ?? document.body;
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
};

export const mountNativeShell = (): void => {
  // `severor-ready` is the page's own "the game is drawn" signal. It is listened for at once: the
  // plugins below arrive a moment later, and the signal must not slip past in between.
  let drawn = false;
  window.addEventListener('severor-ready', () => { drawn = true; }, { once: true });
  void (async () => {
    const [{ App }, { SplashScreen }] = await Promise.all([import('@capacitor/app'), import('@capacitor/splash-screen')]);
    const hideSplash = () => void SplashScreen.hide().catch(() => undefined);
    if (drawn) hideSplash();
    else window.addEventListener('severor-ready', hideSplash, { once: true });
    // The fail-open: a start that never signals must not leave the launch picture up.
    setTimeout(hideSplash, 4000);

    const handles: Promise<PluginListenerHandle>[] = [];
    handles.push(App.addListener('appUrlOpen', ({ url }) => openLink(url)));
    handles.push(App.addListener('backButton', () => {
      const dialogOpen = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].some(visible);
      if (backAction({ menuShowing: visible(document.getElementById('menu')), dialogOpen }) === 'leave') void App.minimizeApp();
      else pressEscape();
    }));
    // A link can also be what STARTED the app (the phone was not running it yet).
    const launch = await App.getLaunchUrl().catch(() => undefined);
    if (launch?.url) openLink(launch.url);
  })().catch(() => undefined);
};

/**
 * Open the sign-in page in the phone's browser (a Custom Tab on Android, the Safari sheet on iOS).
 * `onClosed` runs when the player closes it without finishing, so the page can offer the key again.
 */
export const openSignInOutside = async (url: string, onClosed: () => void): Promise<boolean> => {
  try {
    const { Browser } = await import('@capacitor/browser');
    const handle = await Browser.addListener('browserFinished', () => { void handle.remove(); onClosed(); });
    await Browser.open({ url });
    return true;
  } catch {
    return false;
  }
};

const base64 = (blob: Blob): Promise<string> => new Promise((ok, fail) => {
  const reader = new FileReader();
  reader.onerror = () => fail(reader.error);
  reader.onload = () => ok(String(reader.result).replace(/^data:[^,]*,/, ''));
  reader.readAsDataURL(blob);
});

/**
 * The phone's own share sheet for a picture or a video. A web view cannot hand a file to
 * `navigator.share` on Android and cannot download one on either system, so the file is written to
 * the app's cache and shared from there.
 */
export const shareFileOutside = async (file: File, title: string, text: string): Promise<'shared' | 'cancelled'> => {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const written = await Filesystem.writeFile({ path: file.name, data: await base64(file), directory: Directory.Cache });
  try {
    await Share.share({ title, text, files: [written.uri] });
    return 'shared';
  } catch {
    return 'cancelled';
  }
};

/** The phone's own share sheet for a line of text and a link. False when it could not open. */
export const shareTextOutside = async (title: string, text: string, url: string): Promise<boolean> => {
  try {
    const { Share } = await import('@capacitor/share');
    await Share.share({ title, text, url });
    return true;
  } catch (error) {
    // Closing the sheet is an answer, not a failure: do not fall through to "copied".
    return /cancel/i.test(error instanceof Error ? error.message : String(error));
  }
};
