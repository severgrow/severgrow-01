// Where the board sits. Every picture is moved and scaled so the 37 hexes land on the same spot and size.
//
// `measure` reads the hexes the old build itself drew (their names are "q,r"), so nothing is guessed.
export type Fit = { x: number; y: number; hex: number; n: number };

/** Centre of the board and the hex size (centre to corner), in page pixels. */
export const measure = (page: any): Promise<Fit | null> => page.evaluate(() => {
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; };
  const cells = [...document.querySelectorAll('#board .hex-cell[data-key]')];
  const list = cells.length ? cells.map((c) => box(c.querySelector('.hex') ?? c)) : [...document.querySelectorAll('#board polygon.hex')].map(box);
  if (list.length < 7) return null;
  const x = list.reduce((s, c) => s + c.x, 0) / list.length, y = list.reduce((s, c) => s + c.y, 0) / list.length;
  // the distance to the nearest neighbour is the same for every hex: sqrt(3) times the hex size
  let near = 0;
  for (const a of list) near += Math.min(...list.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
  return { x, y, hex: near / list.length / Math.sqrt(3), n: list.length };
});

/** The video's fixed stage, in video pixels. `hex` is the one hex size every version is brought to. */
export const VERTICAL = { width: 1080, height: 1920, screen: { x: 90, y: 330, w: 900, h: 1536, r: 54 }, board: { x: 540, y: 990, hex: 66 } };
export const LANDSCAPE = { width: 1920, height: 1080, screen: { x: 48, y: 48, w: 1824, h: 984, r: 44 }, board: { x: 700, y: 540, hex: 72 } };
