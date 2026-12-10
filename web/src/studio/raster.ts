// CONTENT STUDIO — turn the game's own board drawing into a picture a video frame can use.
//
// The board on screen is the real `BoardView` SVG. A video frame is a canvas. This module makes an
// exact copy of that SVG with every style it shows written inline and every picture embedded, and
// lets the browser paint it once into a bitmap. Nothing is redrawn by hand, so a clip's board is
// the game's board, pixel for pixel.
import { inkOf, picturesUnpainted } from '../../../src/studio/shots.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The properties that decide how an SVG node looks. Anything else is layout the copy keeps anyway. */
const STYLE_PROPS = [
  'display', 'visibility', 'opacity', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linejoin', 'stroke-linecap', 'stroke-dasharray', 'stroke-dashoffset', 'paint-order', 'filter', 'mix-blend-mode',
  'isolation', 'transform', 'transform-origin', 'transform-box', 'clip-path', 'mask', 'stop-color', 'stop-opacity',
  'vector-effect', 'image-rendering', 'color',
] as const;

/** A picture ready to be embedded: its data, its natural size, and how much of a small cell it inks. */
type Picture = { url: string; w: number; h: number; ink: number };
const dataUrls = new Map<string, Promise<Picture>>();

/** The side, in picture pixels, of the cell each embedded picture is painted into under the board. */
const PROBE_PX = 12;
const inkIn = (img: HTMLImageElement): number => {
  const c = document.createElement('canvas');
  c.width = PROBE_PX;
  c.height = PROBE_PX;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return 0;
  g.drawImage(img, 0, 0, PROBE_PX, PROBE_PX);
  return inkOf(g.getImageData(0, 0, PROBE_PX, PROBE_PX).data);
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('could not read a picture'));
    reader.readAsDataURL(blob);
  });

/**
 * A picture as a data URL plus its natural size (cached: a board reuses a handful of sprites).
 *
 * A DOWNLOAD THAT FAILED ONCE IS NOT REMEMBERED (owner, 2026-12-10: "not all the skin tile actually
 * load"). The cache used to keep the failure itself, so one dropped request for a set's sheet broke
 * every later board that set appears on, until the page was reloaded. Now a picture is asked for a
 * second time before it counts as failed, an error page is not taken for a picture, and a failure
 * leaves the cache so the next clip asks afresh.
 */
const fetchPicture = async (key: string): Promise<Picture> => {
  let url = key;
  if (!key.startsWith('data:')) {
    const res = await fetch(key);
    if (!res.ok) throw new Error(`a board picture did not download (${res.status})`);
    url = await blobToDataUrl(await res.blob());
  }
  const img = new Image();
  img.src = url;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight) throw new Error('a board picture is empty');
  return { url, w: img.naturalWidth, h: img.naturalHeight, ink: inkIn(img) };
};
const embedded = (href: string): Promise<Picture> => {
  const key = new URL(href, document.baseURI).href;
  let job = dataUrls.get(key);
  if (!job) {
    const mine = fetchPicture(key).catch(() => fetchPicture(key));
    job = mine;
    dataUrls.set(key, mine);
    mine.catch(() => {
      if (dataUrls.get(key) === mine) dataUrls.delete(key);
    });
  }
  return job;
};

/**
 * How long to wait before painting a photograph again when some of its pictures were not painted
 * (four more tries, 0.75 s in all; a browser that is still decoding them needs a moment, not a new
 * photograph).
 */
const REPAINT_WAITS_MS = [50, 100, 200, 400] as const;
const paintedSoon = async (paint: () => boolean): Promise<boolean> => {
  for (let again = 0; ; again++) {
    if (paint()) return true;
    const wait = REPAINT_WAITS_MS[again];
    if (wait === undefined) return false;
    await new Promise((r) => setTimeout(r, wait));
  }
};

/**
 * CAN THIS BROWSER PAINT THE CELLS AT ALL? Asked once, with a picture of four pixels built the way
 * a photograph is (a picture inside a symbol inside a nested frame, and a cell under it that uses
 * the same picture). A browser that never paints that cell would fail every photograph for a reason
 * that has nothing to do with the tiles, so there the check stands down and photographs are made
 * as they were before it existed. `paintCheck()` says which.
 */
