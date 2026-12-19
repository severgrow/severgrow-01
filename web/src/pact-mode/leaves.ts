// PACT plates (docs/PACT.md, Phase 3): one engraved leaf per tree, drawn as line art on a 24x24
// grid. Pure: each tree's pictogram is a string of SVG elements, built once from a few shapes.
// Every pact has its own tree (src/pact/pool.ts), so a plate is recognised by its leaf at a glance.

const f = (n: number) => String(Math.round(n * 100) / 100);

/** A pointed leaf blade from (x, y), `len` long and `w` wide at its middle, turned `rot` degrees. */
const blade = (len: number, w: number, rot = 0, x = 12, y = 21, rib = true): string => {
  const d = `M${f(x)} ${f(y)}C${f(x - w)} ${f(y - len * 0.3)} ${f(x - w)} ${f(y - len * 0.72)} ${f(x)} ${f(y - len)}` +
    `C${f(x + w)} ${f(y - len * 0.72)} ${f(x + w)} ${f(y - len * 0.3)} ${f(x)} ${f(y)}Z`;
  const t = rot ? ` transform="rotate(${rot} ${f(x)} ${f(y)})"` : '';
  return `<path d="${d}"${t}/>` + (rib ? `<path d="M${f(x)} ${f(y)}L${f(x)} ${f(y - len * 0.86)}"${t}/>` : '');
};

/** A straight stroke from (x, y), `len` long, turned `rot` degrees (0 points up). */
const line = (len: number, rot: number, x: number, y: number): string =>
  `<path d="M${f(x)} ${f(y)}L${f(x)} ${f(y - len)}" transform="rotate(${rot} ${f(x)} ${f(y)})"/>`;

