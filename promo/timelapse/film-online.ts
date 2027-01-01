// Films one real online match from both seats: the two pages play through the game's own server, running here in memory.
//   (cwd: the old worktree)  tsx film-online.ts <worktree> <work> <tall|wide> <preview|full>
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { camera, MEASURE, openScene } from './engine.js';
import { STAGE } from './frame.js';
const [tree = '', work = '', stageName = 'tall', mode = 'preview'] = process.argv.slice(2);
const wide = stageName === 'wide', full = mode === 'full', HEX = STAGE[stageName as 'tall'].hex;
process.env.PW_CHROMIUM = '/opt/pw-browsers/chromium';
const at = (p: string) => pathToFileURL(`${tree}/${p}`).href;
const H: any = await import(at('web/e2e/helpers/local-duel.ts')), L: any = await import(at('src/bots/levels.ts')), E: any = await import(at('src/engine/index.ts'));
const duel = await H.startLocalDuel({ port: wide ? 4392 : 4391 });
const lookAt = (seat: number) => duel.api.getState(match.guests[seat].token, match.matchId).then((r: any) => r.player);
const match = await duel.newMatch();
let step = 0;
/** One whole turn, move by move, exactly as that player's app would send it. Prefers a move that cuts. */
const turn = async () => {
  const seat = (await lookAt(0)).legalActions.length ? 0 : 1;
  for (;;) {
    const v = await lookAt(seat); if (!v.legalActions.length) return seat;
    const action = L.chooseLevelAction(v.view, 7, 1000 + step);
    await duel.api.submitAction(match.guests[seat].token, match.matchId, { expectedRevision: v.revision, requestId: `promo-${step++}`, actions: [action] });
  }
};
const film = async (seat: number, id: string) => {
  const guest = match.guests[seat], k = full ? HEX / Number(process.argv[6 + seat] ?? (wide ? 50 : 38)) : 1, browser = await camera(k);
  const s = await openScene(browser, { origin: duel.origin, w: wide ? 1280 : 430, h: wide ? 720 : 860, touch: !wide, k, epoch: new Date().toISOString(),
    init: `(() => { try { const K = ${JSON.stringify([H.IDENTITY_KEY ?? 'futa05:severgrow.duel.identity.v1', H.SESSION_KEY ?? 'futa05:severgrow.duel.session.v1'])};
      localStorage.setItem(K[0], ${JSON.stringify(JSON.stringify({ token: guest.token, playerId: guest.playerId, displayName: guest.displayName, kind: 'guest' }))}); localStorage.setItem(K[1], ${JSON.stringify(JSON.stringify({ token: guest.token, matchId: match.matchId, seat }))});
      localStorage.setItem('futa05:severgrow.duel.firstCard.v1', '1'); localStorage.setItem('futa05:severgrow.settings.v1', JSON.stringify({ sound: false, music: false, coach: false, speed: 'normal', reduceMotion: false, eyeCandy: true, autoSkip: false })); } catch {} })()` });
  const seen = (sel: string) => `(() => { const e = document.querySelector('${sel}'); return e && !e.hidden && e.getClientRects().length > 0; })()`;
  await s.run(60, 25); await s.until(seen('#menu-online')); await s.eval(`document.getElementById('menu-online').click()`); await s.until(seen('#online-hub'));
  await s.run(20, 20); await s.eval(`document.getElementById('online-first-ok')?.click()`);
  await s.until(`document.querySelector('#online-matches li[data-match-id]')`, 2500).catch(async (e) => { await s.shot(`${work}/t/online-fail.png`); console.log(s.errors, s.refused, await s.eval(`JSON.stringify(Object.entries(localStorage)).slice(0, 900)`)); throw e; });
  await s.until(`document.querySelector('#online-matches li[data-match-id="${match.matchId}"]')`); await s.eval(`document.querySelector('#online-matches li[data-match-id="${match.matchId}"]').click()`);
  await s.until(seen('#duel-hud'));
  const dir = `${work}/cap/${stageName}-${process.env.TAKE ?? mode}/${id}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  // the other player's turn plays back on this phone, as it does for everybody: film from its first move
  const skip = full ? 130 : 0, frames = full ? 360 : 330; await s.run(skip, 3);
  const places: unknown[] = []; let first: any = null;
  for (let f = 0; f < frames; f++) if (full || f % 15 === 0) { await s.shot(`${dir}/${String(f).padStart(4, '0')}.png`); places.push(await s.eval(MEASURE)); first ??= places[0]; } else await s.run(1, 2);
  writeFileSync(`${dir}/place.json`, JSON.stringify({ w: wide ? 1280 : 430, h: wide ? 720 : 860, k, places })); console.log(id, 'seat', seat, JSON.stringify(first), s.errors[0] ?? '');
  await browser.close();
};
for (let i = 0; i < 12; i++) await turn();
const a = await turn(); await film(1 - a, '17-online-a');
const b = await turn(); await film(1 - b, '17-online-b');
await duel.close(); process.exit(0);
