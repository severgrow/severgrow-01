// A feature's stylesheet as a string: `import css from './online.css?inline'` (web/build/inline-css.ts).
declare module '*.css?inline' {
  const css: string;
  export default css;
}
