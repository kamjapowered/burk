// the search screen's side: the chosen panel's actions per kind, the bag
// slot's face per kind, and each pack read once, against the fake document
// (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset, PackInfo } from "./api";
import { bagSlot, createSide, renderChosen } from "./side";
import { classes, elements, fake, fakeDocument, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const gem: Asset = { id: "g1g2g3g4g5", kind: "image", pack: "assets/pickup.zip", path: "Sprites/gem.png", size: 10, width: 11, height: 9 };
const coin: Asset = { ...gem, id: "c1c2c3c4c5", path: "Sprites/coin.png" };
const ogg: Asset = { id: "o1o2o3o4o5", kind: "audio", pack: "assets/pickup.zip", path: "Audio/coin.ogg", size: 10, duration_ms: 400 };
const ttf: Asset = { id: "f1f2f3f4f5", kind: "font", pack: "assets/pickup.zip", path: "Fonts/pixel.ttf", size: 10 };
const glb: Asset = { id: "m1m2m3m4m5", kind: "model", pack: "assets/pickup.zip", path: "Models/crate.glb", size: 10 };
const pickup: PackInfo = { key: "assets/pickup.zip", name: "pickup", kind: "zip", size: 1, assets: 10, kinds: {}, tags: [], licence: null, ids: {} };
const none = { open: () => {}, play: () => {}, put: () => {} };

function buttons(root: FakeElement): string[] {
  return elements(root)
    .filter((e) => e.tagName === "button")
    .map((e) => e.textContent);
}

describe("the chosen panel's actions", () => {
  test("an image offers open on enter and put in bag on x", () => {
    expect(buttons(fake(renderChosen(gem, pickup, none, false)))).toEqual(["openenter", "put in bagx"]);
  });

  test("an audio offers play on space instead of open, and stop while it plays", () => {
    expect(buttons(fake(renderChosen(ogg, pickup, none, false)))).toEqual(["playspace", "put in bagx"]);
    expect(buttons(fake(renderChosen(ogg, pickup, none, true)))).toEqual(["stopspace", "put in bagx"]);
  });
});

describe("a bag slot's face", () => {
  function face(a: Asset): string[] {
    const el = fake(bagSlot(a.id, a));
    return elements(el)
      .slice(1)
      .map((e) => (e.tagName === "img" ? `img ${e.getAttribute("src")}` : [...classes(e), e.textContent].join(" ").trim()));
  }

  test("an image its thumbnail, a font Aa, anything else its kind's glyph", () => {
    expect(face(gem)).toEqual([`img /thumb/${gem.id}`]);
    expect(face(ttf)).toEqual(["bag-font Aa"]);
    expect(face(ogg)).toEqual(["icon icon-audio"]);
    expect(face(glb)).toEqual(["icon icon-model"]);
  });
});

describe("the packs the side reads", () => {
  async function settled(): Promise<void> {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  }

  test("each pack is asked once, however many of its assets are chosen, until forgotten", async () => {
    const asked: string[] = [];
    const side = createSide({
      ...none,
      follow: () => {},
      packInfo: (key) => {
        asked.push(key);
        return Promise.resolve(pickup);
      },
      asset: () => Promise.reject(new Error("unused")),
    });
    for (const a of [gem, coin, ogg, gem]) {
      side.choose(a);
      await settled();
    }
    expect(asked).toEqual(["assets/pickup.zip"]);
    side.forgetPacks();
    side.choose(coin);
    await settled();
    expect(asked).toEqual(["assets/pickup.zip", "assets/pickup.zip"]);
  });

  test("a pack that could not be read is asked again", async () => {
    let asked = 0;
    const side = createSide({
      ...none,
      follow: () => {},
      packInfo: () => {
        asked++;
        return Promise.reject(new Error("down"));
      },
      asset: () => Promise.reject(new Error("unused")),
    });
    side.choose(gem);
    await settled();
    side.choose(coin);
    await settled();
    expect(asked).toBe(2);
  });
});
