// FEATURE STYLESHEETS ARE REAL .css FILES (docs/ARCHITECTURE.md, "Styles").
//
// A feature keeps its CSS in a `.css` file beside its module and imports it as a string,
// `import css from './online.css?inline'`, which it injects into a <style> once when it mounts —
// exactly the string, the place and the moment it had when the CSS was a template literal in TS.
// This plugin owns those `*.css?inline` imports:
//
//   - development and tests (the Vite dev server, Vitest): the file's text, byte for byte;
//   - the production build: the same CSS with its comments and spare whitespace removed, and
//     NOTHING ELSE changed — every declaration, value, vendor prefix and url() as written.
//
// Why not Vite's own `?inline`: its CSS minifier (lightningcss) rewrites declarations for the build's
// browser targets. Measured on these stylesheets (2026-12-04) it ADDS `-webkit-backdrop-filter`
// beside each unprefixed `backdrop-filter` (10 in the online styles alone, which would switch blur
// ON for iOS Safari 16–17 where those surfaces have never blurred), and with prefixing turned off it
// instead DROPS a written `-webkit-backdrop-filter` that sits before `backdrop-filter`. Its
// pipeline would also resolve `url('./hardware/…')` against the CSS file instead of the page.
// Comments and indentation are most of the size (346 KB -> 219 KB across the moved stylesheets), so
// a whitespace-only pass keeps nearly all the saving with none of that risk.
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import type { Plugin } from 'vite';

const QUERY = '?inline';
/** The module's id: `\0` marks it virtual; the `.js` ending keeps Vite's own CSS plugins (which
 *  claim every id ending in `.css`) from processing the stylesheet a second time. */
const PREFIX = '\0futasaku-inline-css:';
const SUFFIX = '.js';

/** One feature stylesheet as the build ships it: comments and whitespace out, everything else as written. */
export const minifyInlineCss = async (css: string, filename: string): Promise<{ code: string; warnings: string[] }> => {
  const result = await transform(css, {
    loader: 'css',
    minifyWhitespace: true, // and nothing else: no syntax rewrites, no target, so no prefixes added or dropped
    charset: 'utf8', // keep `content: '−'` as written instead of an escape
    sourcefile: filename,
    logLevel: 'silent',
  });
  return {
    code: result.code.trimEnd(),
    warnings: result.warnings.map((w) => `${w.text} (${filename}:${w.location?.line ?? '?'})`),
  };
};

export const inlineCss = (): Plugin => {
  let minify = false;
  return {
    name: 'futasaku-inline-css',
    enforce: 'pre',
    configResolved(config) {
      minify = config.command === 'build' && !!config.build.cssMinify;
    },
    async resolveId(source, importer) {
      if (!source.endsWith(`.css${QUERY}`)) return null;
      const file = await this.resolve(source.slice(0, -QUERY.length), importer, { skipSelf: true });
      return file ? PREFIX + file.id + SUFFIX : null;
    },
    async load(id) {
      if (!id.startsWith(PREFIX)) return null;
      const file = id.slice(PREFIX.length, -SUFFIX.length);
      this.addWatchFile(file);
      let css = await readFile(file, 'utf8');
      if (minify) {
        const minified = await minifyInlineCss(css, file);
        for (const warning of minified.warnings) this.warn(warning);
        css = minified.code;
      }
      return `export default ${JSON.stringify(css)};`;
    },
  };
};
