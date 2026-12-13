// The few DOM parts a fader touches, for the tests that mount one in node (no jsdom here): elements
// that remember their children, attributes, classes, custom properties and listeners. Nothing here
// lays out or draws.
export class El {
  children: El[] = [];
  parentElement: El | null = null;
  tag: string;
  className = '';
  id = '';
  type = '';
  textContent = '';
  value = '';
  min = '';
  max = '';
  step = '';
  checked = false;
  attrs: Record<string, string> = {};
  vars: Record<string, string> = {};
  listeners: Record<string, (() => void)[]> = {};
  style = { setProperty: (name: string, value: string) => { this.vars[name] = value; } };
  classList = {
    toggle: (name: string, on: boolean) => {
      const names = new Set(this.className.split(/\s+/).filter(Boolean));
      if (on) names.add(name); else names.delete(name);
      this.className = [...names].join(' ');
    },
    contains: (name: string) => this.className.split(/\s+/).includes(name),
  };
  ownerDocument: Doc;
  constructor(tag = 'div', doc?: Doc) {
    this.tag = tag;
    this.ownerDocument = doc ?? new Doc();
  }
  append(...kids: El[]) { for (const kid of kids) { kid.parentElement = this; this.children.push(kid); } }
  setAttribute(name: string, value: string) { this.attrs[name] = value; }
  addEventListener(name: string, fn: () => void) { (this.listeners[name] ??= []).push(fn); }
  /** What the browser does when the player moves the control. */
  fire(name: string) { for (const fn of this.listeners[name] ?? []) fn(); }
  all(): El[] { return this.children.flatMap((kid) => [kid, ...kid.all()]); }
}

export class Doc {
  head: El;
  constructor() { this.head = new El('head', this); }
  createElement(tag: string): El { return new El(tag, this); }
  getElementById(id: string): El | null { return this.head.all().find((el) => el.id === id) ?? null; }
}

/** A Settings row with its name already in it, as index.html and music/mount.ts make one. */
export const rowWith = (name: string): El => {
  const doc = new Doc();
  const row = doc.createElement('label');
  row.className = 'row fader-row';
  const words = doc.createElement('span');
  words.textContent = name;
  row.append(words);
  return row;
};
