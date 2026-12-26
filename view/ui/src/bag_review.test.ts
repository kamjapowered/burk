// the to review tab's identities, against the fake document
// (testdata/fake_document.ts): one asset in two shortlists, and one gone
// from the index.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { ShortlistSummary } from "./api";
import { createReview, type Review } from "./bag_review";
import { classes, elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

const real = { fetch: globalThis.fetch, mouse: Reflect.get(globalThis, "MouseEvent") };
const settle = () => new Promise((done) => setTimeout(done, 5));

// the fake's events are plain objects.
class AnyMouse {
  static [Symbol.hasInstance](): boolean {
    return true;
  }
}

const gem = { id: "gem", path: "gem.bin", kind: "other", size: 1, pack: "p", tags: [] };
let decided: string[] = [];
// held keeps the asset's reads back while set.
let held: Promise<void> | null = null;

const listOf = (name: string, status = "pending") => ({
  name, created_at: "", closed: false,
  items: [{ id: "gem", locator: "p!/gem.bin", status, asset: gem }, { id: "gone", locator: "p!/gone.png", status: "rejected", missing: true }],
});

beforeEach(() => {
  decided = [];
  held = null;
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "MouseEvent", AnyMouse);
  Object.defineProperty(FakeElement.prototype, "classList", {
    configurable: true,
    get(this: FakeElement) {
      return {
        contains: (c: string) => classes(this).includes(c),
        toggle: (c: string, on: boolean) => this.setAttribute("class", [...classes(this).filter((x) => x !== c), ...(on ? [c] : [])].join(" ")),
      };
    },
  });
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    const name = path.match(/^\/api\/shortlists\/([^/]+)/)?.[1];
    if (name === undefined) {
      await held;
      return Response.json(gem);
    }
    if (init?.method === "PUT") decided.push(name);
    return Response.json({ shortlist: listOf(name, init?.method === "PUT" ? "picked" : "pending") });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(FakeElement.prototype, "classList");
  Reflect.set(globalThis, "MouseEvent", real.mouse);
  globalThis.fetch = real.fetch;
});

async function shown(): Promise<Review> {
  const store = { getItem: () => null, setItem: () => undefined };
  const review = createReview({
    store,
    changed: () => undefined,
    packInfo: () => Promise.reject(new Error("no pack")),
    inspecting: { failed: () => undefined, put: () => undefined, inBag: () => false, follow: () => undefined, store, expand: () => undefined, thumbs: { make: async () => false } as never },
  });
  await review.show(Promise.resolve([{ name: "one" }, { name: "two" }] as ShortlistSummary[]));
  return review;
}

const all = (el: HTMLElement, cls: string) => elements(fake(el)).filter((e) => classes(e).includes(cls));
const gems = (review: Review) => all(review.panel, "tile").filter((t) => t.getAttribute("data-id") === "gem");

test("a pick in the sidebar of one list's slot is not taken for the other list's", async () => {
  const review = await shown();
  fire(gems(review)[0]!, "click", { button: 0 });
  await settle();
  let release = () => {};
  held = new Promise((done) => (release = done));
  fire(gems(review)[1]!, "click", { button: 0 });
  // the sidebar is still the first list's.
  fire(all(review.side, "pick")[0]!, "click");
  await settle();
  expect(decided).toEqual([]);
  release();
  await settle();
  fire(all(review.side, "pick")[0]!, "click");
  await settle();
  expect(decided).toEqual(["two"]);
});

test("a rejected item gone from the index is dimmed as any other", async () => {
  const review = await shown();
  const missing = all(review.panel, "missing");
  expect(missing).toHaveLength(2);
  for (const tile of missing) expect(classes(tile)).toEqual(["tile", "missing", "rejected"]);
  fire(gems(review)[0]!, "click", { button: 0 });
  for (const tile of missing) expect(classes(tile).includes("rejected")).toBe(true);
});
