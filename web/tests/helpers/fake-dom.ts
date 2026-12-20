// A tiny, honest DOM for the skin-picker tests (the suite runs in node; no jsdom here). It supports
// exactly what the picker builds and marks: elements, attributes, classes, simple selectors and the
// append/insertBefore/parent wiring. Nothing here pretends to lay out or animate.
export type FakeEl = {
  nodeType: number;
  tag: string;
  id: string;
  className: string;
  textContent: string;
  hidden: boolean;
  dataset: Record<string, string>;
  style: Record<string, string>;
  attrs: Record<string, string>;
  children: FakeEl[];
  parentElement: FakeEl | null;
  append(...nodes: FakeEl[]): void;
  /** Adds the nodes before the first child. */
  prepend(...nodes: FakeEl[]): void;
  /** Drops every child and takes these instead. */
  replaceChildren(...nodes: FakeEl[]): void;
  appendChild(node: FakeEl): void;
  insertBefore(node: FakeEl, before: FakeEl | null): void;
  /** Leaves its parent (no-op when it has none). */
  remove(): void;
  setAttribute(key: string, value: string): void;
  getAttribute(key: string): string | null;
  removeAttribute(key: string): void;
  addEventListener(name: string, handler: (event: unknown) => void, options?: unknown): void;
  removeEventListener(name: string, handler: (event: unknown) => void): void;
  /** What was registered on this node, in order, with the options it was registered with. */
  heard: Heard[];
  /** What the browser does when the event reaches this node: every listener for it runs, in order. */
  fire(name: string, event?: Record<string, unknown>): FakeEvent;
  classList: {
    toggle(name: string, on?: boolean): void;
    add(name: string): void;
    remove(name: string): void;
    contains(name: string): boolean;
  };
  focus(options?: unknown): void;
  closest(selector: string): FakeEl | null;
  /** True for the node itself and anything inside it. */
  contains(node: FakeEl | null): boolean;
  querySelector(selector: string): FakeEl | null;
  querySelectorAll(selector: string): FakeEl[];
};

export type Heard = { name: string; handler: (event: unknown) => void; options: unknown };
/** An event as a handler sees it: the fields the test gives it, plus whether it was refused or stopped. */
export type FakeEvent = Record<string, unknown> & {
  type: string; defaultPrevented: boolean; stopped: boolean;
  preventDefault(): void; stopPropagation(): void; stopImmediatePropagation(): void;
};
export const fakeEvent = (type: string, fields: Record<string, unknown> = {}): FakeEvent => {
  const event: FakeEvent = {
    isTrusted: true, ...fields, type, defaultPrevented: false, stopped: false,
    preventDefault: () => { event.defaultPrevented = true; },
    stopPropagation: () => { event.stopped = true; },
    stopImmediatePropagation: () => { event.stopped = true; },
  };
  return event;
};
/**
 * Something that can be listened on (`document`, `window`, an element): it remembers its listeners
 * and `fire` runs them as the browser would. No bubbling and no capture order: one target, one list.
 */
export const listenerBag = () => {
  const heard: Heard[] = [];
  return {
    heard,
    addEventListener: (name: string, handler: (event: unknown) => void, options?: unknown) => { heard.push({ name, handler, options }); },
    removeEventListener: (name: string, handler: (event: unknown) => void) => {
      const at = heard.findIndex((h) => h.name === name && h.handler === handler);
      if (at >= 0) heard.splice(at, 1);
    },
    fire: (name: string, fields: Record<string, unknown> = {}): FakeEvent => {
      const event = fakeEvent(name, fields);
      for (const h of [...heard]) if (h.name === name) h.handler(event);
      return event;
    },
  };
};

const classes = (node: FakeEl): string[] => node.className.split(/\s+/).filter(Boolean);
const syncClass = (node: FakeEl, names: Set<string>) => { node.className = [...names].join(' '); };

/**
 * Supports `#id`, `.class`, `tag`, `[x]`, `[x="v"]` and compounds of them (`tag.class[x="v"][y]`),
 * `:not(<one of those>)` on a compound, and `a, b` lists. No combinators (see `:scope >` below).
 */
export const matches = (node: FakeEl, selector: string): boolean => {
  if (selector.includes(',')) return selector.split(',').some((one) => matches(node, one));
  let rest = selector.trim();
  if (!rest) return false;
  const tag = /^[a-z][\w-]*/i.exec(rest);
  if (tag) { if (node.tag !== tag[0].toLowerCase()) return false; rest = rest.slice(tag[0].length); }
  while (rest) {
    const part = /^#([\w-]+)/.exec(rest) ?? /^\.([\w-]+)/.exec(rest) ?? /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest) ?? /^:not\(([^()]+)\)/.exec(rest);
    if (!part) return false;
    const [whole, name, wanted] = part as unknown as [string, string, string | undefined];
    if (whole.startsWith('#')) { if (node.id !== name) return false; }
    else if (whole.startsWith('.')) { if (!classes(node).includes(name)) return false; }
    else if (whole.startsWith('[')) {
      const value = attrValue(node, name);
      if (wanted === undefined ? value === undefined : value !== wanted) return false;
    } else if (matches(node, name)) return false;
    rest = rest.slice(whole.length);
  }
  return true;
};

