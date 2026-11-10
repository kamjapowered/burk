// fake_document.ts: bun has no dom, and burk takes no packages. tests stand
// this small fake behind the global `document`: it has only what h() uses
// (createElement, createTextNode, setAttribute, addEventListener,
// appendChild, append, textContent), replaceChildren, and what the grid
// may use: removeAttribute, remove, removeChild, a plain `style` object, a
// `scrollTop` and a `value`. every html string sink throws, so a string can
// only ever become text. fire() dispatches an event the way a browser
// bubbles it.
// FakeEvent is what a listener gets: the event's type, the element it
// happened on, the element whose listener runs, and the two calls a
// handler may make.
export interface FakeEvent {
  type: string;
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  button?: number;
  target: FakeElement;
  currentTarget: FakeElement;
  defaultPrevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

type Listener = (e: FakeEvent) => void;

export class FakeNode {
  parentNode: FakeElement | null = null;
  remove(): void {
    this.parentNode?.removeChild(this);
  }
}

export class FakeText extends FakeNode {
  readonly nodeType = 3;
  constructor(readonly data: string) {
    super();
  }
}

export class FakeElement extends FakeNode {
  readonly nodeType = 1;
  readonly attributes = new Map<string, string>();
  readonly childNodes: FakeNode[] = [];
  readonly listeners = new Map<string, Listener[]>();
  readonly style: Record<string, string> = {};
  scrollTop = 0;
  value = "";
  constructor(readonly tagName: string) {
    super();
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  removeChild(node: FakeNode): FakeNode {
    const i = this.childNodes.indexOf(node);
    if (i < 0) throw new Error("removeChild of a node that is not a child");
    this.childNodes.splice(i, 1);
    node.parentNode = null;
    return node;
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  addEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  appendChild(node: FakeNode): FakeNode {
    if (!(node instanceof FakeNode)) throw new Error(`appendChild of a non-node: ${String(node)}`);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  append(...nodes: (FakeNode | string)[]): void {
    for (const n of nodes) this.appendChild(typeof n === "string" ? new FakeText(n) : n);
  }
  replaceChildren(...nodes: (FakeNode | string)[]): void {
    for (const n of this.childNodes) n.parentNode = null;
    this.childNodes.length = 0;
    this.append(...nodes);
  }
  set textContent(s: string) {
    this.replaceChildren(s);
  }
  get textContent(): string {
    return this.childNodes
      .map((n) => (n instanceof FakeText ? n.data : n instanceof FakeElement ? n.textContent : ""))
      .join("");
  }
  set innerHTML(_: string) {
    throw new Error("innerHTML set: a string must be text, never html");
  }
  set outerHTML(_: string) {
    throw new Error("outerHTML set: a string must be text, never html");
  }
  insertAdjacentHTML(): void {
    throw new Error("insertAdjacentHTML: a string must be text, never html");
  }
}

export const fakeDocument = {
  createElement: (tag: string) => new FakeElement(tag),
  createTextNode: (data: string) => new FakeText(data),
};

// fake returns node as the fake element it is at run time: the code under
// test is typed against the real dom.
export function fake(node: unknown): FakeElement {
  if (!(node instanceof FakeElement)) throw new Error(`${String(node)} is not an element from document.createElement`);
  return node;
}

// elements returns every element under el, el first, in document order.
export function elements(el: FakeElement): FakeElement[] {
  const out = [el];
  for (const n of el.childNodes) if (n instanceof FakeElement) out.push(...elements(n));
  return out;
}

// classes returns el's class attribute split into words.
export function classes(el: FakeElement): string[] {
  return (el.getAttribute("class") ?? "").split(/\s+/).filter((c) => c !== "");
}

// fire dispatches an event of type on el, then on each element above it, as
// a browser bubbles it, until a listener stops it. extra carries the key,
// the modifiers and the mouse button. it returns the event.
export function fire(el: FakeElement, type: string, extra: { key?: string; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number } = {}): FakeEvent {
  let stopped = false;
  const e: FakeEvent = {
    type,
    ...extra,
    target: el,
    currentTarget: el,
    defaultPrevented: false,
    preventDefault() {
      e.defaultPrevented = true;
    },
    stopPropagation() {
      stopped = true;
    },
  };
  for (let at: FakeElement | null = el; at !== null && !stopped; at = at.parentNode) {
    e.currentTarget = at;
    for (const fn of at.listeners.get(type) ?? []) fn(e);
  }
  return e;
}
