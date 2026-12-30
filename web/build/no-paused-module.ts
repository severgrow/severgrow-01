import { parseAst } from 'rolldown/parseAst';

type Node = { type: string; start: number; end: number; [key: string]: unknown };

const waits = (node: unknown): boolean => {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(waits);
  const n = node as Node;
  if (typeof n.type === 'string' && (/Function|MethodDefinition|PropertyDefinition|StaticBlock/.test(n.type))) return false;
  if (n.type === 'AwaitExpression') return true;
  return Object.entries(n).some(([key, value]) => key !== 'type' && waits(value));
};
const body = (code: string): Node[] => (parseAst(code) as unknown as { body: Node[] }).body;

/** Does this file stop half way to wait for something (`await` outside every function)? */
export const pausesHalfWay = (code: string): boolean => /\bawait\b/.test(code) && waits(body(code));

/**
 * NO FILE MAY PAUSE HALF WAY (2026-12-30). main.ts waits for its parts in the middle of its start. When the page
 * was refreshed or left in that moment, the iPhone's engine asked the stopped file to go on, got nothing back and
 * asked again, for ever: the NEXT page never opened (docs/PERFORMANCE-RELIABILITY-2026-11.md, "The second
 * refresh"). The same code inside an ordinary async function is simply dropped with its page. So everything below
 * the imports moves into one. Only a file nobody imports from can move: any other one fails the build.
 */
export const unpaused = (code: string, name: string, exported: readonly string[]): string | null => {
  if (!pausesHalfWay(code)) return null;
  const nodes = body(code);
  if (exported.length > 0 || nodes.some((n) => n.type.startsWith('Export') && !(n.type === 'ExportNamedDeclaration' && !n['source'] && !n['declaration'] && (n['specifiers'] as unknown[]).length === 0)))
    throw new Error(`${name} waits for something outside a function and others import from it: move the wait into a function (web/build/no-paused-module.ts).`);
  const top = nodes.filter((n) => n.type === 'ImportDeclaration');
  let rest = '', at = 0;
  for (const n of nodes.filter((x) => x.type === 'ImportDeclaration' || x.type.startsWith('Export'))) { rest += code.slice(at, n.start); at = n.end; }
  rest += code.slice(at);
  return `${top.map((n) => code.slice(n.start, n.end)).join('\n')}\n(async()=>{${rest}\n})();\n`;
};

export const noPausedModule = () => ({
  name: 'no-paused-module',
  renderChunk(code: string, chunk: { fileName: string; exports: string[] }) {
    const next = unpaused(code, chunk.fileName, chunk.exports);
    return next === null ? null : { code: next, map: null };
  },
});
