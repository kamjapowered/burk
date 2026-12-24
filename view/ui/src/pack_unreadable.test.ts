// an unreadable pack (decisions/0029) on the pack page and among the nested
// packs, against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Pack, PackInfo } from "./api";
import { renderNested, renderPackPage } from "./pack";
import { classes, elements, fake, fakeDocument } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const why = "zip: not a valid zip file";

const good: PackInfo = {
  key: "assets/good.zip", name: "good", kind: "zip", size: 1, assets: 1, kinds: { image: 1 },
  tags: [], licence: null, candidates: [], ids: {},
};
const bad: PackInfo = { ...good, key: "assets/bad.zip", name: "bad", assets: 0, kinds: {}, error: why };

function pageText(p: PackInfo): string {
  return fake(renderPackPage(p, [], { grid: document.createElement("div"), follow: () => {} })).textContent ?? "";
}

test("the page of an unreadable pack says it is unreadable, and why", () => {
  const text = pageText(bad);
  expect([text.includes("unreadable"), text.includes(why)]).toEqual([true, true]);
});

test("the page of a healthy pack says nothing of it", () => {
  expect(pageText(good).includes("unreadable")).toBe(false);
});

test("among nested packs only the unreadable one is marked", () => {
  const packs: Pack[] = [
    { key: "assets/a.zip!/bad.zip", name: "bad", assets: 0, error: why },
    { key: "assets/a.zip!/good.zip", name: "good", assets: 1 },
  ];
  const links = elements(fake(renderNested(packs, () => {}))).filter((e) => classes(e).includes("nested-pack"));
  const marked = links.map((e) => classes(e).includes("unreadable") || (e.textContent ?? "").includes("unreadable"));
  expect(marked).toEqual([true, false]);
});
