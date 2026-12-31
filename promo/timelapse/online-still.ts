// Two real browsers playing each other through the game's own server code, running here in memory only.
//   (cwd: the old worktree)  tsx online-still.ts <worktree> <out folder>
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { measure } from './stage.js';
const [tree = '', out = ''] = process.argv.slice(2);
process.env.PW_CHROMIUM = '/opt/pw-browsers/chromium';
const at = (p: string) => pathToFileURL(`${tree}/${p}`).href;
const H: any = await import(at('web/e2e/helpers/local-duel.ts'));
const L: any = await import(at('src/bots/levels.ts'));
const duel = await H.startLocalDuel({ port: 4391 });
const fits: Record<string, unknown> = {};
try {
  const match = await duel.newMatch();
  const phone = { viewport: { width: 430, height: 860 }, hasTouch: true, isMobile: true };
  // the moves go to the server as each player's own app sends them, whole turns at a time
  let sent = 0;
  for (let step = 0; step < 90 && sent < Number(process.argv[4] ?? 9); step++) {
    const views = await Promise.all([0, 1].map((s) => duel.api.getState(match.guests[s].token, match.matchId).then((r: any) => r.player)));
    const seat = views.findIndex((v: any) => v.legalActions.length > 0);
    if (seat < 0) break;
    const v = views[seat];
    if (v.view.phase === 'DRAW') sent++;
    const action = L.chooseLevelAction(v.view, 6, 1000 + step);
    await duel.api.submitAction(match.guests[seat].token, match.matchId, { expectedRevision: v.revision, requestId: `promo-${step}`, actions: [action] });
  }
  const seats = await Promise.all([0, 1].map((s) => H.openSeat(duel, match, s, phone)));
  await Promise.all(seats.map(async (s: any, i: number) => {
    await s.page.addInitScript('window.__name = (f) => f;');
    await H.openDuel(s, match.matchId); await s.page.waitForTimeout(2500);
    // the other player's last turn plays back first, as it does for everybody; wait for it to end
    await s.page.waitForFunction(() => !/Replaying/.test(document.body.innerText), undefined, { timeout: 25000 }).catch(() => console.log('still replaying', i)); await s.page.waitForTimeout(1500);
    await s.page.evaluate('window.__name = (f) => f');
    fits[`x-online-${i}`] = await measure(s.page);
    // the helper's phone has plain pixels; ask the browser itself for the same page two and a half times as sharp
    const cdp = await s.context.newCDPSession(s.page);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 430, height: 860, scale: 2.5 } });
    writeFileSync(`${out}/x-online-${i}.png`, Buffer.from(shot.data, 'base64'));
  }));
  console.log(JSON.stringify(fits));
  writeFileSync(`${out}/fits-online.json`, JSON.stringify(fits));
} finally { await duel.close(); }
process.exit(0);
