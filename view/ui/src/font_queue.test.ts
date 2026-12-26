import { afterEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { createFontQueue, FONT_MAX } from "./font_queue";

const asset = (id: string, size = 10) => ({ id, size, kind: "font" }) as Asset;
const place = (isConnected = true) => ({ isConnected }) as Node;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const originalFace = globalThis.FontFace;
const originalDocument = globalThis.document;
afterEach(() => { globalThis.FontFace = originalFace; globalThis.document = originalDocument; });

function setup() {
  const asked: string[] = [];
  const deleted: string[] = [];
  const answers = new Map<string, { resolve: () => void; reject: () => void }>();
  class Face {
    constructor(public family: string) {}
    load(): Promise<Face> {
      asked.push(this.family);
      return new Promise((resolve, reject) => answers.set(this.family, { resolve: () => resolve(this), reject: () => reject(new Error("bad font")) }));
    }
  }
  globalThis.FontFace = Face as unknown as typeof FontFace;
  globalThis.document = { fonts: { add: () => undefined, delete: (face: Face) => deleted.push(face.family) } } as unknown as Document;
  return { asked, deleted, answers };
}

test("two loads at a time, shared waiters, and disconnected jobs dropped", async () => {
  const { asked, answers } = setup();
  const q = createFontQueue();
  const drawn: string[] = [];
  q.want(asset("a"), place(), () => drawn.push("a"));
  q.want(asset("a"), place(), () => drawn.push("again"));
  q.want(asset("b"), place(), () => undefined);
  q.want(asset("gone"), place(false), () => undefined);
  q.want(asset("c"), place(), () => undefined);
  await settle();
  expect(asked).toEqual(["burk-a", "burk-b"]);
  answers.get("burk-a")!.resolve();
  await settle();
  expect(drawn).toEqual(["a", "again"]);
  expect(asked).toEqual(["burk-a", "burk-b", "burk-c"]);
});

test("failures and oversized faces are remembered", async () => {
  const { asked, answers } = setup();
  const q = createFontQueue();
  const errors: unknown[] = [];
  q.want(asset("bad"), place(), (e) => errors.push(e));
  q.want(asset("big", FONT_MAX + 1), place(), (e) => errors.push(e));
  await settle();
  answers.get("burk-bad")!.reject();
  await settle();
  q.want(asset("bad"), place(), (e) => errors.push(e));
  q.want(asset("big", FONT_MAX + 1), place(), (e) => errors.push(e));
  expect(asked).toEqual(["burk-bad"]);
  expect(errors).toHaveLength(4);
  expect(errors.every(Boolean)).toBe(true);
});

test("least recently used face is deleted on eviction", async () => {
  const { asked, answers, deleted } = setup();
  const q = createFontQueue(2);
  for (const id of ["a", "b"]) q.want(asset(id), place(), () => undefined);
  await settle();
  answers.get("burk-a")!.resolve(); answers.get("burk-b")!.resolve();
  await settle();
  q.want(asset("a"), place(), () => undefined);
  q.want(asset("c"), place(), () => undefined);
  await settle();
  answers.get("burk-c")!.resolve();
  await settle();
  expect(asked).toEqual(["burk-a", "burk-b", "burk-c"]);
  expect(deleted).toEqual(["burk-b"]);
});

test("viewer loads oversized fonts and clears a tile failure", async () => {
  const { asked, answers } = setup();
  const q = createFontQueue();
  const errors: unknown[] = [];
  const big = asset("big", FONT_MAX + 1);
  q.want(big, place(), (error) => errors.push(error));
  const unpin = q.pin(big.id);
  q.want(big, place(), (error) => errors.push(error), true);
  await settle();
  expect(asked).toEqual(["burk-big"]);
  answers.get("burk-big")!.resolve();
  await settle();
  q.want(big, place(), (error) => errors.push(error));
  expect(Boolean(errors[0])).toBe(true);
  expect(errors.slice(1)).toEqual([undefined, undefined]);
  unpin();
});

test("viewer retries a failed tile and clears its failure", async () => {
  const { asked, answers } = setup();
  const q = createFontQueue(1);
  q.want(asset("bad"), place(), () => undefined);
  await settle();
  answers.get("burk-bad")!.reject();
  await settle();
  q.want(asset("bad"), place(), () => undefined, true);
  await settle();
  expect(asked).toEqual(["burk-bad", "burk-bad"]);
  answers.get("burk-bad")!.resolve();
  await settle();
  q.want(asset("other"), place(), () => undefined);
  await settle();
  answers.get("burk-other")!.resolve();
  await settle();
  q.want(asset("bad"), place(), () => undefined);
  await settle();
  expect(asked).toEqual(["burk-bad", "burk-bad", "burk-other", "burk-bad"]);
});

test("pins are reference counted and protect faces until released", async () => {
  const { answers, deleted } = setup();
  const q = createFontQueue(1);
  const first = q.pin("a");
  const second = q.pin("a");
  q.want(asset("a"), place(), () => undefined, true);
  await settle();
  answers.get("burk-a")!.resolve();
  await settle();
  first(); first();
  q.want(asset("b"), place(), () => undefined);
  await settle();
  answers.get("burk-b")!.resolve();
  await settle();
  expect(deleted).toEqual(["burk-b"]);
  second();
  q.want(asset("c"), place(), () => undefined);
  await settle();
  answers.get("burk-c")!.resolve();
  await settle();
  expect(deleted).toEqual(["burk-b", "burk-a"]);
});
