// WINNING AS A SCENE (owner, 2026-12-22: "Your land takes over the whole screen first, and the numbers
// come after"). /test only until the owner says otherwise (WIN_SCENE_LIVE in test-route.ts).
//
// One canvas over the match, painted with the board's own pictures on the board's own grid, so the first
// ring grows out of the real home and the land simply never stops at the board's edge. It draws only
// while the land spreads (about a second), then holds one still picture under the result card and is
// taken away with it. A tap or a key goes straight to the card. With Reduce motion, light effects or a
// loss it never starts and the finish is the one the game already had.
import './win-scene.css';
import { DEPTH, DEPTH_ON, homePiece, lipPiece, rockPiece, wallOf } from '../ui/depth/pieces.js';
import { ROCK_ART_SCALE, faBaseColour, faTileSprite, faVariants, type FaSprite, type FaVariants, type TerritoryId } from '../ui/forestAsh.js';
import { S, SQ3 } from '../ui/geom.js';
import { winSceneOnRoute } from '../test-route.js';
import { FLOOD, floodPlan, landing, speck, type FloodCell } from './plan.js';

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

  const clear = (soft = false): void => {
    finish?.();
    watch?.disconnect();
    watch = null;
    const old = layer;
    layer = null;
    if (!old) return;
    document.documentElement.classList.remove('win-scene-up');
    if (!soft || !hooks.lively()) { old.remove(); return; }
    // It goes UNDER whatever comes next and hears no tap. On the way to the menu it goes a little slower:
    // the globe is rising out of this very land behind it (descent/).
    old.classList.add('is-leaving');
    const home = !!document.getElementById('game')?.hidden;
    const out = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: home ? 560 : 260, delay: home ? 140 : 0, easing: 'ease-in-out', fill: 'both' });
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
      const ms = (FLOOD.spreadMs + FLOOD.jitterMs + FLOOD.landMs + FLOOD.holdMs) * f;
      const m = hooks.svg().getScreenCTM();
      const after = document.getElementById('gameover');
      const game = document.getElementById('game');
      if (!m || !after || !game || !(m.a > 0)) return { ms: 0, done: Promise.resolve() };

      const root = document.createElement('div');
      root.className = 'win-scene';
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
      const cells = floodPlan(b.home, { x0: -m.e / m.a, y0: -m.f / m.d, x1: (w - m.e) / m.a, y1: (h - m.f) / m.d });

      const set = hooks.sides()[0];
      const onBoard = new Set(b.keys);
      const near = faVariants(b.keys);
      const wild = faVariants(cells.map((c) => c.key).filter((key) => !onBoard.has(key)));
      const looks = (key: string): FaVariants => (onBoard.has(key) ? near : wild);
      const face = (key: string): Placed => faTileSprite(looks(key), key, 0, false);
      const rocks = cells.filter((c) => (onBoard.has(c.key) ? b.rocks.has(c.key) : wildRock(c.key)));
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
          const r = rockPiece(looks(c.key).rock.get(c.key) ?? 0), img = art.get(r.url), q = ROCK_ART_SCALE;
          // a rock of the board was standing all along: the land only grows around it
          if (img) put(c, img, r.x * q, r.y * q, r.w * q * k, r.h * q * k, onBoard.has(c.key));
        }
        const h0 = cells.find((c) => c.key === b.home), stand = art.get(home.url);
        if (h0 && stand) put(h0, stand, home.x, home.y, home.w * k, home.h * k, true);
        g.globalAlpha = 1;
      };

      let frame = 0;
      const last = FLOOD.spreadMs + FLOOD.jitterMs + FLOOD.landMs;
      const done = new Promise<void>((resolve) => {
        const rest = () => {
          if (finish !== rest) return;
          finish = null;
          cancelAnimationFrame(frame);
          window.removeEventListener('keydown', skip, true);
          if (blocks.size) { paint(last); root.classList.add('is-still'); }
          resolve();
        };
        const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); rest(); };
        finish = rest;
        root.addEventListener('pointerdown', skip);
        window.addEventListener('keydown', skip, true);
        const faces = [...new Map(cells.map((c) => { const p = face(c.key); return [p.url, p] as const; })).values()];
        const urls = [wallOf(set).url, home.url, lip.url, ...faces.map((p) => p.url), ...rocks.map((c) => rockPiece(looks(c.key).rock.get(c.key) ?? 0).url)];
        void Promise.all([...new Set(urls)].map((u) => picture(u).then((img) => { art.set(u, img); }))).then(() => {
          if (layer !== root) return;
          for (const p of faces) block(p, art.get(wallOf(set).url) ?? null, art.get(p.url) ?? null, art.get(lip.url) ?? null);
          if (finish !== rest) { paint(last); root.classList.add('is-still'); return; }
          let from = -1;
          const tick = (now: number) => {
            if (finish !== rest) return;
            if (from < 0) from = now;
            const t = (now - from) / Math.max(f, 0.01);
            paint(Math.min(t, last));
            if (t >= last + FLOOD.holdMs) rest();
            else if (t < last) frame = requestAnimationFrame(tick);
            else window.setTimeout(rest, FLOOD.holdMs * f);
          };
          frame = requestAnimationFrame(tick);
        });
      });

      // It leaves with the card (Play again, the menu, the Planet, "See the board"), or with the match.
      let shown = false;
      watch = new MutationObserver(() => {
        if (!after.hidden) shown = true;
        else if (shown || game.hidden) clear(!game.hidden);
      });
      for (const el of [after, game]) watch.observe(el, { attributes: true, attributeFilter: ['hidden'] });
      // the pictures are decoded inside the first beats; the wait allows for them
      return { ms: ms + 250, done };
    },
  };
}
export type WinScene = ReturnType<typeof mountWinScene>;
