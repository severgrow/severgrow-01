// WHAT THE BUILT PAGE ASKS FOR EARLY (vite.config.ts, the `planet-launch-preload` step).
// The menu needs two lazy modules at first paint: the planet and the lobby that draws it. Given
// the finished bundle, this names their files AND every file those import at once, because the
// bundler may give a lazy module a tiny file of its own that only points at the real code (it did:
// from then on the page asked early for a 75-byte pointer, and the lobby's real code came with the
// second batch). web/tests/launch-preload.test.ts.

type Chunk = { type: 'chunk'; fileName: string; facadeModuleId?: string | null; imports?: string[] };
type Output = Chunk | { type: 'asset'; fileName: string };

/**
 * The files to ask for early: each chunk that stands for a `wanted` module, then everything it
 * imports statically, however deep. `already(file)` says the page asks for that file anyway.
 */
export const launchPreloads = (bundle: Record<string, Output>, wanted: RegExp, already: (file: string) => boolean): string[] => {
  const chunks = new Map<string, Chunk>();
  for (const out of Object.values(bundle)) if (out.type === 'chunk') chunks.set(out.fileName, out);
  const seen = new Set<string>();
  const files: string[] = [];
  const take = (file: string): void => {
    const chunk = chunks.get(file);
    if (!chunk || seen.has(file)) return;
    seen.add(file);
    if (!already(file)) files.push(file);
    for (const next of chunk.imports ?? []) take(next);
  };
  for (const chunk of chunks.values()) if (wanted.test(chunk.facadeModuleId ?? '')) take(chunk.fileName);
  return files;
};

/**
 * The file of an entry the page starts by itself (sphere/warm-entry.ts): the one chunk that stands
 * for the `wanted` module, or null when the build has none.
 */
export const entryFile = (bundle: Record<string, Output>, wanted: RegExp): string | null => {
  for (const out of Object.values(bundle)) if (out.type === 'chunk' && wanted.test(out.facadeModuleId ?? '')) return out.fileName;
  return null;
};

/**
 * WRITE THE PAGE'S STARTER INTO THE PAGE (sphere/warm-entry.ts; the story is in
 * web/src/sphere/sphere-warm.ts). Not a file of its own: one more early download changes the order
 * every other one arrives in, and on a server that shares a slow link evenly the stylesheet, and
 * with it the first paint, came 0.45 s later for a 2 kB file (measured 2026-12-14). So its code
 * goes at the very END of the document, where nothing waits behind it: every download and every
 * byte before it are exactly what they were. It must stand alone (no import, no export) and must
 * not be able to end its own tag; the build fails otherwise.
 */
export const inlineStarter = (html: string, code: string): string => {
  const body = code.trim();
  if (!body) throw new Error('the page starter is empty');
  if (/<\/script|<!--/i.test(body)) throw new Error('the page starter contains text that would end its own script tag');
  if (/\bimport\s*[({"'.]|\bexport\s*[{*]|\bexport\s+(?:default|const|let|var|function|class)\b/.test(body)) throw new Error('the page starter must stand alone: it imports or exports');
  const at = html.lastIndexOf('</body>');
  if (at < 0) throw new Error('the page has no </body> to put its starter before');
  return `${html.slice(0, at)}<script>(function(){"use strict";${body}})()</script>\n  ${html.slice(at)}`;
};
