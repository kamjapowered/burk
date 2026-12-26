// A small document for testing screens that open the shared dropdown.
import { FakeElement, FakeText, elements, fire } from "./fake_document";

class Element extends FakeElement {
  disabled = false;
  dataset: Record<string, string> = {};
  scrollHeight = 120;
  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n instanceof FakeElement);
  }
  get isConnected(): boolean {
    return this.parentNode !== null;
  }
  focus(): void { fire(this, "focus"); }
  getBoundingClientRect(): DOMRect {
    return { left: 20, right: 140, top: 20, bottom: 40, width: 120, height: 20, x: 20, y: 20, toJSON() {} };
  }
}

export function dropdownDocument() {
  const body = new Element("body");
  const events = { addEventListener() {}, removeEventListener() {} };
  const globals = {
    document: { ...events, body, documentElement: new Element("html"), createElement: (tag: string) => new Element(tag), createTextNode: (text: string) => new FakeText(text) },
    window: { ...events, innerWidth: 1440, innerHeight: 900 },
    MutationObserver: class { observe(): void {} disconnect(): void {} },
  };
  const saved = Object.keys(globals).map((name) => [name, Reflect.get(globalThis, name)] as const);
  for (const [name, value] of Object.entries(globals)) Reflect.set(globalThis, name, value);
  return {
    body,
    restore(): void {
      for (const [name, value] of saved) {
        if (value === undefined) Reflect.deleteProperty(globalThis, name);
        else Reflect.set(globalThis, name, value);
      }
    },
  };
}

export function thresholdTrigger(root: FakeElement): FakeElement {
  const found = elements(root).find((e) => e.getAttribute("aria-haspopup") === "listbox");
  if (!found) throw new Error("no custom threshold dropdown");
  return found;
}

export function thresholdOptions(body: FakeElement): FakeElement[] {
  const menu = elements(body).find((e) => e.getAttribute("role") === "listbox");
  if (!menu) throw new Error("no threshold listbox");
  return elements(menu).filter((e) => e.getAttribute("role") === "option");
}
