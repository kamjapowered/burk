import { afterEach, beforeEach, expect, test } from "bun:test";
import { dropdown } from "./dropdown";
import { FakeElement, FakeText, classes, elements, fake, fire } from "../testdata/fake_document";

// Stand a small DOM behind the component; listeners on the document and
// window are tracked so closing a menu also tests their removal.
type Handler = (event: Event) => void;
class Target {
  listeners = new Map<string, Set<Handler>>();
  addEventListener(type: string, fn: Handler): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: Handler): void { this.listeners.get(type)?.delete(fn); }
  dispatch(type: string, target: FakeElement, key = "", relatedTarget: FakeElement | null = null): void {
    for (const fn of this.listeners.get(type) ?? []) fn({ type, target, key, relatedTarget, preventDefault() {}, stopPropagation() {} } as unknown as Event);
  }
}

class Element extends FakeElement {
  disabled = false;
  tabIndex = 0;
  get isConnected(): boolean {
    for (let at: FakeElement | null = this; at; at = at.parentNode) if (at === body) return true;
    return false;
  }
  contains(node: FakeElement): boolean { return elements(this).includes(node); }
  get children(): FakeElement[] { return this.childNodes.filter((node): node is FakeElement => node instanceof FakeElement); }
  focus(): void { active = this; fire(this, "focus"); }
  scrollIntoView(): void {}
  getBoundingClientRect(): DOMRect { return { left: 20, right: 220, top: 20, bottom: 52, width: 200, height: 32, x: 20, y: 20, toJSON() {} }; }
}

let body: Element;
let active: Element | null;
let doc: Target & { body: Element; documentElement: Element; createElement(tag: string): Element; createTextNode(s: string): FakeText };
let win: Target & { innerWidth: number; innerHeight: number };
const globals = ["document", "window", "MutationObserver", "Element", "HTMLElement"] as const;
const saved = new Map(globals.map((name) => [name, Reflect.get(globalThis, name)]));
let observers: Observer[];
class Observer {
  constructor(readonly callback: () => void) { observers.push(this); }
  observe(): void {}
  disconnect(): void { observers = observers.filter((o) => o !== this); }
}

beforeEach(() => {
  body = new Element("body");
  active = null;
  observers = [];
  doc = Object.assign(new Target(), { body, documentElement: body, createElement: (tag: string) => new Element(tag), createTextNode: (s: string) => new FakeText(s) });
  win = Object.assign(new Target(), { innerWidth: 1440, innerHeight: 900 });
  Reflect.set(globalThis, "document", doc);
  Reflect.set(globalThis, "window", win);
  Reflect.set(globalThis, "MutationObserver", Observer);
  Reflect.set(globalThis, "Element", Element);
  Reflect.set(globalThis, "HTMLElement", Element);
});
afterEach(() => {
  for (const [name, value] of saved) {
    if (value === undefined) Reflect.deleteProperty(globalThis, name);
    else Reflect.set(globalThis, name, value);
  }
});

const options = [{ value: "idle", label: "Idle" }, { value: "walk", label: "Walk" }, { value: "run", label: "Run" }];
function setup(onChange?: (value: string) => void, value = "idle") {
  const control = dropdown({ label: "clip", options, value, onChange });
  body.appendChild(fake(control.element));
  return control;
}
const menu = () => elements(body).find((node) => node.getAttribute("role") === "listbox");
const option = (value: string) => elements(menu()!).find((node) => node.getAttribute("data-value") === value)!;
const click = (node: FakeElement) => fire(node, "click");
const key = (node: FakeElement, value: string) => fire(node, "keydown", { key: value });

test("trigger and triangle both toggle the menu", () => {
  const control = setup();
  const trigger = fake(control.element);
  click(trigger);
  expect(menu() !== undefined).toBe(true);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  click(trigger);
  expect(menu()).toBe(undefined);
  click(elements(trigger).find((node) => classes(node).includes("field-arrow"))!);
  expect(menu() !== undefined).toBe(true);
});

test("selection updates the value and calls onChange only for a change", () => {
  const changed: string[] = [];
  const control = setup((value) => changed.push(value));
  click(fake(control.element));
  click(option("walk"));
  expect(control.value).toBe("walk");
  expect(fake(control.element).textContent.includes("Walk")).toBe(true);
  expect(changed).toEqual(["walk"]);
  expect(menu()).toBe(undefined);
  expect(active).toBe(fake(control.element));
  click(fake(control.element));
  click(option("walk"));
  expect(changed).toEqual(["walk"]);
});

test("outside pointerdown and escape dismiss the menu", () => {
  const control = setup();
  const trigger = fake(control.element);
  click(trigger);
  doc.dispatch("pointerdown", body);
  expect(menu()).toBe(undefined);
  click(trigger);
  key(trigger, "Escape");
  expect(menu()).toBe(undefined);
  expect(active).toBe(trigger);
});

