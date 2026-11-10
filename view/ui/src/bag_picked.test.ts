// the bag on the pack page with many picked (bag.ts): the page shows the
// picked panel and its x row says what x does to them all; one picked
// takes the panel away. against the fake document.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { createBag } from "./bag";
import { SELECTION_KEY } from "./tray";
import { classes, elements, fake, fakeDocument, fire } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const asset = (id: string): Asset => ({ id, kind: "image", pack: "assets/town.zip", path: `${id}.png`, size: 1 });

test("the pack page shows the picked panel while two or more are picked, and its button puts them all in", () => {
  const items: Record<string, string> = {};
  const store = { getItem: (k: string) => items[k] ?? null, setItem: (k: string, v: string) => void (items[k] = v) };
  const grid = { markBag: () => {}, selectedAsset: asset("b") as Asset | null, picked: [asset("a"), asset("b")] };
  let panel: HTMLElement | null = null;
  const verbs: string[] = [];
  const page = { showVerb: (v: string) => verbs.push(v), showPicked: (p: HTMLElement | null) => void (panel = p) };
  const bag = createBag({ counted: () => {}, side: { showBag: () => {} }, grid, packPage: () => page, assetPage: () => null }, store);
  bag.showVerb();
  expect(panel).not.toBeNull();
  expect(verbs.at(-1)).toBe("put in bag");
  const button = elements(fake(panel as unknown as HTMLElement)).find((e) => e.tagName === "button");
  if (button === undefined) throw new Error("no button");
  fire(button, "click");
  expect(JSON.parse(items[SELECTION_KEY])).toEqual(["a", "b"]);
  expect(verbs.at(-1)).toBe("take out");
  expect(classes(fake(panel as unknown as HTMLElement)).includes("picked")).toBe(true);
  grid.picked = [asset("b")];
  bag.showVerb();
  expect(panel).toBeNull();
});
