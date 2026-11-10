// the copy buttons against the clipboard (asset_copy.ts), on the fake
// document: copied once written, then their words; a refusal or no
// clipboard on the error line; nothing once the page is left.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { COPIED_MS, createCopies, NO_CLIPBOARD } from "./asset_copy";
import { elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

let saved: PropertyDescriptor | undefined;

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
  saved = Object.getOwnPropertyDescriptor(globalThis, "navigator");
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  if (saved !== undefined) Object.defineProperty(globalThis, "navigator", saved);
});

function clipboard(writeText: ((text: string) => Promise<void>) | null): void {
  Object.defineProperty(globalThis, "navigator", { value: writeText === null ? {} : { clipboard: { writeText } }, configurable: true });
}

function button(el: HTMLElement): FakeElement {
  const b = elements(fake(el)).find((e) => e.tagName === "button");
  if (b === undefined) throw new Error("no button");
  return b;
}

const settle = () => new Promise((r) => setTimeout(r, 0));

test("a written copy says copied, then its words again", async () => {
  const got: string[] = [];
  clipboard(async (t) => void got.push(t));
  const said: string[] = [];
  const b = button(createCopies([["copy-id", "copy id", () => "abc"]], (t) => said.push(t)).element);
  fire(b, "click");
  await settle();
  expect(got).toEqual(["abc"]);
  expect(b.textContent).toBe("copied");
  await new Promise((r) => setTimeout(r, COPIED_MS + 50));
  expect(b.textContent).toBe("copy id");
  expect(said).toEqual([]);
});

test("a refused write is said on the error line, the words kept", async () => {
  clipboard(() => Promise.reject(new Error("denied")));
  const said: string[] = [];
  const b = button(createCopies([["copy-id", "copy id", () => "abc"]], (t) => said.push(t)).element);
  fire(b, "click");
  await settle();
  expect(said).toEqual(["could not copy: denied"]);
  expect(b.textContent).toBe("copy id");
});

test("no clipboard says so, not a script error", () => {
  clipboard(null);
  const said: string[] = [];
  fire(button(createCopies([["copy-id", "copy id", () => "abc"]], (t) => said.push(t)).element), "click");
  expect(said).toEqual([NO_CLIPBOARD]);
});

test("once left, a late refusal says nothing and a late write changes nothing", async () => {
  let refuse: (e: Error) => void = () => undefined;
  clipboard(() => new Promise((_, no) => (refuse = no)));
  const said: string[] = [];
  const copies = createCopies([["copy-id", "copy id", () => "abc"]], (t) => said.push(t));
  fire(button(copies.element), "click");
  await settle();
  copies.leave();
  refuse(new Error("denied"));
  await settle();
  expect(said).toEqual([]);
});