const path = (d: string) => `<path d="${d}"/>`;
const dot = (x: number, y: number, r: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`;

const range = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let v = from; v <= to + 1e-9; v += step) out.push(v);
  return out;
};

/** Paired straight veins up a midrib at x = 12, for the broad leaves. */
const veins = (ys: readonly number[], reach: number, rise: number): string =>
  ys.map((y) => path(`M12 ${f(y)}L${f(12 - reach)} ${f(y - rise)}M12 ${f(y)}L${f(12 + reach)} ${f(y - rise)}`)).join('');

export const LEAVES: Readonly<Record<string, string>> = {
  // a hand of five leaflets from one stalk
  Chestnut: [-72, -36, 0, 36, 72].map((r, i) => blade([8, 12, 15, 12, 8][i]!, [2.4, 2.9, 3.2, 2.9, 2.4][i]!, r, 12, 20)).join('') + path('M12 20L12 23'),
  // a thorny twig: two small leaves and a thorn
  Blackthorn: path('M5 22L18.5 5') + blade(7, 2.6, -48, 9, 17) + blade(7, 2.6, 42, 13.8, 11) + path('M15.6 8.6L19.6 9.6M16.6 7.2L20.2 6.4'),
  // a feather of tiny leaflets
  Acacia: path('M12 22.5L12 3') + range(5, 19, 3.5).map((y) => blade(4.2, 1.3, -72, 12, y, false) + blade(4.2, 1.3, 72, 12, y, false)).join(''),
  // a tuft of soft needles
  Larch: range(-66, 66, 16.5).map((r) => line(r === 0 ? 10 : 8.5, r, 12, 15)).join('') + path('M12 15L12 22.5') + dot(12, 15, 1.4),
  // a round leaf with a notch at its tip
  Alder: path('M12 21C5.2 18 4.2 9.6 7.8 5.6C9.6 3.8 11.4 4.4 12 6.2C12.6 4.4 14.4 3.8 16.2 5.6C19.8 9.6 18.8 18 12 21Z') + path('M12 21L12 6.6') + veins([16.5, 12.5, 9], 4.6, 2.4),
  // a scaled sprig with two berries
  Juniper: path('M12 22.5L12 3.5') + range(5, 17, 3).map((y) => path(`M8.6 ${f(y + 2.4)}L12 ${f(y)}L15.4 ${f(y + 2.4)}`)).join('') + dot(16.6, 18.4, 1.5) + dot(7.4, 20, 1.5),
  // flat needles climbing a twig
  Redwood: path('M12 22.5L12 2.5') + range(5, 19.5, 2.4).map((y) => line(4.8, -62, 12, y) + line(4.8, 62, 12, y)).join(''),
  // one great broad leaf
  Teak: blade(18, 7.2, 0, 12, 21.5) + veins([17.5, 13.5, 9.5], 5.4, 2.6),
  // a bent twig with level needles and one berry
  Yew: path('M4 19Q11 14 20 5') + [0.18, 0.36, 0.54, 0.72].map((t) => {
    const x = 4 + 16 * t;
    const y = 19 - 14 * t - Math.sin(Math.PI * t) * 2.6;
    return line(3.8, -45, x, y) + line(3.8, 135, x, y);
  }).join('') + dot(7.4, 8, 2.2) + dot(7.4, 8, 0.5),
  // slender pairs and one olive
  Olive: path('M12 22.5L12 4') + blade(9, 1.6, -56, 12, 17) + blade(9, 1.6, 56, 12, 17) + blade(8, 1.5, -48, 12, 11) + blade(8, 1.5, 48, 12, 11) + blade(4.5, 1.2, 0, 12, 6.5, false) + '<ellipse cx="17.6" cy="20.2" rx="1.7" ry="2.3"/>',
  // a heart-shaped leaf
  Lime: path('M12 21C6 16.8 3.8 12.2 4.6 8.6C5.4 5.4 9 4.6 12 7.4C15 4.6 18.6 5.4 19.4 8.6C20.2 12.2 18 16.8 12 21Z') + path('M12 21L12 7.8M12 21L12 23.5') + veins([16.4, 12.6], 4.4, 2.2),
  // two winged seeds, the spinner
  Sycamore: path('M12 14.5C8.2 13.4 4.6 9.6 5 4.4C8.4 5 11 9 12 14.5Z') + path('M12 14.5C15.8 13.4 19.4 9.6 19 4.4C15.6 5 13 9 12 14.5Z') + dot(10.6, 15.2, 1.6) + dot(13.4, 15.2, 1.6) + path('M12 16.6L12 22.5'),
  // an oval leaf with straight parallel veins
  Beech: blade(16.5, 5.8, 0, 12, 20.5) + veins(range(7.5, 17.5, 2.5), 4.6, 2.2),
  // the pointed five-lobed leaf
  Maple: path('M12 2.2L13.6 6.4L17 5L16 8.6L21 8.4L18.4 11.6L20.2 13.4L15 14.6L15.6 17.6L12.8 16.2L12.8 21.6L11.2 21.6L11.2 16.2L8.4 17.6L9 14.6L3.8 13.4L5.6 11.6L3 8.4L8 8.6L7 5L10.4 6.4Z') + path('M12 16L12 5.4M12 16L18.6 8.8M12 16L5.4 8.8'),
  // the tall tree itself
  Spruce: path('M12 2.4L16.2 8.2H14.2L18.2 13.2H15.6L19.6 18.6H13.2V22H10.8V18.6H4.4L8.4 13.2H5.8L9.8 8.2H7.8Z'),
  // a lobed hawthorn wedge with two small haws by its stalk
  Hawthorn: path('M12 20.6C9.2 18.8 6.8 16 5.8 13L7.6 12.5L5.2 9.9L8.2 9.3L7.4 5.9L10.3 7.1L12 3.6L13.7 7.1L16.6 5.9L15.8 9.3L18.8 9.9L16.4 12.5L18.2 13C17.2 16 14.8 18.8 12 20.6Z') + path('M12 20.6L12 7.6M12 20.6L12 23') + dot(9.4, 21.6, 1.2) + dot(14.6, 21.6, 1.2),
  // a toothed triangle on a long stalk
  Birch: path('M12 3.4L13.6 5.6L14.4 5.4L15.4 7.8L16.2 7.6L17.2 10L18 9.9L18.8 12.6L19.4 12.8L19.6 15.2C17.6 17.4 14.8 18.6 12 19C9.2 18.6 6.4 17.4 4.4 15.2L4.6 12.8L5.2 12.6L6 9.9L6.8 10L7.8 7.6L8.6 7.8L9.6 5.4L10.4 5.6Z') + path('M12 19L12 6M12 19L12 23') + veins([16, 12.6, 9.4], 4.4, 2.4),
};

/** One tree's pictogram as a complete, decorative SVG (the plate's words name it). */
export const leafSvg = (tree: string, cls = 'pact-leaf'): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${LEAVES[tree] ?? ''}</g></svg>`;
