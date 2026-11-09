// bun has no dom, and burk takes no packages: h() is tested against a small
// fake document installed as the global `document`. the fake has only what
// h() may use: createElement, createTextNode, setAttribute, addEventListener,
// appendChild, append and textContent. any html string sink throws, so a
// string child can only ever become text.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { h } from "./dom";

type Listener = (e: { type: string }) => void;

class FakeNode {
  parentNode: FakeElement | null = null;
}

class FakeText extends FakeNode {
  readonly nodeType = 3;
  constructor(readonly data: string) {
    super();
  }
}

class FakeElement extends FakeNode {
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
  dispatch(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ type });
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
  set textContent(s: string) {
    this.childNodes.length = 0;
    this.appendChild(new FakeText(s));
  }
  get textContent(): string {
    return this.childNodes
      .map((n) => (n instanceof FakeText ? n.data : n instanceof FakeElement ? n.textContent : ""))
      .join("");
  }
  set innerHTML(_: string) {
    throw new Error("innerHTML set: a string child must be text, never html");
  }
  set outerHTML(_: string) {
    throw new Error("outerHTML set: a string child must be text, never html");
  }
  insertAdjacentHTML(): void {
    throw new Error("insertAdjacentHTML: a string child must be text, never html");
  }
}

const fakeDocument = {
  createElement: (tag: string) => new FakeElement(tag),
  createTextNode: (data: string) => new FakeText(data),
};

// h() is typed against the real dom; the fake stands behind it at run time.
function fake(node: unknown): FakeElement {
  if (!(node instanceof FakeElement)) throw new Error(`h() returned ${String(node)}, not an element from document.createElement`);
  return node;
}

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("h", () => {
  test("makes the element its tag names, through document.createElement", () => {
    const el = fake(h("div", {}));
    expect(el.tagName).toBe("div");
    expect(el.childNodes).toHaveLength(0);
    expect(el.attributes.size).toBe(0);
  });

  test("sets each attr as an attribute", () => {
    const el = fake(h("a", { href: "/a/abc123", class: "tile", "data-id": "abc123" }));
    expect(el.getAttribute("href")).toBe("/a/abc123");
    expect(el.getAttribute("class")).toBe("tile");
    expect(el.getAttribute("data-id")).toBe("abc123");
    expect(el.attributes.size).toBe(3);
  });

  test("an attr value is set verbatim, never parsed", () => {
    const el = fake(h("div", { title: `"><script>alert(1)</script>` }));
    expect(el.getAttribute("title")).toBe(`"><script>alert(1)</script>`);
  });

  test("appends children in order: strings as text, nodes as they are", () => {
    const b = h("b", {}, "bold");
    const el = fake(h("p", {}, "before ", b, " after"));
    expect(el.childNodes).toHaveLength(3);
    const [first, second, third] = el.childNodes;
    expect(first).toBeInstanceOf(FakeText);
    expect((first as FakeText).data).toBe("before ");
    expect(second).toBe(fake(b));
    expect(third).toBeInstanceOf(FakeText);
    expect((third as FakeText).data).toBe(" after");
    expect(el.textContent).toBe("before bold after");
  });

  test("nests: a child built by h is a child of its parent", () => {
    const el = fake(h("ul", {}, h("li", {}, "one"), h("li", {}, "two")));
    expect(el.childNodes.map((n) => (n as FakeElement).tagName)).toEqual(["li", "li"]);
    expect(el.childNodes.every((n) => n.parentNode === el)).toBe(true);
    expect(el.textContent).toBe("onetwo");
  });

  test("a string child is text, never html", () => {
    const html = `<img src=x onerror="alert(1)"><b>bold</b> &amp;`;
    const el = fake(h("p", {}, html));
    expect(el.childNodes).toHaveLength(1);
    const [only] = el.childNodes;
    expect(only).toBeInstanceOf(FakeText);
    expect((only as FakeText).data).toBe(html);
    expect(el.textContent).toBe(html);
  });

  test("an on- attr is an event listener, never an attribute", () => {
    let clicks = 0;
    const el = fake(h("button", { class: "add", onclick: () => clicks++ }, "add to export"));
    expect(el.getAttribute("onclick")).toBeNull();
    expect(el.getAttribute("class")).toBe("add");
    expect(el.listeners.get("click")).toHaveLength(1);
    el.dispatch("click");
    el.dispatch("click");
    expect(clicks).toBe(2);
  });
});
