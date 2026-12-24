// an unreadable pack (decisions/0029) in the pack select.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { renderPackFilter } from "./bar";
import { elements, fake, fakeDocument } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

test("the pack select marks only the unreadable pack", () => {
  const packs = [
    { key: "assets/bad.zip", name: "bad", assets: 0, error: "zip: not a valid zip file" },
    { key: "assets/good.zip", name: "good", assets: 1 },
  ];
  const texts = elements(fake(renderPackFilter(packs, undefined, () => {})))
    .filter((e) => e.tagName.toLowerCase() === "option")
    .map((e) => e.textContent);
  expect(texts).toEqual(["all packs", "bad (unreadable)", "good"]);
});
