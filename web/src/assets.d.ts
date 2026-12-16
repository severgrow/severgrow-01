// Vite asset URLs (import x from './file.woff2?url')
declare module '*?url' {
  const url: string;
  export default url;
}

declare module '*.webp?inline' {
  const dataUrl: string;
  export default dataUrl;
}

// Vite raw text (import svg from './file.svg?raw')
declare module '*?raw' {
  const text: string;
  export default text;
}

declare module '*.webp' {
  const url: string;
  export default url;
}

declare module '*.css' {}

// A worker whose code rides inside the file that starts it (import W from './x.worker.ts?worker&inline')
declare module '*?worker&inline' {
  const WorkerConstructor: new () => Worker;
  export default WorkerConstructor;
}

// Vite's file lists, resolved at build time (ui/sharp-art.ts:
// import.meta.glob<string>('../assets/x/*.webp', { eager: true, query: '?url', import: 'default' })).
interface ImportMeta {
  glob<T = unknown>(pattern: string, options: { eager: true; query?: string; import?: string }): Record<string, T>;
}
