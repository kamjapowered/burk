// the side's bag slots (decisions/0020): a click picks, a double click
// opens, the take out takes out and neither picks nor opens.
import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Asset } from "./api";
import { createSide } from "./side";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

const gem: Asset = { id: "gem", kind: "image", pack: "assets/pickup.zip", pack_name: "pickup", path: "Sprites/gem.png", size: 1, width: 11, height: 9 };

function bagged(log: string[]): FakeElement {
  const side = createSide({
    open: (a) => log.push(`open ${a.id}`),
    play: () => {},
    put: () => {},
    pick: (id) => {
      log.push(`pick ${id}`);
      return true;
    },
    takeOut: (id) => log.push(`out ${id}`),
    follow: (path) => log.push(`follow ${path}`),
    packInfo: () => Promise.reject(new Error("unused")),
    asset: () => Promise.resolve(gem),
  });
  side.choose(null);
  side.showBag(["gem"]);
  return fake(side.element);
}

function slotOf(root: FakeElement): FakeElement {
  const found = elements(root).filter((e) => classes(e).includes("bag-slot") && e.getAttribute("data-id") === "gem");
  expect(found).toHaveLength(1);
  return found[0];
}

test("a click on a bag slot picks it", () => {
  const log: string[] = [];
  fire(slotOf(bagged(log)), "click");
  expect(log).toEqual(["pick gem"]);
});

test("a double click on a bag slot opens it, by its url while its asset is not fetched", () => {
  const log: string[] = [];
  fire(slotOf(bagged(log)), "dblclick");
  expect(log).toEqual(["follow /a/gem"]);
});

test("the take out takes out, and its clicks reach neither pick nor open", () => {
  const log: string[] = [];
  const out = elements(slotOf(bagged(log))).find((e) => classes(e).includes("take-out"));
  if (out === undefined) throw new Error("no take out");
  fire(out, "click");
  fire(out, "dblclick");
  expect(log).toEqual(["out gem"]);
});
