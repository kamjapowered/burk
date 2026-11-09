// fake_document.ts: bun has no dom, and burk takes no packages. tests stand
// this small fake behind the global `document`: it has only what h() uses
// (createElement, createTextNode, setAttribute, addEventListener,
// appendChild, append, textContent) and replaceChildren. every html string
// sink throws, so a string can only ever become text.
type Listener = (e: { type: string }) => void;

export class FakeNode {
  parentNode: FakeElement | null = null;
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
  constructor(readonly tagName: string) {
    super();
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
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
