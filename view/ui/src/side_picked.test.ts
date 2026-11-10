// the side with many picked: section.picked takes the chosen panel's place,
// "n picked" and one put in bag (take out when the bag holds them all) on
// x, and the keys' x row says the same. one or none picked gives the place
// back to the chosen panel. against the fake document.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset, PackInfo } from "./api";
import { createSide, pickedText, type Side } from "./side";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const asset = (i: number): Asset => ({ id: `id${i}`, kind: "image", pack: "assets/pickup.zip", path: `Sprites/s${i}.png`, size: 1, width: 8, height: 8 });
const [a0, a1, a2] = [asset(0), asset(1), asset(2)];
const pickup: PackInfo = { key: "assets/pickup.zip", name: "pickup", kind: "zip", size: 1, assets: 3, kinds: {}, tags: [], licence: null, ids: {} };

async function settled(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

function sided(held: Set<string>, put: string[][] = []): Side {
  const side = createSide({
    open: () => {},
    play: () => {},
    put: () => {},
    putPicked: (as) => put.push(as.map((a) => a.id)),
    inBag: (id) => held.has(id),
    follow: () => {},
    packInfo: () => Promise.resolve(pickup),
    asset: (id) => Promise.reject(new Error(`unused ${id}`)),
  });
  side.showKeys(true);
  return side;
}

function section(side: Side, cls: string): FakeElement | undefined {
  return elements(fake(side.element)).find((e) => e.tagName === "section" && classes(e).includes(cls));
}

function picked(side: Side): FakeElement {
  const s = section(side, "picked");
  if (s === undefined) throw new Error("no section.picked");
  return s;
}

const heading = (s: FakeElement) => elements(s).find((e) => e.tagName === "h2")?.textContent ?? "";
const buttons = (s: FakeElement) => elements(s).filter((e) => e.tagName === "button");

// xRow is what the keys' x row says.
function xRow(side: Side): string {
  const keys = section(side, "keys");
  if (keys === undefined) return "";
  const row = elements(keys).find((e) => classes(e).includes("key") && elements(e).some((c) => classes(c).includes("keycap") && c.textContent === "x"));
  if (row === undefined) return "";
  return elements(row).find((c) => classes(c).includes("key-does"))?.textContent ?? "";
}

describe("pickedText", () => {
  test("says how many are picked", () => {
    expect(pickedText(3)).toBe("3 picked");
    expect(pickedText(1200)).toBe("1,200 picked");
  });
});

describe("section.picked", () => {
  test("two or more picked show it in the chosen panel's place: n picked, no chosen panel", async () => {
    const side = sided(new Set());
    side.choose(a2);
    side.showPicked([a0, a1, a2]);
    await settled();
    expect(heading(picked(side))).toBe("3 picked");
    expect(section(side, "chosen")).toBe(undefined);
    expect(elements(fake(side.element)).some((e) => classes(e).includes("chosen-place"))).toBe(false);
  });

  test("its one button puts in the bag while any picked is out: put in bag, keycap x", () => {
    const side = sided(new Set(["id1"]));
    side.showPicked([a0, a1, a2]);
    expect(buttons(picked(side)).map((b) => b.textContent)).toEqual(["put in bagx"]);
    expect(xRow(side)).toBe("put in bag");
  });

  test("it says take out when the bag holds every one picked, and the keys' x row too", () => {
    const side = sided(new Set(["id0", "id1", "id2", "other"]));
    side.showPicked([a0, a1, a2]);
    expect(buttons(picked(side)).map((b) => b.textContent)).toEqual(["take outx"]);
    expect(xRow(side)).toBe("take out");
  });

  test("its button hands every picked asset to putPicked", () => {
    const put: string[][] = [];
    const side = sided(new Set(), put);
    side.showPicked([a0, a1]);
    fire(buttons(picked(side))[0], "click");
    expect(put).toEqual([["id0", "id1"]]);
  });

  test("the bag shown again says the verb anew", () => {
    const held = new Set<string>();
    const side = sided(held);
    side.showPicked([a0, a1]);
    held.add("id0");
    held.add("id1");
    side.showBag(["id0", "id1"]);
    expect(buttons(picked(side)).map((b) => b.textContent)).toEqual(["take outx"]);
  });

  test("a pack read late for the chosen asset does not take its place back", async () => {
    const side = sided(new Set());
    side.choose(a1);
    side.showPicked([a0, a1]);
    side.choose(a0);
    await settled();
    expect(heading(picked(side))).toBe("2 picked");
    expect(section(side, "chosen")).toBe(undefined);
  });

  test("one picked again gives the place back to the chosen panel of the selected asset", async () => {
    const side = sided(new Set());
    side.choose(a2);
    side.showPicked([a0, a1, a2]);
    side.showPicked([a2]);
    await settled();
    expect(section(side, "picked")).toBe(undefined);
    expect(section(side, "chosen")?.getAttribute("data-id")).toBe("id2");
  });

  test("none picked leaves neither panel", async () => {
    const side = sided(new Set());
    side.choose(a1);
    side.showPicked([a0, a1]);
    side.choose(null);
    side.showPicked([]);
    await settled();
    expect(section(side, "picked")).toBe(undefined);
    expect(section(side, "chosen")).toBe(undefined);
  });
});
