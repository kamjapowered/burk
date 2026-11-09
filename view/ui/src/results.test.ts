// the results list, built with h() against the fake document
// (testdata/fake_document.ts). renderResults(page) returns one element
// holding an element whose class is "count", saying how many matched in all,
// and a <ul> with one <li data-id="<id>"> per hit, in the page's order.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset, SearchResult } from "./api";
import { renderResults } from "./results";
import { classes, elements, fake, fakeDocument, type FakeElement } from "../testdata/fake_document";

const door: Asset = { id: "a1b2c3d4e5", kind: "image", pack: "assets/kenney.zip", pack_name: "kenney", path: "Sprites/door_open.png", size: 120, width: 8, height: 8 };
const step: Asset = { id: "f6g7h8j9k0", kind: "audio", pack: "assets/kenney.zip!/Nested/extra.zip", pack_name: "extra", path: "Audio/footstep.ogg", size: 900, duration_ms: 500 };

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function items(root: FakeElement): FakeElement[] {
  return elements(root).filter((e) => e.tagName === "li");
}

function count(root: FakeElement): FakeElement {
  const found = elements(root).filter((e) => classes(e).includes("count"));
  expect(found).toHaveLength(1);
  return found[0];
}

describe("renderResults", () => {
  test("a list with one item per hit, in order, each carrying its id", () => {
    const root = fake(renderResults({ total: 2, hits: [door, step] }));
    const lists = elements(root).filter((e) => e.tagName === "ul");
    expect(lists).toHaveLength(1);
    expect(items(root).map((li) => li.getAttribute("data-id"))).toEqual([door.id, step.id]);
    expect(items(root).every((li) => li.parentNode === lists[0])).toBe(true);
  });

  test("an item shows the asset's path, kind and pack name", () => {
    const [first, second] = items(fake(renderResults({ total: 2, hits: [door, step] })));
    for (const want of [door.path, door.kind, "kenney"]) expect(first.textContent.includes(want)).toBe(true);
    for (const want of [step.path, step.kind, "extra"]) expect(second.textContent.includes(want)).toBe(true);
  });

  test("the count says how many matched in all, not how many are listed", () => {
    const root = fake(renderResults({ total: 357, hits: [door] }));
    expect(count(root).textContent.includes("357")).toBe(true);
    expect(items(root)).toHaveLength(1);
  });

  test("no hits: the count says 0 and the list is empty", () => {
    const root = fake(renderResults({ total: 0, hits: [] }));
    expect(count(root).textContent.includes("0")).toBe(true);
    expect(items(root)).toHaveLength(0);
  });

  test("a path is text, never html", () => {
    const evil: Asset = { ...door, path: `<img src=x onerror="alert(1)">.png` };
    const [li] = items(fake(renderResults({ total: 1, hits: [evil] })));
    expect(li.textContent.includes(evil.path)).toBe(true);
    expect(elements(li).some((e) => e.tagName === "img")).toBe(false);
  });
});
