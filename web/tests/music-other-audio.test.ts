// WHEN THE GAME ASKS WHETHER THE PHONE IS ALREADY PLAYING SOMETHING (owner, 2026-12-13: "If
// possible detect if device is playing music from different apps and then auto turn off the
// music"). Only an app shell can answer (platform.ts), so on the website there is nothing to ask and
// nothing is listened for. In a shell the game asks when it is told to: when the player comes back
// to it, and when the shell says the answer may have changed. Never on a timer.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { otherAudio } from '../src/music/other-audio.js';

const scope = (o: { shell: boolean; playing?: boolean }) => {
  const heard = new Map<string, (() => void)[]>();
  const listen = (where: string) => (type: string, fn: () => void) => void heard.set(`${where}:${type}`, [...(heard.get(`${where}:${type}`) ?? []), fn]);
  const document = { visibilityState: 'visible', addEventListener: listen('document') };
  let asked = 0;
  return {
    heard, document, asked: () => asked,
    fire: (key: string) => heard.get(key)?.forEach((fn) => fn()),
    Capacitor: {
      isNativePlatform: () => o.shell, getPlatform: () => 'ios',
      Plugins: { FutasakuAudio: { otherAudioPlaying: async () => { asked++; return { playing: o.playing ?? false }; } } },
    },
    addEventListener: listen('window'),
  };
};

describe('asking the phone about its own music', () => {
  it('the website has nobody to ask: no question, no listener', () => {
    const web = scope({ shell: false });
    expect(otherAudio(web)).toBeUndefined();
    expect(otherAudio({})).toBeUndefined();
    expect(web.heard.size).toBe(0);
    expect(web.asked()).toBe(0);
  });
  it('an app shell passes the phone\'s answer on', async () => {
    expect(await otherAudio(scope({ shell: true, playing: true }))!.playing()).toBe(true);
    expect(await otherAudio(scope({ shell: true, playing: false }))!.playing()).toBe(false);
  });
  it('asks again when the player comes back to the game, and when the shell says so', () => {
    const app = scope({ shell: true });
    let again = 0;
    otherAudio(app)!.changed(() => { again++; });
    expect([...app.heard.keys()].sort()).toEqual(['document:visibilitychange', 'window:futasaku:audio']);
    app.document.visibilityState = 'hidden';
    app.fire('document:visibilitychange');
    expect(again, 'leaving is not a reason to ask').toBe(0);
    app.document.visibilityState = 'visible';
    app.fire('document:visibilitychange');
    expect(again).toBe(1);
    app.fire('window:futasaku:audio');
    expect(again).toBe(2);
  });
  it('never on a timer or a frame, and the game is wired to it in one line', () => {
    const src = readFileSync(join(import.meta.dirname, '../src/music/other-audio.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    const main = readFileSync(join(import.meta.dirname, '../src/main.ts'), 'utf8');
    expect(main).toMatch(/otherAudio: otherAudio\(\),/);
  });
});
