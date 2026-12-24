// A BROWSER THAT FORBIDS STORAGE (2026-12-24). With "block all cookies" on, or with the game shown inside
// another site, merely naming `localStorage` throws, and FUTASAKU never started. There the page gets a
// memory of its own instead: everything plays as always, and what a browser would have kept is forgotten
// when the page closes. Where storage works, nothing here does anything.
type Keep = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'clear'> & { readonly length: number };

export const visitStorage = (): Keep => {
  const kept = new Map<string, string>();
  return {
    getItem: (k) => kept.get(String(k)) ?? null,
    setItem: (k, v) => { kept.set(String(k), String(v)); },
    removeItem: (k) => { kept.delete(String(k)); },
    key: (i) => [...kept.keys()][i] ?? null,
    clear: () => { kept.clear(); },
    get length() { return kept.size; },
  };
};

/** Gives `scope` a memory for each storage it may not touch. Returns the ones it replaced. */
export const standInForStorage = (scope: object = globalThis): string[] => {
  const replaced: string[] = [];
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try { void (scope as Record<string, unknown>)[name]; } catch {
      try { Object.defineProperty(scope, name, { value: visitStorage(), configurable: true }); replaced.push(name); } catch { /* nothing more can be done */ }
    }
  }
  return replaced;
};
standInForStorage();
