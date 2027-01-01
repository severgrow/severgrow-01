// WINNING AS A SCENE (owner, 2026-12-22: "Your land takes over the whole screen first, and the numbers
// come after"). Its switch: WIN_SCENE_LIVE in switches.ts.
//
// One canvas over the match, painted with the board's own pictures on the board's own grid, so the first
// ring grows out of the real home and the land simply never stops at the board's edge. It draws only
// while the land spreads (about a second), then holds one still picture under the result card and is
// taken away with it. A tap or a key goes straight to the card. With Reduce motion, light effects or a
// loss it never starts and the finish is the one the game already had.
import './win-scene.css';
import { DEPTH, DEPTH_ON, homePiece, lipPiece, rockPiece, wallOf } from '../ui/depth/pieces.js';
import { ROCK_ART_SCALE, faBaseColour, faTileSprite, faVariants, type FaSprite, type FaVariants, type TerritoryId } from '../ui/forestAsh.js';
import { S, SQ3, flatCentreOf } from '../ui/geom.js';
import { winGlobeOnRoute, winSceneOnRoute } from '../switches.js';
import { FLOOD, floodPlan, landPlace, landing, speck, type FloodCell } from './plan.js';
import { RISE, around, carriedFrom, berthFor, berthOver, nightAt, onBall, poseAt, type Berth } from './globe.js';
import { landOnPlanet } from './my-land.js';

export type WinSceneHooks = {
  svg: () => SVGSVGElement;
  /** The tile set of each side, me first. */
  sides: () => readonly [TerritoryId, TerritoryId];
  /** Motion is on: not Reduce motion, not Speed Off, not light effects. */
  lively: () => boolean;
  timeScale: () => number;
  /** The scene has begun: what the card will need can be made ready under it. */
  begun?: () => void;
};
export type WinSceneBoard = { home: string; mine: ReadonlySet<string>; keys: readonly string[]; rocks: ReadonlySet<string> };
type Placed = Pick<FaSprite, 'url' | 'x' | 'y' | 'w' | 'h'>;

const pictures = new Map<string, Promise<HTMLImageElement | null>>();
/** The match already shows these pictures, so this is a decode from the cache, never a wait on the network. */
const picture = (url: string): Promise<HTMLImageElement | null> => {
  let p = pictures.get(url);
  if (!p) {
    const img = new Image();
    img.src = url;
    p = img.decode().then(() => img, () => { pictures.delete(url); return null; });
    pictures.set(url, p);
  }
  return p;
};

/** What stands on the land beyond the board, so it is a place and not a pattern: a rock here and there. */
const wildRock = (key: string): boolean => speck(`rock:${key}`) < 0.055;