let cells: Promise<boolean> | null = null;
let cellsState: 'unknown' | 'on' | 'off' = 'unknown';
export const paintCheck = (): 'unknown' | 'on' | 'off' => cellsState;
const cellsWork = (): Promise<boolean> =>
  (cells ??= (async () => {
    let works = false;
    try {
      const dot = document.createElement('canvas');
      dot.width = 2;
      dot.height = 2;
      const dg = dot.getContext('2d')!;
      dg.fillStyle = '#111'; // (any solid colour: only whether it was painted is read)
      dg.fillRect(0, 0, 2, 2);
      const P = PROBE_PX;
      const text = `<svg xmlns="${SVG_NS}" width="${P}" height="${P * 2}" viewBox="0 0 ${P} ${P * 2}"><svg x="0" y="0" width="${P}" height="${P}" viewBox="0 0 2 2"><defs><symbol id="s" viewBox="0 0 2 2"><image id="p" href="${dot.toDataURL('image/png')}" width="2" height="2"/></symbol></defs></svg><use href="#p" transform="translate(0 ${P}) scale(${P / 2} ${P / 2})"/></svg>`;
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = P;
        c.height = P * 2;
        const g = c.getContext('2d', { willReadFrequently: true })!;
        works = await paintedSoon(() => {
          g.clearRect(0, 0, P, P * 2);
          g.drawImage(img, 0, 0, P, P * 2);
          return picturesUnpainted(g.getImageData(0, P, P, P).data, P, P, [1]) === 0;
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      works = false;
    }
    cellsState = works ? 'on' : 'off';
    return works;
  })());

/**
 * Write an element's transform as one absolute matrix.
 *
 * The page positions things with `transform-origin` and `transform-box: fill-box`, where the origin
 * is measured from the element's own bounding box. A copy's bounding box is not always the page's
 * (a strength stone's box is the whole sprite sheet it is cut from), so the origin is resolved here,
 * against the LIVE element, and folded into the matrix. The copy then needs no origin at all, and
 * every stone, tile and mark lands exactly where the game drew it.
 */
const bakeTransform = (from: SVGElement, to: SVGElement, cs: CSSStyleDeclaration): void => {
  const value = cs.transform;
  if (!value || value === 'none') {
    to.style.setProperty('transform', 'none');
    return;
  }
  const m = /^matrix\(([^)]+)\)$/.exec(value);
  if (!m) {
    to.style.setProperty('transform', value);
    return;
  }
  const [a, b, c, d, e, f] = m[1]!.split(',').map(Number) as [number, number, number, number, number, number];
  const [ox0, oy0] = cs.transformOrigin.split(' ').map((n) => parseFloat(n) || 0) as [number, number];
  let ox = ox0;
  let oy = oy0;
  if (cs.transformBox !== 'view-box' && typeof (from as unknown as SVGGraphicsElement).getBBox === 'function') {
    try {
      const box = (from as unknown as SVGGraphicsElement).getBBox();
      ox += box.x;
      oy += box.y;
    } catch {
      /* an element with no geometry has no box: its origin is the user-space origin */
    }
  }
  const e2 = e + ox - (a * ox + c * oy);
  const f2 = f + oy - (b * ox + d * oy);
  to.removeAttribute('transform');
  to.style.setProperty('transform', `matrix(${a}, ${b}, ${c}, ${d}, ${e2}, ${f2})`);
  to.style.setProperty('transform-origin', '0px 0px');
  to.style.setProperty('transform-box', 'view-box');
};

const localUrl = (value: string): string => value.replace(/url\((["']?)[^)"']*#([^)"']+)\1\)/g, 'url(#$2)');

/**
 * A self-contained copy of `svg` as text. Every `<image>` becomes a `<use>` of one shared symbol,
 * so a sprite used by twenty tiles is embedded once.
 *
 * UNDER THE BOARD, ONE SMALL CELL PER PICTURE (owner, 2026-12-10: "not all the skin tile actually
 * load"): `strip` more pixels of height, in which every embedded picture is painted once more, small.
 * `inks[i]` is how solid cell `i` is when its picture is painted. See `rasterizeSvg`.
 */
const serialize = async (svg: SVGSVGElement, pxWidth: number, pxHeight: number): Promise<{ text: string; inks: number[]; strip: number }> => {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const live = [svg, ...svg.querySelectorAll<SVGElement>('*')];
  const mirror = [copy, ...copy.querySelectorAll<SVGElement>('*')];
  for (let i = 0; i < live.length; i++) {
    const from = live[i]!;
    const to = mirror[i]!;
    if (from instanceof SVGDefsElement || from.closest('defs')) {
      // gradient stops and clip shapes only need their paint
      const cs = getComputedStyle(from);
      for (const p of ['stop-color', 'stop-opacity', 'fill', 'stroke', 'opacity'] as const) to.style.setProperty(p, localUrl(cs.getPropertyValue(p)));
      continue;
    }
    const cs = getComputedStyle(from);
    for (const p of STYLE_PROPS) {
      if (p === 'transform' || p === 'transform-origin' || p === 'transform-box') continue;
      const v = cs.getPropertyValue(p);
      if (v) to.style.setProperty(p, localUrl(v));
    }
    bakeTransform(from, to, cs);
    to.style.setProperty('animation', 'none');
    to.style.setProperty('transition', 'none');
  }
  // nodes the page hides do not need their pictures
  for (const node of [...copy.querySelectorAll<SVGElement>('*')]) if (node.style.display === 'none') node.remove();

  const symbols = new Map<string, string>();
  const pictures: Picture[] = [];
  const defs = document.createElementNS(SVG_NS, 'defs');
  for (const image of [...copy.querySelectorAll('image')]) {
    const href = image.getAttribute('href') ?? image.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    if (!href) continue;
    const art = await embedded(href);
    const ratio = image.getAttribute('preserveAspectRatio') ?? 'xMidYMid meet';
    const id = `${art.url.length}:${art.url.slice(-48)}:${ratio}`;
    let symbolId = symbols.get(id);
    if (!symbolId) {
      symbolId = `studio-img-${symbols.size}`;
      symbols.set(id, symbolId);
      const symbol = document.createElementNS(SVG_NS, 'symbol');
      symbol.setAttribute('id', symbolId);
      symbol.setAttribute('viewBox', `0 0 ${art.w} ${art.h}`);
      symbol.setAttribute('preserveAspectRatio', ratio);
      const inner = document.createElementNS(SVG_NS, 'image');
      inner.setAttribute('id', `studio-pic-${pictures.length}`);
      pictures.push(art);
      inner.setAttribute('href', art.url);
      inner.setAttribute('width', String(art.w));
      inner.setAttribute('height', String(art.h));
      symbol.append(inner);
      defs.append(symbol);
    }
    // The look (clip, mask, opacity, transform) goes on a wrapping group: a `<use>` shifts its own
    // coordinate system by x/y, and a clip-path written on it would be shifted too.
    const wrap = document.createElementNS(SVG_NS, 'g');
    for (const name of ['class', 'style', 'clip-path', 'mask', 'opacity']) {
      const v = image.getAttribute(name);
      if (v !== null) wrap.setAttribute(name, v);
    }
    const use = document.createElementNS(SVG_NS, 'use');
    for (const name of ['x', 'y', 'width', 'height']) {
      const v = image.getAttribute(name);
      if (v !== null) use.setAttribute(name, v);
    }
    use.setAttribute('href', `#${symbolId}`);
    wrap.append(use);
    image.replaceWith(wrap);
  }
  copy.prepend(defs);
  copy.setAttribute('xmlns', SVG_NS);
  copy.setAttribute('width', String(pxWidth));
  copy.setAttribute('height', String(pxHeight));
  copy.removeAttribute('class');
  copy.removeAttribute('id');
  copy.style.cssText = '';
  // (no pictures to look for, or a browser that cannot paint the cells at all: the plain picture)
  if (pictures.length === 0 || !(await cellsWork())) return { text: new XMLSerializer().serializeToString(copy), inks: [], strip: 0 };
  // The board keeps its own frame (a nested picture, cut at its edge exactly as before); the cells
  // stand under it, each the very picture the board uses (the same element, not a second copy of it).
  const perRow = Math.max(1, Math.floor(pxWidth / PROBE_PX));
  const strip = Math.ceil(pictures.length / perRow) * PROBE_PX;
  const outer = document.createElementNS(SVG_NS, 'svg');
  outer.setAttribute('xmlns', SVG_NS);
  outer.setAttribute('width', String(pxWidth));
  outer.setAttribute('height', String(pxHeight + strip));
  outer.setAttribute('viewBox', `0 0 ${pxWidth} ${pxHeight + strip}`);
  copy.setAttribute('x', '0');
  copy.setAttribute('y', '0');
  outer.append(copy);
  pictures.forEach((art, i) => {
    const cell = document.createElementNS(SVG_NS, 'use');
    cell.setAttribute('href', `#studio-pic-${i}`);
    cell.setAttribute('transform', `translate(${(i % perRow) * PROBE_PX} ${pxHeight + Math.floor(i / perRow) * PROBE_PX}) scale(${PROBE_PX / art.w} ${PROBE_PX / art.h})`);
    outer.append(cell);
  });
  return { text: new XMLSerializer().serializeToString(outer), inks: pictures.map((p) => p.ink), strip };
};

export const serializeSvg = async (svg: SVGSVGElement, pxWidth: number, pxHeight: number): Promise<string> => (await serialize(svg, pxWidth, pxHeight)).text;

let repaints = 0;
/** How many times a photograph had to be painted again since the page opened (the browser suite reads it). */
export const repaintCount = (): number => repaints;

/** Paint `svg` into a bitmap `pxWidth` wide (the height follows the viewBox). */
export const rasterizeSvg = async (svg: SVGSVGElement, pxWidth: number): Promise<HTMLCanvasElement> => {
  const box = svg.viewBox.baseVal;
  const pxHeight = Math.round((pxWidth * box.height) / box.width);
  const { text, inks, strip } = await serialize(svg, pxWidth, pxHeight);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = pxWidth;
    canvas.height = pxHeight;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('this browser cannot draw to a canvas');
    if (strip === 0) {
      g.drawImage(img, 0, 0, pxWidth, pxHeight);
      return canvas;
    }
    // EVERY PICTURE MUST HAVE BEEN PAINTED. The whole thing (board, then the cells under it) is
    // painted in one go on a working sheet; the cells are read; and only a sheet in which every
    // picture showed is copied, board only, into the photograph. A sheet with a picture missing is
    // painted again a moment later, from the same decoded picture, and after four more tries the
    // photograph fails out loud instead of going into a clip with tiles missing.
    const sheet = document.createElement('canvas');
    sheet.width = pxWidth;
    sheet.height = pxHeight + strip;
    const sg = sheet.getContext('2d');
    if (!sg) throw new Error('this browser cannot draw to a canvas');
    try {
      for (let again = 0; ; again++) {
        sg.clearRect(0, 0, sheet.width, sheet.height);
        sg.drawImage(img, 0, 0, sheet.width, sheet.height);
        const unpainted = picturesUnpainted(sg.getImageData(0, pxHeight, pxWidth, strip).data, pxWidth, PROBE_PX, inks);
        if (unpainted === 0) break;
        const wait = REPAINT_WAITS_MS[again];
        if (wait === undefined) throw new Error(`${unpainted} of the board's ${inks.length} pictures were not painted`);
        repaints++;
        await new Promise((r) => setTimeout(r, wait));
      }
      g.drawImage(sheet, 0, 0);
    } finally {
      // (a phone has little picture memory: the working sheet is given back at once)
      sheet.width = 0;
      sheet.height = 0;
    }
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
};
