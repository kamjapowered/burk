// the picked panel's facts and verb (picked.ts): what the picked are, and
// what x does to them all.
import { describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { kindsText, packsText, pickedVerb } from "./picked";

const asset = (id: string, kind: string, pack: string): Asset => ({ id, kind, pack, pack_name: pack.replace("assets/", ""), path: `${id}.x`, size: 1 });

describe("kindsText", () => {
  test("counts each kind, in the tabs' order", () => {
    expect(kindsText([asset("a", "audio", "p"), asset("b", "image", "p"), asset("c", "audio", "p")])).toBe("1 image, 2 audio");
  });
});

describe("packsText", () => {
  test("names the one pack", () => {
    expect(packsText([asset("a", "image", "assets/town"), asset("b", "image", "assets/town")])).toBe("town");
  });
  test("counts many packs", () => {
    expect(packsText([asset("a", "image", "assets/town"), asset("b", "image", "assets/sea")])).toBe("2 packs");
  });
});

describe("pickedVerb", () => {
  const two = [asset("a", "image", "p"), asset("b", "image", "p")];
  test("take out only when the bag holds every one", () => {
    expect(pickedVerb(two, (id) => id === "a")).toBe("put in bag");
    expect(pickedVerb(two, () => true)).toBe("take out");
  });
});