export function mountWinScene(hooks: WinSceneHooks) {
  let layer: HTMLElement | null = null;
  let finish: (() => void) | null = null;
  let watch: MutationObserver | null = null;
  /** The planet still coming down under the card, and what keeps it in its place above it. */
  let leave: (() => void) | null = null;

  const clear = (soft = false): void => {
    finish?.();
    leave?.();
    leave = null;
    watch?.disconnect();
    watch = null;
    const old = layer;
    layer = null;
    if (!old) return;
    document.documentElement.classList.remove('win-scene-up', 'win-globe-up');
    if (!soft || !hooks.lively()) { old.remove(); return; }
    // It goes UNDER whatever comes next (on the way to the menu, the board folding up: descent/) and hears no tap.
    old.classList.add('is-leaving');
    const out = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-in-out', fill: 'both' });
    out.onfinish = out.oncancel = () => old.remove();
  };

  return {
    on: (): boolean => winSceneOnRoute() && DEPTH_ON && hooks.lively(),
    /** The land is on the screen (spreading, or resting under the card). */
    up: (): boolean => layer !== null,
    clear,
    /** Straight to the finished picture (the match was fast-forwarded). */
    rest: (): void => finish?.(),
    /** Starts the scene: how long it lasts, and a promise that ends sooner when the player taps. */
    play(b: WinSceneBoard): { ms: number; done: Promise<void> } {
      clear();
      const f = hooks.timeScale();
      const globe = winGlobeOnRoute();
      const pace = globe ? RISE.spread : 1;
      const flooded = (FLOOD.spreadMs + FLOOD.jitterMs) * pace + FLOOD.landMs;
      /** When the camera leaves the ground, when the card may come, and when the planet has touched down. */
      const riseAt = flooded - RISE.overlapMs, cardAt = globe ? riseAt + RISE.ms * RISE.card : flooded + FLOOD.holdMs;
      const landed = globe ? riseAt + RISE.ms + RISE.settleMs : flooded;
      const ms = cardAt * f;
      const m = hooks.svg().getScreenCTM();
      const after = document.getElementById('gameover');
      const game = document.getElementById('game');
      if (!m || !after || !game || !(m.a > 0)) return { ms: 0, done: Promise.resolve() };

      const root = document.createElement('div');
      root.className = globe ? 'win-scene has-globe' : 'win-scene';
      root.setAttribute('aria-hidden', 'true');
      const canvas = document.createElement('canvas');
      root.append(canvas);
      after.before(root);
      layer = root;
      document.documentElement.classList.add('win-scene-up');
      hooks.begun?.();
      const w = root.clientWidth, h = root.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const g = canvas.getContext('2d');
      const k = m.a * dpr;
      const X = (x: number) => (m.a * x + m.e) * dpr;
      const Y = (y: number) => (m.d * y + m.f) * dpr;
      const cells = floodPlan(b.home, { x0: -m.e / m.a, y0: -m.f / m.d, x1: (w - m.e) / m.a, y1: (h - m.f) / m.d })
        .map((c) => (pace === 1 ? c : { ...c, at: c.at * pace }));

      const set = hooks.sides()[0];
      const onBoard = new Set(b.keys);
      const near = faVariants(b.keys);
      // The camera carries up more land than the screen shows; what it has not shown yet is there before it is seen.
      const known = new Set(cells.map((c) => c.key));
      const seat0 = landPlace(b.home), far = globe ? carriedFrom(w * dpr, h * dpr, { x: X(seat0.x), y: Y(seat0.y) }, SQ3 * S * k) : 0;
      const beyond: FloodCell[] = globe ? around(b.home, far).filter((c) => !known.has(c.key)).map(({ key }) => ({ key, ...landPlace(key), at: -1e4 })) : [];
      const all = [...cells, ...beyond].sort((a, z) => a.y - z.y || a.x - z.x);
      const wild = faVariants(all.map((c) => c.key).filter((key) => !onBoard.has(key)));
      const looks = (key: string): FaVariants => (onBoard.has(key) ? near : wild);
      const face = (key: string): Placed => faTileSprite(looks(key), key, 0, false);
      const rocks = all.filter((c) => (onBoard.has(c.key) ? b.rocks.has(c.key) : wildRock(c.key)));
      const rocky = new Set(rocks.map((c) => c.key));
      const home = homePiece(set), lip = lipPiece();

      // Each look of the land is put together once (its thick sides and its face) and then only copied.
      const blocks = new Map<string, { img: HTMLCanvasElement; x: number; y: number }>();
      const block = (p: Placed, wall: HTMLImageElement | null, top: HTMLImageElement | null, edge: HTMLImageElement | null) => {
        const side = wallOf(set);
        const x0 = Math.min(-S, p.x, side.x), y0 = Math.min((-SQ3 / 2) * S, p.y, side.y);
        const x1 = Math.max(S, p.x + p.w, side.x + side.w), y1 = Math.max((SQ3 / 2) * S + DEPTH, p.y + p.h, side.y + side.h);
        const img = document.createElement('canvas');
        img.width = Math.ceil((x1 - x0) * k);
        img.height = Math.ceil((y1 - y0) * k);
        const c = img.getContext('2d');
        if (c) {
          c.scale(k, k);
          c.translate(-x0, -y0);
          if (wall) c.drawImage(wall, side.x, side.y, side.w, side.h);
          c.beginPath();
          for (let i = 0; i < 6; i++) c.lineTo(S * Math.cos((i * Math.PI) / 3), S * Math.sin((i * Math.PI) / 3));
          c.fillStyle = faBaseColour(0);
          c.fill();
          if (top) c.drawImage(top, p.x, p.y, p.w, p.h);
          if (edge) c.drawImage(edge, lip.x, lip.y, lip.w, lip.h);
        }
        blocks.set(p.url, { img, x: x0, y: y0 });
      };

      const art = new Map<string, HTMLImageElement | null>();
      const paint = (t: number): void => {
        if (!g) return;
        g.clearRect(0, 0, canvas.width, canvas.height);
        const put = (c: FloodCell, img: CanvasImageSource, x: number, y: number, iw: number, ih: number, mine: boolean) => {
          const l = landing(t - c.at, mine);
          if (!l) return;
          g.globalAlpha = l.alpha;
          const q = l.scale * c.s;
          g.drawImage(img, X(c.x) + x * k * q, Y(c.y - l.lift) + y * k * q, iw * q, ih * q);
        };
        for (const c of cells) {
          const one = blocks.get(face(c.key).url);
          if (one) put(c, one.img, one.x, one.y, one.img.width, one.img.height, b.mine.has(c.key));
        }
        for (const c of rocks) {
          if (c.at < 0) continue;
          const r = rockPiece(looks(c.key).rock.get(c.key) ?? 0), img = art.get(r.url), q = ROCK_ART_SCALE;
          // a rock of the board was standing all along: the land only grows around it
          if (img) put(c, img, r.x * q, r.y * q, r.w * q * k, r.h * q * k, onBoard.has(c.key));
        }
        const seat = cells.find((c) => c.key === b.home), stand = art.get(home.url);
        if (seat && stand) put(seat, stand, home.x, home.y, home.w * k, home.h * k, true);
        g.globalAlpha = 1;
      };

      // THE CAMERA RISES (globe.ts): the same tiles, now on a ball.
      const land = globe ? landOnPlanet() : null;
      const [hq, hr] = b.home.split(',').map(Number) as [number, number];
      const h0 = seat0, hf = flatCentreOf(b.home);
      const from = { x: X(h0.x), y: Y(h0.y) };
      const reach = new Set(globe ? around(b.home, far).map((c) => c.key) : []);
      const carried = globe ? all.map((c) => {
        const at = flatCentreOf(c.key), [q, r] = c.key.split(',').map(Number) as [number, number], spot = `${q - hq},${r - hr}`;
        return { c, x0: (c.x - h0.x) * k, y0: (c.y - h0.y) * k, x1: (at.x - hf.x) * k, y1: (at.y - hf.y) * k, near: reach.has(c.key), mine: !land || land.mine.has(spot), other: land?.others.get(spot) ?? null };
      }) : [];
      const hex = new Path2D();
      for (let i = 0; i < 6; i++) hex.lineTo(S * k * Math.cos((i * Math.PI) / 3), S * k * Math.sin((i * Math.PI) / 3));
      const small = new Map<HTMLCanvasElement, HTMLCanvasElement[]>();
      /** The same picture at half and quarter size, so a small tile is not a sieve of one. */
      const sized = (img: HTMLCanvasElement, q: number): HTMLCanvasElement => {
        const step = q > .7 ? 0 : q > .35 ? 1 : 2;
        let all = small.get(img);
        if (!all) small.set(img, all = [img]);
        while (all.length <= step) {
          const big = all.at(-1)!, one = document.createElement('canvas');
          one.width = Math.max(1, big.width >> 1);
          one.height = Math.max(1, big.height >> 1);
          one.getContext('2d')?.drawImage(big, 0, 0, one.width, one.height);
          all.push(one);
        }
        return all[step]!;
      };
      let glow = '';
      /** The set's own colour, read off its tile once: every set, today's and tomorrow's, lights its own air. */
      const air = (): string => {
        if (glow) return glow;
        const one = document.createElement('canvas');
        one.width = one.height = 1;
        const c = one.getContext('2d'), img = blocks.values().next().value?.img;
        if (!c || !img) return '190,200,180';
        c.drawImage(img, img.width * .3, img.height * .3, img.width * .4, img.height * .3, 0, 0, 1, 1);
        const [r = 0, g1 = 0, b1 = 0] = c.getImageData(0, 0, 1, 1).data;
        const up = 215 / Math.max(60, r, g1, b1);
        return (glow = [r, g1, b1].map((v) => Math.min(255, Math.round(v * up + 24))).join(','));
      };
      const paintBall = (t: number, to: Berth): void => {
        if (!g) return;
        const o = poseAt(t - riseAt, from, to, SQ3 * S * k), night = land ? nightAt(o.p) : 0;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, canvas.width, canvas.height);
        const standing: { img: HTMLImageElement; x: number; y: number; w: number; h: number; at: { x: number; y: number }; size: number; turn: number; alpha: number }[] = [];
        for (const one of carried) {
          const l = landing(t - one.c.at, b.mine.has(one.c.key));
          if (!l || (!one.near && o.p > .5)) continue;
          const at = onBall(one.x0 + (one.x1 - one.x0) * o.p, one.y0 + (one.y1 - one.y0) * o.p, o);
          if (!at || at.x < -80 * dpr || at.x > canvas.width + 80 * dpr || at.y < -80 * dpr || at.y > canvas.height + 80 * dpr) continue;
          const block = blocks.get(face(one.c.key).url);
          const q = l.scale * (one.c.s + (1 - one.c.s) * o.p);
          if (block) {
            const img = sized(block.img, o.z);
            g.globalAlpha = l.alpha;
            g.setTransform(at.a * q, at.b * q, at.c * q, at.d * q, at.x, at.y - l.lift * k);
            g.drawImage(img, block.x * k, block.y * k, block.img.width, block.img.height);
            if (night > 0 && !one.mine) {
              g.globalAlpha = night * (one.other ? .55 : .74);
              g.fillStyle = '#07090c';
              g.fill(hex);
              if (one.other) { g.globalAlpha = night * .4; g.fillStyle = one.other; g.fill(hex); }
            }
          }
          const isHome = one.c.key === b.home;
          const piece = isHome ? home : rocky.has(one.c.key) ? rockPiece(looks(one.c.key).rock.get(one.c.key) ?? 0) : null;
          const img = piece && art.get(piece.url);
          // what stands on the ball stands away from its middle, like everything on a small planet
          if (piece && img && at.face > .12) standing.push({
            img, x: piece.x, y: piece.y, w: piece.w, h: piece.h, at, size: o.z * k * (isHome ? 1 + .35 * o.p : ROCK_ART_SCALE),
            turn: Math.atan2(at.x - o.cx, o.cy - at.y) * o.p, alpha: isHome ? 1 : l.alpha * (1 - night),
          });
        }
        for (const s of standing) {
          if (s.alpha <= 0) continue;
          g.globalAlpha = s.alpha;
          g.setTransform(Math.cos(s.turn) * s.size, Math.sin(s.turn) * s.size, -Math.sin(s.turn) * s.size, Math.cos(s.turn) * s.size, s.at.x, s.at.y);
          g.drawImage(s.img, s.x, s.y, s.w, s.h);
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        const lit = Math.min(1, o.p * 3.2); // (the lamp is on it as soon as it is seen to be round)
        if (lit > 0) {
          // one lamp, from above and the left; the far side of the ball is in the dark
          g.globalCompositeOperation = 'source-atop';
          const shade = g.createRadialGradient(o.cx - o.r * .36, o.cy - o.r * .5, o.r * .05, o.cx - o.r * .16, o.cy - o.r * .22, o.r * 1.3);
          shade.addColorStop(0, `rgba(255,246,220,${.24 * lit})`);
          shade.addColorStop(.3, `rgba(255,246,220,${.04 * lit})`);
          shade.addColorStop(.5, `rgba(9,10,12,${.12 * lit})`);
          shade.addColorStop(.74, `rgba(8,9,11,${.62 * lit})`);
          shade.addColorStop(1, `rgba(5,6,8,${.94 * lit})`);
          g.fillStyle = shade;
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.globalCompositeOperation = 'source-over';
        }
        if (o.p > 0) {
          g.globalCompositeOperation = 'destination-over';
          const halo = g.createRadialGradient(o.cx, o.cy, o.r * .94, o.cx, o.cy - o.r * .04, o.r * 1.34);
          halo.addColorStop(0, `rgba(${air()},${.24 * lit})`);
          halo.addColorStop(.35, `rgba(${air()},${.08 * lit})`);
          halo.addColorStop(1, `rgba(${air()},0)`);
          g.fillStyle = halo;
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.fillStyle = '#e8e2d4';
          for (let i = 0; i < 44; i++) {
            g.globalAlpha = (.12 + .5 * speck(`l${i}`)) * lit;
            const size = (speck(`s${i}`) > .8 ? 1.6 : 1) * dpr;
            g.fillRect(speck(`x${i}`) * canvas.width, speck(`y${i}`) * canvas.height, size, size);
          }
          g.globalAlpha = Math.min(1, o.p * 12);
          g.fillStyle = '#0c0d0e';
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = 1;
        }
      };

      let frame = 0;
      const last = landed;
      const scaled = (o: Berth): Berth => ({ x: o.x * dpr, y: o.y * dpr, r: o.r * dpr });
      /** Where the planet is going: its first place, then the room the card leaves it. */
      let to = scaled(berthFor(w, h)), was = to, turned = 0;
      const GLIDE = 420;
      const berth = (now: number): Berth => {
        const q = Math.min(1, Math.max(0, (now - turned) / GLIDE)), e = 1 - (1 - q) ** 3;
        return { x: was.x + (to.x - was.x) * e, y: was.y + (to.y - was.y) * e, r: was.r + (to.r - was.r) * e };
      };
      const show = (t: number, now = 0): void => (globe && t > riseAt ? paintBall(t, berth(now)) : paint(t));
      const done = new Promise<void>((resolve) => {
        const rest = () => {
          if (finish !== rest) return;
          finish = null;
          cancelAnimationFrame(frame);
          root.dataset.rest = '1';
          window.removeEventListener('keydown', skip, true);
          if (blocks.size) { show(last, 1e12); root.classList.add('is-still'); }
          resolve();
        };
        /** The card may come: the planet goes on down to its place under it, by itself. */
        const release = () => {
          if (finish !== rest) return;
          finish = null;
          window.removeEventListener('keydown', skip, true);
          root.classList.add('is-still');
          resolve();
        };
        const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); rest(); };
        finish = rest;
        root.addEventListener('pointerdown', skip);
        window.addEventListener('keydown', skip, true);
        const faces = [...new Map(all.map((c) => { const p = face(c.key); return [p.url, p] as const; })).values()];
        const urls = [wallOf(set).url, home.url, lip.url, ...faces.map((p) => p.url), ...rocks.map((c) => rockPiece(looks(c.key).rock.get(c.key) ?? 0).url)];
        void Promise.all([...new Set(urls)].map((u) => picture(u).then((img) => { art.set(u, img); }))).then(() => {
          if (layer !== root) return;
          for (const p of faces) block(p, art.get(wallOf(set).url) ?? null, art.get(p.url) ?? null, art.get(lip.url) ?? null);
          if (finish !== rest) { show(last, 1e12); root.classList.add('is-still'); return; }
          let start = -1;
          const tick = (now: number) => {
            if (layer !== root || (finish !== rest && !globe) || root.dataset.rest) return;
            if (start < 0) start = now;
            const t = (now - start) / Math.max(f, 0.01);
            show(Math.min(t, last), now);
            if (globe) {
              if (t >= cardAt) release();
              if (t < last || now < turned + GLIDE) frame = requestAnimationFrame(tick);
              else frame = 0;
              return;
            }
            if (t >= last + FLOOD.holdMs) rest();
            else if (t < last) frame = requestAnimationFrame(tick);
            else window.setTimeout(rest, FLOOD.holdMs * f);
          };
          frame = requestAnimationFrame(tick);
        });
      });

      /** The card stands (or has changed its height): the planet moves over into the room above it, or steps back. */
      const aim = (): void => {
        const card = after.querySelector('.go-card');
        if (!globe || layer !== root || after.hidden || !card) return;
        // (its own box, not where its entrance has got to)
        const top = root.clientHeight - parseFloat(getComputedStyle(after).paddingBottom || '0') - (card as HTMLElement).offsetHeight;
        // No room (the card fills the screen, or its board stands beside the words): it goes down into the final board and opens out into it.
        const beside = getComputedStyle(card).display === 'grid';
        const over = beside ? null : berthOver(root.clientWidth, top, 0);
        const board = over ? null : [...after.querySelectorAll('.go-boardview-board, .go-result-board')].map((e) => e.getBoundingClientRect()).find((b) => b.width > 40);
        const next = over ?? (board ? { x: board.x + board.width / 2, y: board.y + board.height / 2, r: Math.min(board.width, board.height) * .44 } : null);
        root.classList.toggle('is-behind', !over);
        document.documentElement.classList.add('win-globe-up');
        if (!next || Math.hypot(next.x * dpr - to.x, next.y * dpr - to.y, next.r * dpr - to.r) < 1) return;
        const now = performance.now();
        was = turned ? berth(now) : to;
        to = scaled(next);
        turned = now;
        if (frame && !root.dataset.rest) return; // the way down is still being painted: it bends to the new place
        const glide = (at: number) => { if (layer !== root) return; show(last, at); frame = at < turned + GLIDE ? requestAnimationFrame(glide) : 0; };
        frame = requestAnimationFrame(glide);
      };
      const card = after.querySelector('.go-card');
      const size = globe && card ? new ResizeObserver(aim) : null;
      if (card) size?.observe(card);
      leave = () => { size?.disconnect(); cancelAnimationFrame(frame); };

      // It leaves with the card (Play again, the menu, the Planet, "See the board"), or with the match.
      let shown = false;
      watch = new MutationObserver(() => {
        // (the card takes a moment to fade: the match behind it may be left before it has gone)
        if (!after.hidden && !game.hidden) { shown = true; aim(); }
        else if (shown || game.hidden) clear(true);
      });
      for (const el of [after, game]) watch.observe(el, { attributes: true, attributeFilter: ['hidden'] });
      // the pictures are decoded inside the first beats; the wait allows for them
      return { ms: ms + 250, done };
    },
  };
}
export type WinScene = ReturnType<typeof mountWinScene>;
