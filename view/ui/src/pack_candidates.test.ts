// the pack page with many licence candidates, against the fake document
// (testdata/fake_document.ts): only the first few are drawn until "show
// all", and what the owner types comes before them.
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

function candidates(root: FakeElement): string[] {
  return elements(root)
    .filter((e) => classes(e).includes("candidate"))
    .map((e) => e.getAttribute("data-file") ?? "");
}

function first(root: FakeElement, cls: string): FakeElement {
  const el = elements(root).find((e) => classes(e).includes(cls));
  if (el === undefined) throw new Error(`no .${cls}`);
  return el;
}

test("with 257 candidates only the first 10 are drawn, best first, until show all", () => {
  const root = page();
  expect(CANDIDATES_SHOWN).toBe(10);
  expect(candidates(root)).toEqual(files.slice(0, 10));
  const more = first(root, "show-all");
  expect((more.textContent ?? "").includes("257")).toBe(true);
  fire(more, "click");
  expect(candidates(root)).toEqual(files);
  expect(elements(root).some((e) => classes(e).includes("show-all"))).toBe(false);
});

test("the label field, no licence file and the tag field come before the candidates", () => {
  const all = elements(page());
  const at = (cls: string) => all.findIndex((e) => classes(e).includes(cls));
  const firstCandidate = at("candidate");
  for (const cls of ["licence-label-input", "no-licence", "tag-input"]) {
    expect(at(cls) >= 0 && at(cls) < firstCandidate).toBe(true);
  }
});

test("10 candidates or fewer have no show all", () => {
  const root = fake(renderPackPage({ ...kenney, candidates: files.slice(0, 10) }, [], { grid: document.createElement("div"), follow: () => {} }));
  expect(candidates(root)).toHaveLength(10);
  expect(elements(root).some((e) => classes(e).includes("show-all"))).toBe(false);
});