test("only one menu is open", () => {
  const first = setup();
  const second = setup();
  click(fake(first.element));
  click(fake(second.element));
  expect(fake(first.element).getAttribute("aria-expanded")).toBe("false");
  expect(fake(second.element).getAttribute("aria-expanded")).toBe("true");
  expect(elements(body).filter((node) => node.getAttribute("role") === "listbox")).toHaveLength(1);
});

test("keyboard navigates, selects, and escapes", () => {
  const control = setup();
  const trigger = fake(control.element);
  key(trigger, "ArrowDown");
  expect(menu() !== undefined).toBe(true);
  expect(active).toBe(option("idle"));
  key(active ?? trigger, "ArrowDown");
  expect(active).toBe(option("walk"));
  key(active ?? trigger, "ArrowUp");
  expect(active).toBe(option("idle"));
  key(active ?? trigger, "ArrowDown");
  key(active ?? trigger, "Enter");
  expect(control.value).toBe("walk");
  expect(menu()).toBe(undefined);
  click(trigger);
  key(active ?? trigger, "Escape");
  expect(menu()).toBe(undefined);
  expect(active).toBe(trigger);
});

test("opening focuses the selected option and arrows move from it", () => {
  const control = setup(undefined, "walk");
  const trigger = fake(control.element);
  click(trigger);
  expect(active).toBe(option("walk"));
  key(active!, "ArrowDown");
  expect(active).toBe(option("run"));
  key(active!, "ArrowUp");
  expect(active).toBe(option("walk"));
  key(active!, "ArrowUp");
  expect(active).toBe(option("idle"));
});

test("home, end and space navigate and select", () => {
  const control = setup();
  click(fake(control.element));
  key(active!, "End");
  expect(active).toBe(option("run"));
  key(active!, "Home");
  expect(active).toBe(option("idle"));
  key(active!, "End");
  key(active!, " ");
  expect(control.value).toBe("run");
  expect(menu()).toBe(undefined);
});

test("tab from a non-last option closes and restores trigger focus without preventing default", () => {
  const trigger = fake(setup().element);
  click(trigger);
  doc.dispatch("focusout", option("idle"), "", option("walk"));
  expect(menu() !== undefined).toBe(true);
  (option("walk") as Element).focus();
  const event = Object.assign(new Event("keydown", { bubbles: true, cancelable: true }), { key: "Tab" });
  for (let at: FakeElement | null = option("walk"); at; at = at.parentNode) {
    for (const listener of at.listeners.get("keydown") ?? []) listener(event as unknown as Parameters<typeof listener>[0]);
  }
  expect(menu()).toBe(undefined);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(active).toBe(trigger);
  expect(event.defaultPrevented).toBe(false);
});

test("mousedown prevents WebKit blur racing option selection and trigger closing", () => {
  const changed: string[] = [];
  const control = setup((value) => changed.push(value));
  const trigger = fake(control.element);
  expect(fire(trigger, "mousedown").defaultPrevented).toBe(false);
  click(trigger);
  const walk = option("walk");
  doc.dispatch("pointerdown", walk);
  expect(fire(walk, "mousedown").defaultPrevented).toBe(true);
  doc.dispatch("focusout", active!, "", null);
  expect(menu() !== undefined).toBe(true);
  doc.dispatch("pointerup", walk);
  click(walk);
  expect(control.value).toBe("walk");
  expect(changed).toEqual(["walk"]);
  expect(menu()).toBe(undefined);

  click(trigger);
  doc.dispatch("pointerdown", trigger);
  expect(fire(trigger, "mousedown").defaultPrevented).toBe(true);
  doc.dispatch("focusout", active!, "", null);
  expect(menu() !== undefined).toBe(true);
  doc.dispatch("pointerup", trigger);
  click(trigger);
  expect(menu()).toBe(undefined);
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

test("null focusout outside a pointer interaction still closes", () => {
  const trigger = fake(setup().element);
  click(trigger);
  doc.dispatch("pointerdown", option("idle"));
  doc.dispatch("pointercancel", option("idle"));
  doc.dispatch("focusout", active!, "", null);
  expect(menu()).toBe(undefined);
});

test("resize and external scroll close the menu", () => {
  const trigger = fake(setup().element);
  click(trigger);
  doc.dispatch("scroll", menu()!);
  expect(menu() !== undefined).toBe(true);
  doc.dispatch("scroll", body);
  expect(menu()).toBe(undefined);
  click(trigger);
  win.dispatch("resize", body);
  expect(menu()).toBe(undefined);
});

test("setOptions replaces options and the selected value", () => {
  const control = setup();
  control.setOptions([{ value: "other", label: "Other" }], "other");
  expect(control.value).toBe("other");
  expect(fake(control.element).textContent.includes("Other")).toBe(true);
  click(fake(control.element));
  expect(option("other") !== undefined).toBe(true);
  expect(elements(menu()!).filter((node) => node.getAttribute("role") === "option")).toHaveLength(1);
});

test("disconnect removes the portal and its listeners", () => {
  const control = setup();
  const trigger = fake(control.element);
  click(trigger);
  trigger.remove();
  for (const observer of [...observers]) observer.callback();
  expect(menu()).toBe(undefined);
  expect([...doc.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
  expect([...win.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
});
