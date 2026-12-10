// CONTENT STUDIO — THE PROFILE GRID, BEFORE YOU POST (owner, 2026-12-09, idea 7: "profile-grid preview
// of the next 9 covers"). The page's next nine clips, each as its cover picture cut exactly as TikTok's
// and Instagram's profile grids cut it (the middle 3:4, GRID_WINDOW in src/studio/cover.ts), three to a
// row, the last one posted first. A still picture: each cell is drawn once when the panel opens.
import { drawCover } from './render.js';
import type { StudioArt } from './render.js';
import { FRAME } from '../../../src/studio/script.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { GRID_WINDOW } from '../../../src/studio/cover.js';
import { GRID_CELLS, profileOrder } from '../../../src/studio/showcase.js';

export type GridClip = { id: string; script: ClipScript; art: () => Promise<StudioArt> };

const CELL_W = 360;
const CELL_H = Math.round((CELL_W * 4) / 3);

/** One cover, cut to the grid's 3:4, at cell size. */
const paintCell = (cell: HTMLCanvasElement, script: ClipScript, art: StudioArt): void => {
  const full = document.createElement('canvas');
  full.width = FRAME.w;
  full.height = FRAME.h;
  drawCover(full.getContext('2d', { alpha: false })!, script, art);
  const win = GRID_WINDOW.threeFour;
  const g = cell.getContext('2d', { alpha: false })!;
  g.drawImage(full, 0, win.top, FRAME.w, win.bottom - win.top, 0, 0, cell.width, cell.height);
  full.width = 0;
};

export type GridPreview = { el: HTMLElement; open: (clips: readonly GridClip[]) => void; close: () => void; readonly isOpen: boolean };

export const mountGridPreview = (onClose: () => void): GridPreview => {
  const el = document.createElement('section');
  el.className = 'st-sheet st-grid-sheet';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Profile grid preview');
  const title = document.createElement('h2');
  title.textContent = 'Your profile grid';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn ghost st-btn small st-close';
  close.textContent = 'Close';
  const bar = document.createElement('div');
  bar.className = 'st-detail-bar';
  bar.append(title, close);
  const line = document.createElement('p');
  line.className = 'st-hint st-grid-line';
  const grid = document.createElement('div');
  grid.className = 'st-profile-grid';
  const frame = document.createElement('div');
  frame.className = 'st-profile';
  frame.append(grid);
  el.append(bar, line, frame);

  let opened = 0;
  const shut = (): void => {
    if (el.hidden) return;
    el.hidden = true;
    opened++;
    grid.replaceChildren();
    onClose();
  };
  close.addEventListener('click', shut);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') shut();
  });

  const open = (clips: readonly GridClip[]): void => {
    const run = ++opened;
    const shown = profileOrder(clips);
    line.textContent = `How your profile looks once ${shown.length === 1 ? 'this clip is' : `these ${shown.length} clips are`} posted in order: the newest top-left. TikTok and Instagram show the middle 3:4 of each cover, exactly as cut here.`;
    const cells = shown.map((c) => {
      const cell = document.createElement('canvas');
      cell.className = 'st-grid-cell';
      cell.width = CELL_W;
      cell.height = CELL_H;
      cell.setAttribute('role', 'img');
      cell.setAttribute('aria-label', `Cover of ${c.id.toUpperCase()}`);
      return cell;
    });
    // the empty places of a short grid stay as a profile shows them: dark
    const blanks = Array.from({ length: Math.max(0, (3 - (shown.length % 3)) % 3) }, () => {
      const b = document.createElement('span');
      b.className = 'st-grid-blank';
      return b;
    });
    grid.replaceChildren(...cells, ...blanks);
    el.hidden = false;
    close.focus();
    // one cover after another, so the first is there at once and the page stays answerable
    void (async () => {
      for (let i = 0; i < shown.length && i < GRID_CELLS; i++) {
        // (one cover that fails to load leaves its place dark; the rest still arrive)
        const art = await shown[i]!.art().catch(() => null);
        if (run !== opened) return;
        if (!art) {
          cells[i]!.classList.add('failed');
          continue;
        }
        paintCell(cells[i]!, shown[i]!.script, art);
        cells[i]!.classList.add('ready');
      }
    })();
  };

  return {
    el,
    open,
    close: shut,
    get isOpen() {
      return !el.hidden;
    },
  };
};
