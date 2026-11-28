// CLIP STUDIO — the hidden 9:16 marketing page (futa-test build only).
//
// A real position rebuilt from a puzzle JSON, drawn with the game's own board, card faces, LED
// alphabet and recorded takes. It paints from a millisecond timeline, so the same page is used for
// live screen recording and for the headless video export (see scripts/clip-export.ts).
import './clip.css';
import { CHANNEL } from '../channel.js';
import { THEMES, cssVars } from '../logic/themes.js';
import { FULL_LOOK } from '../ui/geom.js';
import { NO_OVERLAY } from '../ui/board.js';
import { DefaultArtBoardView } from '../ui/defaultArtBoard.js';
import { homeRotation, setOrient, setRotation } from '../logic/orient.js';
import { cardFace, suitClass } from '../ui/effects.js';
import { CARDS_CSS, preloadCardArt } from '../player/cards.js';
import { RecordedFx } from '../ui/recorded.js';
import { CLIP_SOUND, clipSoundVolume } from './sound-map.js';
import { ledFrameUrl, ledPlateLayout, paintLedScore } from '../replay/led-plate.js';
import { ledLayout } from '../player/led-cells.js';
import { LED_INK } from '../player/light.js';
import { STRIKE_ART_ASPECT, strikeLook } from '../logic/strike.js';
import { cardArtUrl, BOMB_FACE } from '../ui/card-art.js';
import { WORDMARK_URL } from '../player/branding.js';
import {
  CLIP_TIMING,
  countdownAt,
  phaseAt,
  planClip,
  scoreAt,
  soundsBetween,
} from '../../../src/clip/timeline.js';
import type { ClipPlan, ClipSoundEvent } from '../../../src/clip/timeline.js';
import type { ClipPuzzle } from '../../../src/clip/puzzle.js';
import type { Player } from '../../../src/engine/index.js';

type Index = { version: number; count: number; puzzles: { id: string; file: string }[] };

const STAGE_ID = 'clip-stage';
const SVG_NS = 'http://www.w3.org/2000/svg';
const $ = <T extends Element>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`clip: missing ${sel}`);
  return el;
};

const easeOut = (p: number): number => 1 - (1 - Math.max(0, Math.min(1, p))) ** 3;
const clamp01 = (p: number): number => Math.max(0, Math.min(1, p));

