// The essentials sheet stays legible over a lit menu, including Large text and landscape phones.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { seedSeen, seedSettings } from './helpers/settings-seed.js';

await new Promise<void>((resolve, reject) => {
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts'], {
    // VITE_ACCOUNTS forces the real Account group on this local build (mount.ts's own test door).
    // The group is what makes the Settings plate taller than a 320x568 screen in production, so the
    // suite must photograph the same sheet the player gets — not a shorter test-only one.
    env: { ...process.env, CHANNEL: 'futa05', VITE_DUEL_API_URL: 'http://127.0.0.1:9',
      VITE_SUPABASE_URL: 'http://127.0.0.1:9', VITE_SUPABASE_ANON_KEY: 'local-visual-check', VITE_ACCOUNTS: 'on' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  child.on('error', reject);
  child.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`Build failed: ${code}`)));
});
const server = await preview({ configFile: 'web/vite.config.ts', preview: { host: '127.0.0.1', port: 4258, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
if (process.env.SHOTS) mkdirSync(process.env.SHOTS, { recursive: true });
try {
  for (const [width, height, largeText] of [[320, 568, false], [320, 568, true], [360, 640, false], [844, 390, false], [844, 390, true], [1280, 800, false]] as const) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 900 });
    // The account group is the reason the 320px sheet scrolls in production. Google is switched on
    // in the real project; this device remembers that, so no network is needed to paint the group.
    await page.addInitScript(() => { try { localStorage.setItem('futa05:futasaku.auth.google-on.v1', '1'); } catch { /* storage blocked */ } });
    await seedSeen(page); await seedSettings(page, { largeText, sound: false, soundOn: false, soundChosenAt: 4102444800000, music: false });
    await page.goto('http://127.0.0.1:4258/');
    // Loading the HTML does not mean asynchronous game/account modules have mounted. This suite
    // measures the real, tall Settings sheet, rather than racing an unbound menu control.
    await page.waitForFunction(() => (window as any).__severgrow?.ready?.() === true);
    await page.waitForSelector('#acct-settings', { state: 'attached' });
    // The initial cover can outlive module readiness. Never certify a black launch frame as
    // a readable Settings screenshot; open only once the real first composition is revealed.
    await page.waitForFunction(()=>{const cover=document.getElementById('boot-cover');return !cover||cover.hidden;});
    await page.locator('#menu-settings').click();
    await page.waitForTimeout(450);
    // Font/layout work can set data-scroll late on a busy runner. Check the settled cue,
    // with the same opacity limits below, rather than photographing halfway through it.
    await page.waitForFunction(()=>{
      const panel=document.getElementById('sheet-settings')!;
      const fade=panel.querySelector('.sheet-fade');
      const opacity=fade?Number(getComputedStyle(fade).opacity):0;
      const more=panel.scrollHeight-panel.clientHeight-panel.scrollTop>2;
      return more?panel.dataset.scroll==='1'&&opacity>.5:panel.dataset.scroll==='0'&&opacity<.1;
    }).catch(async error => {
      const state=await page.evaluate(()=>{
        const panel=document.getElementById('sheet-settings')!,fade=panel.querySelector('.sheet-fade');
        return {hidden:panel.hidden,scrollHeight:panel.scrollHeight,clientHeight:panel.clientHeight,
          scrollTop:panel.scrollTop,scrollState:panel.dataset.scroll,fade:fade?getComputedStyle(fade).opacity:null};
      });
      console.error(`FAIL Settings ${width}x${height}${largeText?' Large text':''} scroll readiness: ${JSON.stringify(state)}`);
      throw error;
    });
    const geometry = await page.evaluate(() => {
      const panel = document.getElementById('sheet-settings')!;
      const bounds = panel.getBoundingClientRect();
      const controls = [...panel.querySelectorAll<HTMLElement>('button,input')].filter((e) => e.offsetParent && !e.closest('[hidden]'));
      const fade = panel.querySelector<HTMLElement>('.sheet-fade');
      return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, panel: bounds.toJSON(),
        alpha: Number(getComputedStyle(panel).backgroundColor.match(/[\d.]+/g)?.[3] ?? 1),
        controls: controls.map((e) => {
          // The stats switch has a 28px face inside a separately clickable native label.
          // A switch row (Full screen on a computer, and the rest) is pressed by its whole label row.
          const target = e.id === 'share-stats' ? e.closest('label') ?? e
            : e.matches('.switch-row > input') ? e.closest('label') ?? e : e;
          return { id: e.id || e.getAttribute('data-setting') || e.textContent, box: target.getBoundingClientRect().toJSON() };
        }),
        hand: document.getElementById('hand-side-seg')!.getBoundingClientRect().toJSON(),
        scroll: { scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight, scrollTop: panel.scrollTop },
        scrollState: panel.dataset.scroll ?? '',
        fade: fade ? { opacity: Number(getComputedStyle(fade).opacity), box: fade.getBoundingClientRect().toJSON() } : null,
        account: !!document.getElementById('acct-settings') };
    });
    assert(await page.locator('#sheet-settings').evaluate(el=>getComputedStyle(el).visibility==='visible'&&Number(getComputedStyle(el).opacity)>.9),'the inspected sheet is actually painted');
    assert(geometry.scrollWidth <= width, 'no horizontal page overflow');
    assert(geometry.alpha >= 0.85, 'lit keys behind Settings do not wash through the controls');
    assert(geometry.panel.top >= 0 && geometry.panel.bottom <= height, 'the sheet fits the viewport');
    assert(geometry.hand.bottom <= geometry.panel.bottom - 4, `Hand side is visible without discovering a hidden scroll area: ${JSON.stringify(geometry)}`);
    const overflows = geometry.scroll.scrollHeight - geometry.scroll.clientHeight > 2;
    if (width === 320) {
      // THE REAL 320x568 CASE (owner, 2026-10-26): with the Account group on the sheet, content
      // goes past the plate's bottom. The last visible row must never look like the whole row: a
      // fade sits at the edge and the sheet says it has more.
      assert(geometry.account, 'the Account group is on the 320px sheet (the case the sweep caught)');
      assert(overflows, 'the 320px sheet really has more below the fold');
      assert(geometry.scrollState === '1', 'the 320px sheet signals that it continues');
      assert(geometry.fade && geometry.fade.opacity > 0.5, 'a cut row fades into the bottom edge');
      assert(geometry.fade.box.bottom >= geometry.panel.bottom - 25, 'the fade reaches the plate edge');
    } else if (overflows) {
      assert(geometry.scrollState === '1', 'a plate with more below says so');
      assert(geometry.fade && geometry.fade.opacity > 0.5, 'a cut row fades into the bottom edge');
    } else {
      assert(geometry.scrollState === '0' && (!geometry.fade || geometry.fade.opacity < 0.1), 'a sheet that fits shows no false scroll cue');
    }
    for (const { id, box } of geometry.controls) {
      assert(box.left >= geometry.panel.left && box.right <= geometry.panel.right, `${id}: fits sheet width`);
      assert(box.height >= 44 || id === 'sound' || id === 'vibration' || id === 'reduceMotion' || id === 'largeText' || id === 'guide', `${id}: 44px button target`);
    }
    // A SWITCH STAYS ON ITS LABEL'S LINE (0.9 polish, 2026-12-04). A long label ("Share anonymous
    // usage stats") used to push its switch onto a line of its own at 320px, so it sat under the
    // label, apart from the words it answers. The label now wraps inside its half of the row and the
    // switch stays beside it, on the right, at full size.
    const switches = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#sheet-settings .row')]
      .filter((row) => row.getClientRects().length && row.querySelector(':scope > input[type="checkbox"]'))
      .map((row) => {
        const label = row.querySelector(':scope > span')!.getBoundingClientRect();
        const knob = row.querySelector(':scope > input')!.getBoundingClientRect();
        const box = row.getBoundingClientRect();
        return { name: row.textContent!.trim(), beside: knob.left >= label.right && knob.top < label.bottom && knob.bottom > label.top, right: Math.round(box.right - knob.right), w: knob.width, h: knob.height };
      }));
    assert(switches.length >= 4, `the sheet has its switch rows (${switches.length})`);
    for (const s of switches) {
      assert(s.beside, `${s.name}: the switch sits beside its label, not under it (${JSON.stringify(s)})`);
      assert(s.right === switches[0]!.right && s.right >= 0 && s.right <= 4 && s.w === 52 && s.h === 28, `${s.name}: the switch keeps its column and size (${JSON.stringify(s)})`); // 52 since 2026-12-13: the slide switch (owner, "Do all 8 of the ideas")
    }
    // SPEED IS NOT OFFERED WHERE IT CANNOT BE KEPT (owner, 2026-11-15: "remove the Speed control
    // instead — don't show a setting that doesn't stick"). `speed` is a fixed default on these
    // channels (logic/settings.ts), so the whole row is gone from this sheet: no layout box (so no
    // stray gap, no tab stop) and no words for a screen reader to announce.
    const speed = await page.evaluate(() => {
      const seg = document.getElementById('speed-seg');
      const row = seg?.closest('.row') as HTMLElement | null;
      return {
        box: seg ? seg.getClientRects().length : 0,
        row: row?.getBoundingClientRect().height ?? 0,
        spoken: /(^|\n)\s*Speed\s*($|\n)/.test(document.getElementById('sheet-settings')!.innerText),
      };
    });
    assert.equal(speed.box, 0, 'the Speed control has no box on the product sheet');
    assert.equal(speed.row, 0, 'the Speed row leaves no empty gap in the sheet');
    assert(!speed.spoken, 'the Speed row is not announced on the product sheet');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settings-${width}x${height}${largeText ? '-large' : ''}.png` });
    // When extra account controls make the sheet scroll, its title and close key must stay above rows.
    await page.evaluate(async () => {
      const panel=document.getElementById('sheet-settings')!;
      panel.scrollTop=panel.scrollHeight;
      // Assert the next painted state, rather than assuming software rendering delivers a
      // scroll event inside 80ms. No cue threshold or production timing is relaxed.
      await new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
    });
    const sticky = await page.evaluate(() => {
      const title = document.querySelector('#sheet-settings .sheet-head')!;
      const panel = document.getElementById('sheet-settings')!;
      return { title: title.getBoundingClientRect().toJSON(), panel: panel.getBoundingClientRect().toJSON(), z: getComputedStyle(title).zIndex,
        scrollState: panel.dataset.scroll ?? '', scrollTop: panel.scrollTop, maxScroll: panel.scrollHeight - panel.clientHeight };
    });
    assert(sticky.title.top >= sticky.panel.top && Number(sticky.z) > 0, 'scrolling controls cannot paint over the sticky title');
    if (sticky.maxScroll > 2) {
      assert(Math.abs(sticky.scrollTop-sticky.maxScroll)<=2,`the fixture actually reached the end: ${JSON.stringify(sticky)}`);
      assert(sticky.scrollState === '0', `at the true end the scroll cue stands down: ${JSON.stringify(sticky)}`);
    }
    console.log(`PASS Settings ${width}x${height}${largeText ? ' Large text' : ''}: readable glass, visible Hand side, stable title`);
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
