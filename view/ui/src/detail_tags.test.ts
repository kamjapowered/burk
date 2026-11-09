// the asset page's tags against the fake document: the asset's own tag has
// a button that removes it through PUT /api/tags; a tag of a pack around it
// has none, its title naming the pack.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { renderTags } from "./detail";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

const door: Asset = {
  id: "a1b2c3d4e5", kind: "image", pack: "assets/kenney.zip", path: "Sprites/door_open.png", size: 120,
  tags: ["medieval", "ui"], pack_tags: [{ tag: "medieval", pack: "assets/kenney.zip" }],
};

let sent: unknown[] = [];

beforeEach(() => {
  sent = [];
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "fetch", async (_: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    const after: Asset = { ...door, tags: ["medieval"] };
    return new Response(JSON.stringify(after), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(globalThis, "fetch");
});

function chip(root: FakeElement, word: string): FakeElement {
  const found = elements(root).filter((e) => classes(e).includes("tag") && e.getAttribute("data-tag") === word);
  expect(found).toHaveLength(1);
  return found[0];
}

function buttons(el: FakeElement): FakeElement[] {
  return elements(el).filter((e) => e.tagName.toLowerCase() === "button");
}

describe("the asset page's tags", () => {
  test("a tag of the pack is shown without a remove button, its title naming the pack", () => {
    const root = fake(renderTags(door, document.createElement("p")));
    const medieval = chip(root, "medieval");
    expect(buttons(medieval)).toEqual([]);
    expect((medieval.getAttribute("title") ?? "").includes("assets/kenney.zip")).toBe(true);
  });

  test("the asset's own tag still removes, with remove: true, and the answer redraws", async () => {
    const root = fake(renderTags(door, document.createElement("p")));
    const [remove] = buttons(chip(root, "ui"));
    fire(remove, "click");
    await new Promise((ok) => setTimeout(ok, 0));
    expect(sent).toEqual([{ id: door.id, words: ["ui"], remove: true }]);
    expect(elements(root).filter((e) => e.getAttribute("data-tag") === "ui")).toEqual([]);
    expect(buttons(chip(root, "medieval"))).toEqual([]);
  });
});
