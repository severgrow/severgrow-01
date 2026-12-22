// THE WAY OUT IS NEVER UNDER THE NOTCH (owner, 2026-12-12: "Make sure x button that closes current
// window is visible on all phones, on iPhone 15 pro it could be behind the notch and not visible -
// player is stuck can't go back - should never happen").
//
// The cause was one habit, repeated: a floating window capped at "the screen's height minus a few
// pixels". A notched phone's installed app keeps the window above the home bar and the Dynamic
// Island sits over the top 59px, so a full window ran past the top of the screen and its Close key
// went with it. The behaviour is proven in a real browser with a simulated notch
// (web/e2e/notch-clearance.ts); this file keeps the habit from coming back in any stylesheet.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { styleSource } from './helpers/style-source.js';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
// Tools and pages that are not the game's windows.
const SKIP = new Set(['studio', 'art-lab', 'lab-mode', 'experimental', 'admin', 'fonts']);
const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return SKIP.has(name) ? [] : sources(path);
  return /\.(css|ts)$/.test(name) ? [path] : [];
});
const files = sources(SRC).map((path) => ({ path: path.slice(SRC.length), text: readFileSync(path, 'utf8') }));
const css = styleSource();

describe('a window never grows under the notch', () => {
  it('no stylesheet caps a window at a bare "screen height minus pixels"', () => {
    const bare = /max-height:\s*calc\(\s*100[a-z]*vh\s*-\s*[\d.]+px\s*\)/g;
    const found = files.flatMap((f) => [...f.text.matchAll(bare)].map((m) => `${f.path}: ${m[0]}`));
    expect(found).toEqual([]);
  });

  it('the two caps give up the notch and the home bar, and are the old 20px / 32px without them', () => {
    expect(css).toContain('--safe-top: env(safe-area-inset-top, 0px);');
    expect(css).toContain('--safe-bottom: env(safe-area-inset-bottom, 0px);');
    expect(css).toContain('--window-max-h: calc(100dvh - max(10px, var(--safe-top) + 8px, var(--window-top-clear, 0px)) - max(10px, var(--safe-bottom)));');
    expect(css).toContain('--dialog-max-h: calc(100dvh - 2 * max(16px, var(--safe-top) + 8px, var(--safe-bottom)));');
  });

  it('every sheet stands on the home bar and stops below the notch', () => {
    const rule = /html\.futasaku-product \.sheet:not\(#sheet-menu\):not\(\.confirm-sheet\) \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('bottom: max(10px, env(safe-area-inset-bottom));');
    expect(rule).toContain('max-height: var(--window-max-h);');
    const pause = /\n#sheet-menu \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(pause).toContain('max-height: min(94dvh, var(--window-max-h));');
    const confirm = /\n\.sheet\.confirm-sheet \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(confirm).toContain('max-height: var(--window-max-h);');
  });

  it('a centred dialog clears the larger inset on both sides', () => {
    expect(css).toMatch(/bottom: auto;\s*max-height: var\(--dialog-max-h\);/);
    // The report and account windows take their cap from the one shared window (ui/window-head.ts,
    // 2026-12-22), which also keeps a tall one below the corner logo.
    expect(files.find((f) => f.path === 'ui/window-head.ts')!.text)
      .toContain('max-height:min(var(--dialog-max-h, calc(100dvh - 32px)), calc(100dvh - 2 * var(--window-top-clear, 0px)));');
    for (const [path, root] of [['feedback/mount.ts', '.fb-glass'], ['accounts/mount.ts', '.acct-glass']] as const) {
      const text = files.find((f) => f.path === path)!.text;
      expect(text, path).toContain(`windowCss('${root}')`);
      expect(text, `${path} sets no cap of its own`).not.toMatch(/\.(?:fb|acct)-glass \{[^}]*max-height/);
    }
  });

  it('while the corner logo shows, a window stops below it (the logo is drawn above every window)', () => {
    const branding = files.find((f) => f.path === 'player/branding.css')!.text;
    expect(branding).toContain('html.futa04-branding.brand-mark {\n  --window-top-clear: calc(var(--futasaku-logo-top, 16px) + var(--futasaku-logo-height, 22px) + 8px);\n}');
    // ...and only while it shows: the Planet (its own header mark) and the install invitation hide it.
    expect(branding).toMatch(/\.brand-mark\.has-planet-screen,\s*html\.futa04-branding\.brand-mark\.has-install-prompt \{ --window-top-clear: 0px; \}/);
  });

  it('a sheet\'s title bar, where its Close key lives, stays put while the sheet scrolls', () => {
    expect(css).toMatch(/html\.futasaku-product \.sheet \.sheet-head \{ position: sticky;/);
    expect(/\n\.sheet-head \{([^}]*)\}/.exec(css)?.[1] ?? '').toMatch(/position: sticky;\s*top: 0;/);
  });
});
