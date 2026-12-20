// THE PAGE'S STYLESHEET, as the source-reading tests see it: `web/src/style.css` with each of its
// parts written back in where it is imported — `@import "./styles/NN-name.css";` replaced by that
// file's text — so the result is the one sheet the browser gets, in cascade order.
//
// style.css was one file of ten thousand lines; on 2026-12-20 it was cut at its section headings into
// the ordered parts under `web/src/styles/`, nothing reordered (the built stylesheet is the same
// bytes). Many tests read the sheet as text and pin that a rule is there, is NOT there, or comes
// before another. A test that reads this keeps exactly the promise it made about style.css: the
// rules just live in more than one file now. The two imports that were always there (fonts.css,
// ui/instrument.css) stay as the `@import` lines they were.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const PART = /^@import "\.\/(styles\/[^"]+\.css)";\n/gm;

/** The parts of style.css, in the order it imports them (paths relative to web/src/, e.g. `styles/01-tokens-and-base.css`). */
export const styleParts = (): string[] => [...readFileSync(`${SRC}style.css`, 'utf8').matchAll(PART)].map((match) => match[1]!);

/** style.css with every part's text in the place of its `@import` line: the whole sheet, in cascade order. */
export const styleSource = (): string =>
  readFileSync(`${SRC}style.css`, 'utf8').replace(PART, (_line, part: string) => readFileSync(`${SRC}${part}`, 'utf8'));
