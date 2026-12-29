// Builds the page for a suite that needs its own addresses in it. `vars` go on top of the environment
// (CHANNEL, VITE_…); FUTA_OUT (web/vite.config.ts) decides the folder, unless `args` names one.
import { spawn } from 'node:child_process';

export const buildPage = (vars: NodeJS.ProcessEnv, args: readonly string[] = []): Promise<void> => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts', ...args], {
    env: { ...process.env, ...vars },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => { err += String(d); });
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`the page did not build: ${err}`))));
});
