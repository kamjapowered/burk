// the packs view's state, against the fake document
// (testdata/fake_document.ts): a confirmed licence outlives a tab switch,
// and the sidebar never shows a pack its list does not.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Licence, PackInfo, PackRow } from "./api";
import { createPacksView, type PacksView } from "./packs_view";
import type { PackTab } from "./packs_query";
import { classes, elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

const real = { fetch: globalThis.fetch, mouse: Reflect.get(globalThis, "MouseEvent") };

// the fake's events are plain objects, and its elements find nothing.
class AnyMouse {
  static [Symbol.hasInstance](): boolean {
    return true;
  }
}

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "MouseEvent", AnyMouse);
  Reflect.set(FakeElement.prototype, "querySelectorAll", () => []);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(FakeElement.prototype, "querySelectorAll");
  Reflect.set(globalThis, "MouseEvent", real.mouse);
  globalThis.fetch = real.fetch;
});

const pack = (name: string, licence: Licence | null): PackRow =>
  ({ key: `assets/${name}`, name, assets: 1, size: 1, kinds: {}, samples: [], licence }) as unknown as PackRow;
const info = (p: PackRow, licence: Licence | null): PackInfo => ({ ...p, tags: [], ids: {}, candidates: [], licence }) as unknown as PackInfo;

const settle = () => new Promise((done) => setTimeout(done, 0));
const all = (view: PacksView, zone: "tabs" | "panel" | "side", cls: string) => elements(fake(view[zone])).filter((e) => classes(e).includes(cls));
const keys = (view: PacksView) => all(view, "panel", "pack-row").map((r) => r.getAttribute("data-key"));
const counts = (view: PacksView) => all(view, "tabs", "tab-count").map((c) => c.textContent);

// shownView is a view over meadow and town, neither confirmed, the packs
// kept as main.ts keeps them.
function shownView(): { view: PacksView; go: (tab: PackTab, q?: string) => void } {
  let packs = [pack("meadow", null), pack("town", null)];
  const view = createPacksView({
    failed: () => undefined,
    follow: () => undefined,
    packInfo: async (key) => info(packs.find((p) => p.key === key)!, null),
    confirmed: (key, licence) => (packs = packs.map((p) => (p.key === key ? { ...p, licence } : p))),
  });
  const go = (tab: PackTab, q = "") => view.show(packs, { tab, q });
  go("all");
  return { view, go };
}

async function choose(view: PacksView, key: string): Promise<void> {
  fire(all(view, "panel", "pack-row").find((r) => r.getAttribute("data-key") === key)!, "click", { button: 0 });
  await settle();
}

test("a licence confirmed on one tab is confirmed on the others, and in their counts", async () => {
  const { view, go } = shownView();
  await choose(view, "assets/meadow");
  const licence = { none: true };
  globalThis.fetch = (async () => Response.json(info(pack("meadow", licence), licence))) as unknown as typeof fetch;
  fire(all(view, "side", "confirm-licence")[0]!, "click");
  await settle();
  await settle();
  expect(counts(view)).toEqual(["2", "1", "0"]);
  go("unconfirmed");
  expect(keys(view)).toEqual(["assets/town"]);
  expect(counts(view)).toEqual(["2", "1", "0"]);
});

test("a pack the words or the tab leave out leaves the sidebar too; one still listed stays", async () => {
  const { view, go } = shownView();
  await choose(view, "assets/meadow");
  go("all", "mea");
  expect(all(view, "side", "pack-chosen")).toHaveLength(1);
  go("all", "town");
  expect(all(view, "side", "pack-chosen")).toHaveLength(0);
  go("all");
  expect(all(view, "panel", "selected")).toHaveLength(0);
  await choose(view, "assets/town");
  go("unreadable");
  expect(all(view, "side", "pack-chosen")).toHaveLength(0);
});