const attrValue = (node: FakeEl, name: string): string | undefined => {
  if (name.startsWith('data-')) return node.dataset[name.slice(5)];
  // `hidden` is a property the page sets; a browser shows it as the attribute too.
  if (name === 'hidden') return node.hidden ? '' : node.attrs[name];
  return node.attrs[name];
};

const descendants = (node: FakeEl): FakeEl[] => node.children.flatMap((child) => [child, ...descendants(child)]);

export const makeEl = (tag: string): FakeEl => {
  const el = {
    nodeType: 1,
    tag,
    id: '',
    className: '',
    textContent: '',
    hidden: false,
    dataset: {},
    style: {},
    attrs: {},
    children: [],
    parentElement: null,
  } as unknown as FakeEl;
  const attach = (node: FakeEl) => { node.parentElement = el; };
  el.append = (...nodes: FakeEl[]) => { nodes.forEach(attach); el.children.push(...nodes); };
  el.prepend = (...nodes: FakeEl[]) => { nodes.forEach(attach); el.children.unshift(...nodes); };
  el.replaceChildren = (...nodes: FakeEl[]) => {
    for (const child of el.children) child.parentElement = null;
    nodes.forEach(attach);
    el.children.splice(0, el.children.length, ...nodes);
  };
  el.appendChild = (node: FakeEl) => { attach(node); el.children.push(node); };
  el.insertBefore = (node: FakeEl, before: FakeEl | null) => {
    attach(node);
    const at = before ? el.children.indexOf(before) : -1;
    if (at < 0) el.children.push(node);
    else el.children.splice(at, 0, node);
  };
  el.setAttribute = (key: string, value: string) => {
    el.attrs[key] = value;
    if (key === 'id') el.id = value;
    if (key === 'class') el.className = value;
    if (key.startsWith('data-')) el.dataset[key.slice(5)] = value;
  };
  el.getAttribute = (key: string) => (key === 'id' ? el.id || null : attrValue(el, key) ?? null);
  el.removeAttribute = (key: string) => { delete el.attrs[key]; if (key.startsWith('data-')) delete el.dataset[key.slice(5)]; };
  const bag = listenerBag();
  el.heard = bag.heard;
  el.addEventListener = bag.addEventListener;
  el.removeEventListener = bag.removeEventListener;
  el.fire = (name, fields = {}) => bag.fire(name, { target: el, currentTarget: el, ...fields });
  el.classList = {
    toggle: (name, on) => {
      const names = new Set(classes(el));
      const want = on ?? !names.has(name);
      if (want) names.add(name); else names.delete(name);
      syncClass(el, names);
    },
    add: (name) => { const names = new Set(classes(el)); names.add(name); syncClass(el, names); },
    remove: (name) => { const names = new Set(classes(el)); names.delete(name); syncClass(el, names); },
    contains: (name) => classes(el).includes(name),
  };
  el.focus = () => undefined;
  el.closest = (selector) => {
    let node: FakeEl | null = el;
    while (node) { if (matches(node, selector)) return node; node = node.parentElement; }
    return null;
  };
  el.contains = (node) => !!node && (node === el || descendants(el).includes(node));
  el.remove = () => {
    const parent = el.parentElement;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(el), 1);
    el.parentElement = null;
  };
  // `:scope > x` looks at direct children only, as in a browser; anything else searches the subtree.
  const pool = (selector: string): [FakeEl[], string] => {
    const direct = /^\s*:scope\s*>\s*(.+)$/.exec(selector);
    return direct ? [el.children, direct[1]!] : [descendants(el), selector];
  };
  el.querySelector = (selector) => { const [nodes, rest] = pool(selector); return nodes.find((node) => matches(node, rest)) ?? null; };
  el.querySelectorAll = (selector) => { const [nodes, rest] = pool(selector); return nodes.filter((node) => matches(node, rest)); };
  return el;
};

export type FakeDocument = FakeEl & { head: FakeEl; body: FakeEl; createElement: (tag: string) => FakeEl; getElementById: (id: string) => FakeEl | null; addEventListener: () => void; removeEventListener: () => void };

/** Install `document`/`window` for one test file. Call it before importing the modules under test. */
export const installFakeDom = (): { document: FakeDocument; window: { addEventListener: () => void }; pane: () => FakeEl } => {
  const head = makeEl('head');
  const body = makeEl('body');
  const document = makeEl('document') as unknown as FakeDocument;
  (document as unknown as { head: FakeEl }).head = head;
  (document as unknown as { body: FakeEl }).body = body;
  (document as unknown as { createElement: (tag: string) => FakeEl }).createElement = makeEl;
  (document as unknown as { getElementById: (id: string) => FakeEl | null }).getElementById =
    (id) => [head, body].flatMap(descendants).find((node) => node.id === id) ?? null;
  (document as unknown as { addEventListener: () => void }).addEventListener = () => undefined;
  (document as unknown as { removeEventListener: () => void }).removeEventListener = () => undefined;
  const win = { addEventListener: () => undefined };
  (globalThis as { document?: unknown }).document = document;
  (globalThis as { window?: unknown }).window = win;
  return { document, window: win, pane: () => makeEl('div') };
};

export const descendantsOf = descendants;