/** Load an image; a missing picture resolves null and the page keeps going. */
const image = (url: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

/** Wait for every <image> the board just drew, plus the fonts, so a screenshot is settled. */
const settleArt = async (svg: SVGSVGElement): Promise<void> => {
  await document.fonts.ready;
  const urls = [...svg.querySelectorAll('image')]
    .map((n) => n.getAttribute('href') ?? n.getAttribute('xlink:href'))
    .filter((u): u is string => !!u);
  await Promise.all(urls.map((u) => image(u)));
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
};

const params = new URLSearchParams(location.search);
const puzzleId = (() => {
  const raw = params.get('p') ?? 'p001';
  return /^\d+$/.test(raw) ? `p${raw.padStart(3, '0')}` : raw;
})();
const record = params.get('record') === '1';
const autoplay = params.get('autoplay') === '1' || record;
const loop = params.get('loop') === '1';
const sheet = params.get('sheet') === '1';

let plan: ClipPlan | null = null;

const boot = async (): Promise<void> => {
  if (CHANNEL !== 'futa-test' && CHANNEL !== 'futa05') {
    document.body.textContent = 'Clip Studio is a staging tool.';
    return;
  }
  if (!document.getElementById('clip-style')) {
    const style = document.createElement('style');
    style.id = 'clip-style';
    style.textContent = CARDS_CSS;
    document.head.append(style);
  }
  document.documentElement.classList.add('futa04-cards');
  await preloadCardArt();

  const index = (await fetch('../clip-puzzles/index.json').then((r) => {
    if (!r.ok) throw new Error(`puzzles index: ${r.status}`);
    return r.json();
  })) as Index;
  const entry = index.puzzles.find((p) => p.id === puzzleId) ?? index.puzzles[0];
  if (!entry) throw new Error('no puzzles');
  const puzzle = (await fetch(`../clip-puzzles/${entry.file}`).then((r) => {
    if (!r.ok) throw new Error(`puzzle ${entry.file}: ${r.status}`);
    return r.json();
  })) as ClipPuzzle;

  plan = planClip(puzzle);
  await paint(plan);
};

const paint = async (clip: ClipPlan): Promise<void> => {
  const puzzle = clip.puzzle;
  const theme = THEMES.soil;
  for (const [k, v] of Object.entries(cssVars(theme))) if (k !== '--font') document.documentElement.style.setProperty(k, v);
  document.documentElement.dataset.theme = 'ink';

  // Portrait, opponent above me: the game's own orientation mapping (rendering only).
  setOrient('flat');
  setRotation(homeRotation('flat', clip.before.config, 0));

  const stage = $<HTMLElement>(`#${STAGE_ID}`);
  const svg = $<SVGSVGElement>('#clip-board');
  const boardView = new DefaultArtBoardView(svg, { tap: () => undefined, inspect: () => undefined });
  boardView.setup(clip.before.config, clip.before.terrain, theme.style, FULL_LOOK, theme.id);

  const hand = $<HTMLDivElement>('#clip-hand');
  hand.style.setProperty('--n', String(clip.before.hands[0].length));
  const cardNodes = new Map<number, HTMLElement>();
  const ordered = [...clip.before.hands[0]].sort((a, b) => (a.suit ?? 9) - (b.suit ?? 9) || a.rank - b.rank || a.id - b.id);
  const spread = Math.min(3.5, 22 / Math.max(1, ordered.length));
  ordered.forEach((card, i) => {
    const node = document.createElement('div');
    node.className = `card ${suitClass(card)} clip-card`;
    node.dataset.card = String(card.id);
    node.innerHTML = cardFace(card);
    const ring = document.createElement('span');
    ring.className = 'clip-hint-ring';
    node.append(ring);
    const off = i - (ordered.length - 1) / 2;
    node.style.setProperty('--rot', `${(off * spread).toFixed(2)}deg`);
    node.style.setProperty('--dy', `${(off * off * 0.7).toFixed(1)}px`);
    node.style.zIndex = String(i + 1);
    hand.append(node);
    cardNodes.set(card.id, node);
  });

  // The board, then its art.
  boardView.render(clip.before.board, NO_OVERLAY);
  await settleArt(svg);

  // The end card's wordmark and the Bomb card used by the strike.
  const bombArt = await image(cardArtUrl(BOMB_FACE));
  const scoreFrame = await image(ledFrameUrl());

  // ---- canvases ----------------------------------------------------------------
  const scoreCanvas = $<HTMLCanvasElement>('#clip-score');
  const promptCanvas = $<HTMLCanvasElement>('#clip-prompt');
  const countCanvas = $<HTMLCanvasElement>('#clip-countdown');
  const strikeCanvas = $<HTMLCanvasElement>('#clip-strike');
  const endWord = $<HTMLImageElement>('#clip-end-word');
  endWord.src = WORDMARK_URL;

  const dpr = (): number => Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const sizeCanvas = (canvas: HTMLCanvasElement, cssW: number, cssH: number): CanvasRenderingContext2D | null => {
    const r = dpr();
    const w = Math.max(1, Math.round(cssW * r));
    const h = Math.max(1, Math.round(cssH * r));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.setTransform(r, 0, 0, r, 0, 0);
    return g;
  };

  /** The dark smoked glass the LED alphabet sits behind (no frame, no hairline). */
  const plate = (g: CanvasRenderingContext2D, w: number, h: number, radius: number): void => {
    g.save();
    g.beginPath();
    const rr = Math.min(radius, h / 2);
    g.moveTo(rr, 0);
    g.arcTo(w, 0, w, h, rr);
    g.arcTo(w, h, 0, h, rr);
    g.arcTo(0, h, 0, 0, rr);
    g.arcTo(0, 0, w, 0, rr);
    g.closePath();
    g.fillStyle = 'rgba(8, 10, 10, 0.62)';
    g.fill();
    g.restore();
  };

  const paintScore = (pair: readonly [number, number]): void => {
    const w = scoreCanvas.parentElement?.clientWidth ?? 86;
    const h = scoreCanvas.parentElement?.clientHeight ?? 34;
    const g = sizeCanvas(scoreCanvas, w, h);
    if (!g) return;
    g.clearRect(0, 0, w, h);
    paintLedScore(g, ledPlateLayout(w / 2, h / 2, h), pair, scoreFrame);
  };

  const paintPrompt = (): void => {
    const w = promptCanvas.parentElement?.clientWidth ?? 300;
    const h = promptCanvas.parentElement?.clientHeight ?? 66;
    const g = sizeCanvas(promptCanvas, w, h);
    if (!g) return;
    g.clearRect(0, 0, w, h);
    paintLedText(g, ['ONE MOVE WINS', 'THIS. SEE IT?'], w, h, 'ivory');
  };

  const paintCountdown = (n: 3 | 2 | 1, p: number): void => {
    const w = countCanvas.parentElement?.clientWidth ?? 210;
    const h = countCanvas.parentElement?.clientHeight ?? 130;
    const g = sizeCanvas(countCanvas, w, h);
    if (!g) return;
    g.clearRect(0, 0, w, h);
    plate(g, w, h, 16);
    const scale = 3.2 + 0.7 * (1 - easeOut(p));
    const layout = ledLayout(String(n), false, 'amber', scale);
    const ox = (w - layout.width) / 2;
    const oy = (h - layout.height) / 2;
    paintDots(g, layout.dots, ox, oy);
  };

  // ---- live state --------------------------------------------------------------
  let time = 0;
  let started = autoplay;
  let startedAt = performance.now();
  let lastPaintedScore: [number, number] | null = null;
  let switchPainted = false;
  let flightsPainted = false;
  let ghostLayer: SVGGElement | null = null;
  let ghosts: { key: string; node: SVGGElement; at: number; owner: Player }[] = [];
  let reveals: { key: string; node: SVGGElement; at: number }[] = [];
  let flights: { card: number; node: HTMLElement; at: number; end: number; dx: number; dy: number; scale: number }[] = [];
  let strikeBox: { x: number; y: number; w: number; h: number } | null = null;

  const tileNode = (key: string): SVGGElement | null => {
    const node = boardView.tile(key);
    return node ?? null;
  };
  const cellRect = (key: string): DOMRect | null => {
    const cell = svg.querySelector<SVGElement>(`.hex-cell[data-key="${key}"]`);
    return cell ? cell.getBoundingClientRect() : null;
  };

  /**
   * Bloom/Sprout cards leave the hand at 7.0 s and fly to their hexes; the board itself changes at
   * `switchAt`. The clones exist for that whole flight, so they are made before the switch.
   */
  const prepareFlights = (): void => {
    if (flightsPainted || !clip.flights.length) return;
    flightsPainted = true;
    flights = [];
    for (const f of clip.flights) {
      const source = cardNodes.get(f.card);
      const target = cellRect(f.key);
      if (!source || !target) continue;
      const base = source.getBoundingClientRect();
      const stageBox = stage.getBoundingClientRect();
      const clone = source.cloneNode(true) as HTMLElement;
      clone.classList.add('clip-flyer');
      clone.style.position = 'absolute';
      clone.style.left = `${base.left - stageBox.left}px`;
      clone.style.top = `${base.top - stageBox.top}px`;
      clone.style.width = `${base.width}px`;
      clone.style.height = `${base.height}px`;
      clone.style.transform = 'translate(0, 0) scale(1)';
      clone.style.opacity = '0';
      stage.append(clone);
      const wanted = target.width * 0.86;
      flights.push({
        card: f.card,
        node: clone,
        at: f.at,
        end: f.end,
        dx: target.left + target.width / 2 - (base.left + base.width / 2),
        dy: target.top + target.height / 2 - (base.top + base.height / 2),
        scale: wanted / base.width,
      });
    }
  };

  const prepareSwitch = (): void => {
    if (switchPainted) return;
    switchPainted = true;
    // Ghosts of tiles that leave the board, cloned before BoardView replaces them.
    ghostLayer = document.createElementNS(SVG_NS, 'g');
    ghostLayer.setAttribute('class', 'clip-ghosts');
    ghostLayer.setAttribute('aria-hidden', 'true');
    svg.append(ghostLayer);
    ghosts = [];
    for (const r of clip.removals) {
      const node = tileNode(r.key);
      if (!node) continue;
      const clone = node.cloneNode(true) as SVGGElement;
      clone.style.opacity = '0';
      clone.style.transformBox = 'fill-box';
      clone.style.transformOrigin = 'center';
      ghostLayer.append(clone);
      ghosts.push({ key: r.key, node: clone, at: r.at, owner: r.owner });
    }
    boardView.render(clip.after.board, NO_OVERLAY);
    reveals = [];
    for (const r of clip.reveal) {
      const node = tileNode(r.key);
      if (!node) continue;
      node.style.transformBox = 'fill-box';
      node.style.transformOrigin = 'center';
      node.style.opacity = '0';
      reveals.push({ key: r.key, node, at: r.at });
    }
    // The bomb/Blast flight is the canvas strike; bloom/sprout cards fly as DOM clones.
    prepareFlights();
    // The strike canvas covers the board's own box inside the board wrap (which shakes as one).
    const boardWrap = $<HTMLElement>('#clip-board-wrap');
    const boardBox = svg.getBoundingClientRect();
    const wrapBox = boardWrap.getBoundingClientRect();
    strikeBox = { x: boardBox.left - wrapBox.left, y: boardBox.top - wrapBox.top, w: boardBox.width, h: boardBox.height };
    strikeCanvas.style.left = `${strikeBox.x}px`;
    strikeCanvas.style.top = `${strikeBox.y}px`;
    strikeCanvas.style.width = `${strikeBox.w}px`;
    strikeCanvas.style.height = `${strikeBox.h}px`;
  };

  const paintStrike = (ms: number): void => {
    const g = strikeCanvas.getContext('2d');
    if (!g || !strikeBox) return;
    const w = strikeBox.w;
    const h = strikeBox.h;
    const ctx = sizeCanvas(strikeCanvas, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const s = clip.strike;
    if (!s || ms < s.at || ms > s.at + s.ms) return;
    const p = (ms - s.at) / s.ms;
    const look = strikeLook(p);
    const svgBox = svg.getBoundingClientRect();
    const cellCenter = (key: string): { x: number; y: number; r: number } | null => {
      const el = svg.querySelector<SVGElement>(`[data-key="${key}"]`);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2 - svgBox.left, y: b.top + b.height / 2 - svgBox.top, r: b.width / 2 };
    };
    if (look.burst > 0) {
      ctx.save();
      for (const key of s.area) {
        const c = cellCenter(key);
        if (!c) continue;
        const centre = key === s.target;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i;
          const x = c.x + Math.cos(a) * c.r * 0.96;
          const y = c.y + Math.sin(a) * c.r * 0.96;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
        glow.addColorStop(0, `rgba(255, 236, 196, ${(centre ? 0.9 : 0.6) * look.burst})`);
        glow.addColorStop(0.55, `rgba(255, 168, 82, ${(centre ? 0.62 : 0.4) * look.burst})`);
        glow.addColorStop(1, `rgba(222, 58, 40, ${0.28 * look.burst})`);
        ctx.fillStyle = glow;
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 120, 72, ${0.85 * look.burst})`;
        ctx.lineWidth = Math.max(1.5, c.r * 0.06);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (bombArt && look.card.alpha > 0.01) {
      const target = cellCenter(s.target);
      if (target) {
        const hexSide = target.r * 2;
        const hh = hexSide * 1.075 * look.card.scale;
        const ww = hh * STRIKE_ART_ASPECT;
        const y = target.y - look.card.lift * target.r;
        ctx.save();
        ctx.globalAlpha = look.card.alpha;
        const draw = (dx: number, rot: number): void => {
          ctx.save();
          ctx.translate(target.x + dx, y);
          ctx.rotate(rot);
          ctx.shadowColor = 'rgba(0, 0, 0, .55)';
          ctx.shadowBlur = target.r * 0.35;
          ctx.shadowOffsetY = target.r * 0.12;
          ctx.drawImage(bombArt, -ww / 2, -hh / 2, ww, hh);
          ctx.restore();
        };
        if (s.cards === 2) {
          draw(-ww * 0.28, (-9 * Math.PI) / 180);
          draw(ww * 0.28, (9 * Math.PI) / 180);
        } else draw(0, (-4 * Math.PI) / 180);
        ctx.restore();
      }
    }
  };

  const paintAt = (ms: number): void => {
    time = Math.max(0, Math.min(CLIP_TIMING.total, ms));
    const phase = phaseAt(time);

    // Prompt: appears at once, leaves as the hint begins.
    const promptOut = phase === 'prompt' ? 1 : Math.max(0, 1 - (time - CLIP_TIMING.hintStart) / 260);
    $<HTMLElement>('#clip-prompt-wrap').style.opacity = String(promptOut);

    // Hint: the answer's cards light up; other cards step back.
    const hintOn = phase === 'hint';
    const pulse = 0.62 + 0.38 * Math.sin(time / 190);
    for (const [id, node] of cardNodes) {
      const used = clip.usedCards.includes(id);
      const hint = hintOn && used ? pulse : 0;
      node.style.setProperty('--hint', hint.toFixed(3));
      node.classList.toggle('clip-lit', hintOn && used);
      node.classList.toggle('clip-dim', hintOn && !used);
      const playing = clip.flights.find((f) => f.card === id);
      if (playing) {
        const p = clamp01((time - playing.at) / (playing.end - playing.at));
        node.style.opacity = String(1 - easeOut(p));
      } else if (phase === 'answer' || phase === 'end') {
        node.style.opacity = clip.usedCards.includes(id) && time >= clip.switchAt ? '0' : '1';
      } else {
        node.style.opacity = hintOn && !used ? '0.55' : '1';
      }
    }

    // Countdown.
    const n = countdownAt(time);
    const countWrap = $<HTMLElement>('#clip-count');
    if (n === null) {
      countWrap.hidden = true;
    } else {
      countWrap.hidden = false;
      const span = (CLIP_TIMING.answerStart - CLIP_TIMING.countdownStart) / 3;
      const start = CLIP_TIMING.countdownStart + (3 - n) * span;
      paintCountdown(n, clamp01((time - start) / span));
    }

    // Cards leave the hand at 7.0 s; the board changes once the move has landed.
    if (time >= CLIP_TIMING.answerStart) prepareFlights();
    if (time >= clip.switchAt) prepareSwitch();
    if (switchPainted) {
      for (const r of reveals) {
        if (time < r.at) {
          r.node.style.opacity = '0';
          continue;
        }
        const p = easeOut(clamp01((time - r.at) / 230));
        r.node.style.opacity = String(p);
        r.node.style.transform = `scale(${0.68 + 0.32 * p})`;
      }
      for (const gh of ghosts) {
        if (time < gh.at) {
          gh.node.style.opacity = '0';
          continue;
        }
        const p = easeOut(clamp01((time - gh.at) / 260));
        gh.node.style.opacity = String(1 - p);
        gh.node.style.transform = `scale(${1 - 0.25 * p})`;
      }
    }

    // Card flights (Bloom/Sprout): a DOM clone travels from the hand to its hex.
    for (const f of flights) {
      if (time < f.at) {
        f.node.style.opacity = '0';
        continue;
      }
      const p = easeOut(clamp01((time - f.at) / (f.end - f.at)));
      const arc = -26 * Math.sin(Math.PI * clamp01((time - f.at) / (f.end - f.at)));
      f.node.style.opacity = p >= 1 ? '0' : '1';
      f.node.style.transform = `translate(${(f.dx * p).toFixed(2)}px, ${(f.dy * p + arc).toFixed(2)}px) scale(${(1 + (f.scale - 1) * p).toFixed(4)})`;
    }

    // The strike (a Bomb/Blast) paints on its own canvas over the board.
    paintStrike(time);

    // The board's weight: a short, deterministic shake when the Blast or the cut lands.
    const shakeFrom = clip.strike ? clip.strike.at + clip.strike.ms * 0.34 : clip.switchAt;
    const shakeT = time - shakeFrom;
    const shakeAmt = shakeT >= 0 && shakeT < 340 ? (1 - shakeT / 340) ** 2 * (clip.strike ? 7 : 3) : 0;
    $<HTMLElement>('#clip-board-wrap').style.transform = shakeAmt
      ? `translate(${(Math.sin(shakeT / 22) * shakeAmt).toFixed(2)}px, ${(Math.cos(shakeT / 27) * shakeAmt * 0.45).toFixed(2)}px)`
      : '';

    // The game's own score plate, before and after the move.
    const score = scoreAt(clip, time);
    if (!lastPaintedScore || lastPaintedScore[0] !== score[0] || lastPaintedScore[1] !== score[1]) {
      lastPaintedScore = [score[0], score[1]];
      paintScore(score);
    }

    // End card.
    const endOn = phase === 'end';
    const endEl = $<HTMLElement>('#clip-end');
    endEl.hidden = !endOn;
    if (endOn) endEl.style.opacity = String(easeOut(clamp01((time - CLIP_TIMING.endStart) / 300)));
  };

  // LED text painter: the same 5x7 alphabet and inks the cockpit uses.
  const paintDots = (g: CanvasRenderingContext2D, dots: readonly { x: number; y: number; r: number; tone: keyof typeof LED_INK }[], ox: number, oy: number): void => {
    for (const dot of dots) {
      const ink = LED_INK[dot.tone];
      g.beginPath();
      g.arc(ox + dot.x, oy + dot.y, dot.r, 0, Math.PI * 2);
      g.fillStyle = ink.fill;
      g.shadowColor = ink.glow;
      g.shadowBlur = dot.tone === 'red' ? 4 : 3.4;
      g.fill();
    }
  };

  const paintLedText = (g: CanvasRenderingContext2D, lines: readonly string[], w: number, h: number, tone: keyof typeof LED_INK): void => {
    plate(g, w, h, 14);
    const pad = 8;
    const widest = Math.max(...lines.map((line) => line.length * 14.5));
    const scale = Math.min((w - 2 * pad) / Math.max(1, widest), (h - 2 * pad) / (lines.length * 26 + (lines.length - 1) * 6));
    const layouts = lines.map((line) => ledLayout(line, false, tone, scale));
    const totalH = layouts.reduce((n, l) => n + l.height, 0) + (layouts.length - 1) * 6 * scale;
    let y = (h - totalH) / 2;
    for (const layout of layouts) {
      paintDots(g, layout.dots, (w - layout.width) / 2, y);
      y += layout.height + 6 * scale;
    }
  };

  // ---- sound -------------------------------------------------------------------
  let fx: RecordedFx | null = null;
  let ctx: AudioContext | null = null;
  let audioFrom = 0;
  const playSounds = (events: readonly ClipSoundEvent[]): void => {
    if (!fx) return;
    for (const e of events) {
      fx.play(CLIP_SOUND[e.sound], { gain: (e.gain ?? 1) / Math.max(0.01, clipSoundVolume(e.sound)), semis: e.semis ?? 0 });
    }
  };
  const unlockSound = (): void => {
    if (record || fx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    fx = new RecordedFx();
    fx.attach(ctx, master);
  };

  // ---- the clock ---------------------------------------------------------------
  const startOverlay = $<HTMLElement>('#clip-tap');
  const startAt = (): void => {
    if (started) return;
    started = true;
    startOverlay.hidden = true;
    unlockSound();
    startedAt = performance.now();
    audioFrom = 0;
  };
  if (autoplay) {
    startOverlay.hidden = true;
  }
  const onTap = (): void => {
    unlockSound();
    if (!started) startAt();
    else audioFrom = performance.now() - startedAt;
  };
  stage.addEventListener('pointerdown', onTap);
  window.addEventListener('keydown', onTap, { once: true });

  const frame = (): void => {
    if (!started) {
      requestAnimationFrame(frame);
      return;
    }
    const ms = performance.now() - startedAt;
    if (ms >= CLIP_TIMING.total) {
      paintAt(CLIP_TIMING.total);
      if (loop) {
        startedAt = performance.now();
        audioFrom = 0;
        switchPainted = false;
        flightsPainted = false;
        ghostLayer?.remove();
        ghostLayer = null;
        boardView.render(clip.before.board, NO_OVERLAY);
        for (const node of cardNodes.values()) node.style.opacity = '1';
        for (const f of flights) f.node.remove();
        flights = [];
        reveals = [];
        ghosts = [];
        fx?.reset();
      } else {
        return;
      }
    } else {
      paintAt(ms);
      if (fx && ms > audioFrom) {
        playSounds(soundsBetween(clip, audioFrom, ms));
        audioFrom = ms;
      }
    }
    requestAnimationFrame(frame);
  };

  paintPrompt();
  paintScore(clip.scoreBefore);
  paintAt(0);
  if (!record) requestAnimationFrame(frame);

  // ---- the page's public contract (live recording checks and the video exporter) --
  const api = {
    ready: true,
    duration: CLIP_TIMING.total,
    id: puzzle.id,
    difficulty: puzzle.difficulty,
    seek: async (ms: number): Promise<void> => {
      if (record) {
        if (ms < clip.switchAt && switchPainted) {
          // Rewind across the move: put the frozen position back.
          switchPainted = false;
          ghostLayer?.remove();
          ghostLayer = null;
          for (const f of flights) f.node.remove();
          flights = [];
          reveals = [];
          ghosts = [];
          boardView.render(clip.before.board, NO_OVERLAY);
        }
        if (ms < CLIP_TIMING.answerStart && flightsPainted) {
          for (const f of flights) f.node.remove();
          flights = [];
          flightsPainted = false;
        }
        paintAt(ms);
        await settleArt(svg);
      } else {
        startedAt = performance.now() - ms;
        audioFrom = ms;
        paintAt(ms);
      }
    },
    now: (): number => time,
    started: (): boolean => started,
    plan: () => ({
      usedCards: clip.usedCards,
      switchAt: clip.switchAt,
      flights: clip.flights,
      reveal: clip.reveal,
      removals: clip.removals,
      strike: clip.strike,
      sounds: clip.sounds,
      scoreBefore: clip.scoreBefore,
      scoreAfter: clip.scoreAfter,
    }),
    puzzle: () => puzzle,
    summary: () => `${puzzle.answer.t}${clip.strike ? ` (${clip.strike.cards === 2 ? 'Blast' : 'Bomb'})` : ''}`,
  };
  (window as unknown as { __clip: typeof api }).__clip = api;

  // A small identifier plate for the contact sheet only.
  if (sheet) {
    const badge = $<HTMLElement>('#clip-badge');
    badge.hidden = false;
    badge.textContent = `${puzzle.id.toUpperCase()} · ${puzzle.difficulty.toUpperCase()} · ${puzzle.level === null ? 'CLASSIC' : `LEVEL ${puzzle.level}`}`;
  }
};

boot().catch((err: unknown) => {
  const plate = document.getElementById('clip-error');
  if (plate) {
    plate.hidden = false;
    plate.textContent = `Clip Studio could not open this puzzle: ${err instanceof Error ? err.message : String(err)}`;
  }
  (window as unknown as { __clip?: { ready: boolean } }).__clip = { ready: false };
});
