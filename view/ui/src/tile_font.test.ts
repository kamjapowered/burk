import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import type { FontQueue } from "./font_queue";
import { bagFace, renderTile } from "./tile";
import { fake, fakeDocument } from "../testdata/fake_document";

beforeEach(() => void Reflect.set(globalThis, "document", fakeDocument));
afterEach(() => void Reflect.deleteProperty(globalThis, "document"));
const font = { id: "abc", kind: "font", path: "font.ttf", size: 10 } as Asset;

test("a font tile keeps fallback until loaded; compact slots stay generic", () => {
  let done: (error?: unknown) => void = () => undefined;
  let requests = 0;
  const fonts: FontQueue = { pin: () => () => undefined, want: (_asset, _place, callback) => { requests++; done = callback; } };
  const tile = renderTile(font, 0, false, undefined, undefined, fonts);
  const face = (fake(tile).childNodes[0] as ReturnType<typeof fake>).childNodes[0] as ReturnType<typeof fake>;
  expect(face.textContent).toBe("Aa");
  expect(face.style.fontFamily).toBe(undefined);
  done(new Error("bad"));
  expect(face.style.fontFamily).toBe(undefined);
  done();
  expect(face.style.fontFamily).toBe('"burk-abc", sans-serif');
  expect(fake(bagFace(font)).textContent).toBe("Aa");
  expect(requests).toBe(1);
});
