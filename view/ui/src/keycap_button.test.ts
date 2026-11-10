// a legend's keycap is a button that never takes the focus
// (decisions/0020): out of the tab order, its mousedown's default
// prevented, so a later enter or space is the page's, not the button's.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { keyRow } from "./components";
import { elements, fake, fakeDocument, fire } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

test("the keycap is a button out of the tab order whose mousedown takes no focus", () => {
  const cap = elements(fake(keyRow("arrows", "move"))).find((e) => e.tagName === "button");
  if (cap === undefined) throw new Error("no button in the key row");
  expect(cap.getAttribute("type")).toBe("button");
  expect(cap.getAttribute("tabindex")).toBe("-1");
  expect(fire(cap, "mousedown").defaultPrevented).toBe(true);
});
