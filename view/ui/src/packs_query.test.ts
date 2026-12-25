// which packs the packs view lists (packs_query.ts), and where the search
// looks from it and from the assets (scope.ts).
import { expect, test } from "bun:test";
import type { PackRow } from "./api";
import { thumbKind } from "./pack_row";
import { inTab, named, packsPath, queryOfPacks } from "./packs_query";
import { scopedPath, type Scope } from "./scope";

function pack(name: string, extra: Partial<PackRow> = {}): PackRow {
  return { key: `assets/${name}.zip`, name, assets: 1, size: 1, kinds: {}, licence: null, samples: [], ...extra };
}

test("a packs url survives its query; an unknown tab is all", () => {
  for (const path of ["/packs", "/packs?tab=unreadable", "/packs?tab=unconfirmed&q=tiny+town"]) {
    expect(packsPath(queryOfPacks(path.slice("/packs".length)))).toBe(path);
  }
  expect(queryOfPacks("?tab=x")).toEqual({ tab: "all", q: "" });
});

test("a pack that cannot be read is unreadable, not unconfirmed", () => {
  const tabs = (p: PackRow) => [inTab(p, "all"), inTab(p, "unconfirmed"), inTab(p, "unreadable")];
  expect(tabs(pack("a"))).toEqual([true, true, false]);
  expect(tabs(pack("b", { licence: { none: true } }))).toEqual([true, false, false]);
  expect(tabs(pack("c", { error: "zip: bad" }))).toEqual([true, false, true]);
});

test("named keeps the packs holding every word, in any case", () => {
  const packs = [pack("Tiny Town"), pack("tiny-dungeon")];
  expect(named(packs, " town TINY ").map((p) => p.name)).toEqual(["Tiny Town"]);
  expect(named(packs, "").length).toBe(2);
});

test("a pack's thumbnail is of what it mostly holds", () => {
  const cases: [Record<string, number>, string][] = [
    [{ image: 3, audio: 2 }, "mosaic"], [{ image: 3, model: 9 }, "model"], [{ audio: 4, other: 90 }, "audio"], [{ image: 2, model: 2 }, "mosaic"], [{ other: 1 }, "other"],
  ];
  for (const [kinds, want] of cases) expect(thumbKind({ kinds })).toBe(want);
  expect(thumbKind({ kinds: {}, error: "zip: bad" })).toBe("broken");
});

test("this view keeps what the view shows; all drops it", () => {
  const cases: [Scope, string, string, string][] = [
    ["this view", "/", "?q=a&kind=audio&pack=p", "/?q=door&kind=audio&pack=p"],
    ["all", "/", "?q=a&kind=audio&pack=p", "/?q=door"],
    ["this view", "/packs", "?tab=unconfirmed", "/packs?tab=unconfirmed&q=door"],
    ["all", "/packs", "?tab=unconfirmed", "/?q=door"],
    ["this view", "/a/x", "", "/?q=door"],
  ];
  for (const [scope, path, search, want] of cases) expect(scopedPath(scope, path, search, "door")).toBe(want);
});
