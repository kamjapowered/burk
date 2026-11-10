// the asset page's preview in the dom, against the fake document
// (testdata/fake_document.ts): an image and an svg are only ever an <img>
// of /raw/<id>, a sound an <audio> without the browser's controls.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { previewOf } from "./detail";
import { elements, fake, fakeDocument, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function asset(id: string, kind: string, path: string, extra: Partial<Asset> = {}): Asset {
  return { id, kind, pack: "assets/kenney.zip", path, size: 100, ...extra };
}

function tagged(root: FakeElement, tag: string): FakeElement[] {
  return elements(root).filter((e) => e.tagName.toLowerCase() === tag);
}

// FORBIDDEN are the elements that would let an svg (or anything a pack
// holds) run as a document, or draw it inline.
const FORBIDDEN = ["object", "iframe", "embed", "frame", "svg", "use", "foreignobject", "script"];

describe("previewOf", () => {
  const images = [
    asset("a1b2c3d4e5", "image", "Sprites/door_open.png", { width: 16, height: 16 }),
    asset("f6g7h8j9k0", "image", "Vector/door.svg", { width: 16, height: 16 }),
    asset("m1n2p3q4r5", "image", "Vector/no_size.svg"),
  ];
  for (const a of images) {
    test(`${a.path} is one <img> of /raw/<id>, and nothing that runs or inlines it`, () => {
      const root = fake(previewOf(a));
      const imgs = tagged(root, "img");
      expect(imgs).toHaveLength(1);
      expect(imgs[0].getAttribute("src")).toBe(`/raw/${a.id}`);
      for (const t of FORBIDDEN) expect(tagged(root, t)).toEqual([]);
    });
  }

  test("a sound is an <audio> of /raw/<id>, without the browser's controls: the viewer draws its own", () => {
    const a = asset("s1s2s3s4s5", "audio", "Audio/rain.wav", { duration_ms: 1000 });
    const root = fake(previewOf(a));
    const audios = tagged(root, "audio");
    expect(audios).toHaveLength(1);
    expect(audios[0].getAttribute("src")).toBe(`/raw/${a.id}`);
    expect(audios[0].getAttribute("controls")).toBeNull();
    expect(tagged(root, "img")).toEqual([]);
  });

  for (const [kind, path] of [["model", "Models/pine.glb"], ["other", "Docs/readme.txt"]]) {
    test(`an asset of kind ${kind} has no preview that loads it`, () => {
      const root = fake(previewOf(asset("o1o2o3o4o5", kind, path)));
      for (const t of ["img", "audio", "video", ...FORBIDDEN]) expect(tagged(root, t)).toEqual([]);
    });
  }
});
