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
