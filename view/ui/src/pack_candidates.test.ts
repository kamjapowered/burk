// the pack page with many licence candidates, against the fake document
// (testdata/fake_document.ts): one form, a radio per candidate, only the
// first three drawn until "show all", "no licence file" the last choice,
// then the label and one confirm.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { PackInfo } from "./api";
import { CANDIDATES_SHOWN, renderPackPage } from "./pack";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const files = Array.from({ length: 257 }, (_, i) => `Pack ${String(i).padStart(3, "0")}/License.txt`);

const kenney: PackInfo = {
  key: "assets/kenney.zip", name: "kenney", kind: "zip", size: 1, assets: 257, kinds: { other: 257 },
  tags: [], licence: null, candidates: files, ids: Object.fromEntries(files.map((f, i) => [f, `id${i}`])),
};

function page(): FakeElement {
  return fake(renderPackPage(kenney, [], { grid: document.createElement("div"), follow: () => {} }));
}

// choices are the form's .choice data-files in order, "none" for no
// licence file.
function choices(root: FakeElement): string[] {
  return elements(root)
    .filter((e) => classes(e).includes("choice"))
    .map((e) => (classes(e).includes("no-licence") ? "none" : (e.getAttribute("data-file") ?? "")));
}

function radios(root: FakeElement): FakeElement[] {
  return elements(root).filter((e) => e.tagName === "input" && e.getAttribute("type") === "radio");
}

function first(root: FakeElement, cls: string): FakeElement {
  const el = elements(root).find((e) => classes(e).includes(cls));
  if (el === undefined) throw new Error(`no .${cls}`);
  return el;
}

test("with 257 candidates only the first 3 are drawn, best first, then no licence file, until show all", () => {
  const root = page();
  expect(CANDIDATES_SHOWN).toBe(3);
  expect(choices(root)).toEqual([...files.slice(0, 3), "none"]);
  expect(radios(root)).toHaveLength(4);
  expect(radios(root).every((r) => r.getAttribute("name") === "licence")).toBe(true);
  const more = first(root, "show-all");
  expect((more.textContent ?? "").trim()).toBe("show all 257");
  fire(more, "click");
  expect(choices(root)).toEqual([...files, "none"]);
  expect(radios(root)).toHaveLength(258);
  expect(elements(root).some((e) => classes(e).includes("show-all"))).toBe(false);
});

test("the tag field comes before the licence; the choices, show all, the label, then one confirm", () => {
  const all = elements(page());
  const at = (cls: string) => all.findIndex((e) => classes(e).includes(cls));
  const order = ["tag-input", "candidate", "no-licence", "show-all", "licence-label-input", "confirm-licence"].map(at);
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  expect(all.filter((e) => classes(e).includes("confirm-licence"))).toHaveLength(1);
});

test("3 candidates or fewer have no show all", () => {
  const root = fake(renderPackPage({ ...kenney, candidates: files.slice(0, 3) }, [], { grid: document.createElement("div"), follow: () => {} }));
  expect(choices(root)).toEqual([...files.slice(0, 3), "none"]);
  expect(elements(root).some((e) => classes(e).includes("show-all"))).toBe(false);
});

test("no candidate leaves no licence file the only choice", () => {
  const root = fake(renderPackPage({ ...kenney, candidates: [] }, [], { grid: document.createElement("div"), follow: () => {} }));
  expect(choices(root)).toEqual(["none"]);
  expect(radios(root)).toHaveLength(1);
});
