// A SUITE THAT PLAYS TO A WIN, ON THE IPHONE'S BROWSER ENGINE. On Linux that engine draws with Skia, and now
// and then its page process dies on Skia's own check while a win is drawn (docs/PERFORMANCE-RELIABILITY-2026-11.md,
// "each one named": win-scene, short-course). Page code cannot reach that, and an iPhone or a Mac draws with Core
// Graphics instead; .github/workflows/apple-engine.yml plays the same wins there.
//
// So when, and only when, the engine's own process died on Linux, the suite is played again once, and says so.
// Any failed check, page error or silence fails at once, and so does a second death.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ENGINE_DIED = /(?:Target|Page) crashed/;
export const playAgain = (code: number, log: string, platform: string, round: number): boolean =>
  code !== 0 && round === 1 && platform === 'linux' && ENGINE_DIED.test(log);

const play = (file: string): Promise<{ code: number; log: string }> => new Promise((done) => {
  const child = spawn(process.execPath, [...process.execArgv, file], { env: { ...process.env, PW_ENGINE: 'webkit' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d: Buffer) => { log += d; process.stdout.write(d); });
  child.stderr.on('data', (d: Buffer) => { log += d; process.stderr.write(d); });
  child.on('close', (code) => done({ code: code ?? 1, log }));
});

export const onIphoneEngine = async (suite: string): Promise<void> => {
  const file = fileURLToPath(new URL(`../${suite}.ts`, import.meta.url));
  let round = 1, end = await play(file);
  if (playAgain(end.code, end.log, process.platform, round)) {
    console.log(`::notice title=${suite}::the Linux build of the iPhone engine died while drawing (not the page); played again once`);
    round++; end = await play(file);
  }
  process.exit(end.code);
};
