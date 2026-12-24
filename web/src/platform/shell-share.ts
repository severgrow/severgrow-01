// SHARING INSIDE THE ANDROID APP (2026-12-24). Android's WebView has no `navigator.share` and lets a
// page's downloads fall on the floor, so in the app "Share" on a result, a player card or a replay, and
// "Save video", did nothing at all. The app carries Capacitor's Share and Filesystem plugins: this gives
// the page the same two functions a phone's browser has, once, and every Share key in the game works
// unchanged. The iPhone's WebView has them already; the website is never touched.
import { platformKind } from './platform.js';

type SharePlugins = {
  Share?: { share?: (o: { title?: string; text?: string; url?: string; files?: string[] }) => Promise<unknown> };
  Filesystem?: { writeFile?: (o: { path: string; data: string; directory: 'CACHE'; recursive: boolean }) => Promise<{ uri: string }> };
};
type Page = { navigator?: { share?: unknown; canShare?: unknown }; Capacitor?: { Plugins?: SharePlugins } };

/** One picture or film is a few MB; a file is handed to the app as text, so nothing enormous. */
const MOST_BYTES = 64 * 1024 * 1024;

const base64 = async (file: Blob): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** The name a browser gives a share the player closed: the game already keeps quiet about that one. */
const closed = (): Error => Object.assign(new Error('Share cancelled'), { name: 'AbortError' });

/** Gives the page `navigator.share` in the Android app. False where there is nothing to do. */
export const installShellShare = (scope: object = globalThis): boolean => {
  const page = scope as Page, plugins = page.Capacitor?.Plugins, nav = page.navigator;
  const share = plugins?.Share?.share;
  if (platformKind(scope) !== 'android' || !nav || typeof nav.share === 'function' || typeof share !== 'function') return false;
  const write = plugins?.Filesystem?.writeFile;
  const takes = (d?: ShareData): boolean => !d?.files?.length
    || (typeof write === 'function' && d.files.every((f) => f.size > 0 && f.size <= MOST_BYTES));
  const give = async (d: ShareData = {}): Promise<void> => {
    if (!takes(d)) throw new TypeError('These files cannot be shared');
    const files: string[] = [];
    // (the phone clears its cache folder by itself; the same name simply replaces the last one)
    for (const f of d.files ?? []) files.push((await write!({ path: `share/${f.name}`, data: await base64(f), directory: 'CACHE', recursive: true })).uri);
    try {
      await share({ ...(d.title ? { title: d.title } : {}), ...(d.text ? { text: d.text } : {}), ...(d.url ? { url: d.url } : {}), ...(files.length ? { files } : {}) });
    } catch (error) {
      if (/cancel/i.test(String((error as { message?: unknown })?.message ?? error))) throw closed();
      throw error;
    }
  };
  for (const [name, value] of [['share', give], ['canShare', takes]] as const) Object.defineProperty(nav, name, { value, configurable: true });
  return true;
};
