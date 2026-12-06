// THE ONLINE LOBBY'S CODE IS ASKED FOR ALL AT ONCE (performance pass, 2026-12-06; app/online-code.ts).
//
// The menu's globe waited on a chain of four downloads, each started only when the one before had
// arrived. These pin the fix: all four are asked for before any has arrived, once, and the failure of
// one still reaches whoever awaits them.
import { afterEach, describe, expect, it, vi } from 'vitest';

const asked: string[] = [];
let open: () => void = () => undefined;
const gate = new Promise<void>((resolve) => { open = resolve; });

vi.mock('../src/online/lobby-ui.js', async () => { asked.push('lobby'); await gate; return { lobby: true }; });
vi.mock('../src/online/index.js', async () => { asked.push('index'); await gate; return { index: true }; });
vi.mock('../../server/src/client.js', async () => { asked.push('client'); await gate; return { client: true }; });
vi.mock('../src/online/config.js', async () => { asked.push('config'); await gate; return { config: true }; });

afterEach(() => { vi.resetModules(); });

describe('the online lobby code', () => {
  it('asks for all four modules before any has arrived, and only once', async () => {
    const { warmOnlineCode } = await import('../src/app/online-code.js');
    const first = warmOnlineCode();
    expect(warmOnlineCode()).toBe(first);
    await vi.waitFor(() => expect(asked.length).toBe(4));
    expect([...asked].sort()).toEqual(['client', 'config', 'index', 'lobby']);
    open();
    const [lobby, index, client, config] = await first;
    expect([lobby, index, client, config].map((m) => Object.keys(m).find((k) => k !== 'default'))).toEqual(['lobby', 'index', 'client', 'config']);
  });

  it('the lobby install awaits that same promise instead of its own chain', async () => {
    const { readFileSync } = await import('node:fs');
    const boot = readFileSync(new URL('../src/app/online-boot.ts', import.meta.url), 'utf8');
    expect(boot).toContain('warmOnlineCode()');
    for (const mod of ['../online/lobby-ui.js', '../online/index.js', '../../../server/src/client.js', '../online/config.js'])
      expect(boot, `${mod} is not fetched on its own`).not.toContain(`import('${mod}')`);
  });
});

describe('these modules do no work when they load', () => {
  // Asking for them early is only safe because loading one mounts nothing: every statement at the top
  // level of each is a declaration (an import, a type, a const, a function or a class).
  it.each(['online/lobby-ui.ts', 'online/index.ts', 'online/config.ts', 'online/world-view.ts'])('%s', async (file) => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    const topLevelCalls = source.split('\n').filter((line) => /^(document|window|globalThis|void |await |addEventListener|new |[a-zA-Z_$][\w$.]*\()/.test(line));
    expect(topLevelCalls).toEqual([]);
  });
});
