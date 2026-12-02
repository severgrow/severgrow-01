// CONTENT STUDIO — turn the game's own board drawing into a picture a video frame can use.
//
// The board on screen is the real `BoardView` SVG. A video frame is a canvas. This module makes an
// exact copy of that SVG with every style it shows written inline and every picture embedded, and
// lets the browser paint it once into a bitmap. Nothing is redrawn by hand, so a clip's board is
// the game's board, pixel for pixel.
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The properties that decide how an SVG node looks. Anything else is layout the copy keeps anyway. */
const STYLE_PROPS = [
  'display', 'visibility', 'opacity', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linejoin', 'stroke-linecap', 'stroke-dasharray', 'stroke-dashoffset', 'paint-order', 'filter', 'mix-blend-mode',
  'isolation', 'transform', 'transform-origin', 'transform-box', 'clip-path', 'mask', 'stop-color', 'stop-opacity',
  'vector-effect', 'image-rendering', 'color',
] as const;

const dataUrls = new Map<string, Promise<{ url: string; w: number; h: number }>>();

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('could not read a picture'));
    reader.readAsDataURL(blob);
  });

/** A picture as a data URL plus its natural size (cached: a board reuses a handful of sprites). */
const embedded = (href: string): Promise<{ url: string; w: number; h: number }> => {
  const key = new URL(href, document.baseURI).href;
  let job = dataUrls.get(key);
  if (!job) {
    job = (async () => {
      const url = key.startsWith('data:') ? key : await blobToDataUrl(await (await fetch(key)).blob());
      const img = new Image();
      img.src = url;
      await img.decode();
      return { url, w: img.naturalWidth, h: img.naturalHeight };
    })();
    dataUrls.set(key, job);
  }
  return job;
};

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
 */
export const serializeSvg = async (svg: SVGSVGElement, pxWidth: number, pxHeight: number): Promise<string> => {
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
  return new XMLSerializer().serializeToString(copy);
};

/** Paint `svg` into a bitmap `pxWidth` wide (the height follows the viewBox). */
export const rasterizeSvg = async (svg: SVGSVGElement, pxWidth: number): Promise<HTMLCanvasElement> => {
  const box = svg.viewBox.baseVal;
  const pxHeight = Math.round((pxWidth * box.height) / box.width);
  const text = await serializeSvg(svg, pxWidth, pxHeight);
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
    g.drawImage(img, 0, 0, pxWidth, pxHeight);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
};
