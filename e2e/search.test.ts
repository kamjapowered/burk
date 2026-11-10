// the search page in a real browser (decisions/0009), on harness.ts's
// served root, driven by drive.ts. run by just e2e, which sets BURK_CHROME.
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Report } from "./drive";
import type { Report as TitleReport } from "./title_drive";
import { drive, serve, type Served } from "./harness";

let served: Served | null = null;

beforeAll(async () => {
  served = await serve();
}, 120_000);

afterAll(async () => {
  await served?.stop();
});

function search(name: string, ...searches: string[]): Report {
  if (served === null) throw new Error("burk serve did not start");
  return drive<Report>(served, "drive.ts", name, ...searches);
}

test("the page loads: a search bar, no script errors", () => {
  const report = search("loads");
  expect(report.title).toBe("every asset · burk");
  expect(report.searchBar).toBe(true);
}, 30_000);

test("a search shows its results as tiles", () => {
  const [step] = search("search", "door").steps;
  expect(step.total).toBe(3);
  expect(step.items).toHaveLength(3);
  for (const want of ["door_open.png", "door_open.ogg", "door.svg"]) {
    expect(step.items.some((t) => t.includes(want))).toBe(true);
  }
  expect(step.count.includes("3")).toBe(true);
}, 30_000);

test("a search reaches into a nested zip", () => {
  const [step] = search("nested", "blip").steps;
  expect(step.items).toHaveLength(1);
  expect(step.items[0].includes("blip.wav")).toBe(true);
}, 30_000);

test("a second search replaces the first's results", () => {
  const [first, second] = search("again", "door", "zzzz").steps;
  expect(first.items).toHaveLength(3);
  expect(second.total).toBe(0);
  expect(second.items).toHaveLength(0);
  expect(second.count.includes("0")).toBe(true);
}, 30_000);

// the page title names the screen: the words, the asset, the pack, then
// " · burk"; with no words a tag, with neither every asset.
test("each screen sets the page title: the query, the asset, the pack", async () => {
  if (served === null) throw new Error("burk serve did not start");
  const res = await fetch(`${served.url}/api/search?q=pickup_gem_blue`);
  const gem = ((await res.json()) as { hits: { id: string; path: string }[] }).hits.find((h) => h.path === "Sprites/pickup_gem_blue.png");
  if (gem === undefined) throw new Error("no pickup_gem_blue.png in gen's root");
  served.cli(["tag", gem.id, "ui"]);
  const r = drive<TitleReport>(served, "title_drive.ts", "title").result;
  expect(r).not.toBeNull();
  if (r === null) return;
  expect(r.pack).not.toBe("");
  expect({
    every: r.every, typed: r.typed, tag: r.tag, wordsAndTag: r.wordsAndTag,
    asset: r.asset, back: r.back, packPage: r.packPage, exportScreen: r.exportScreen,
  }).toEqual({
    every: "every asset · burk",
    typed: "pickup · burk",
    tag: "tag ui · burk",
    wordsAndTag: "pickup · burk",
    asset: "pickup_gem_blue.png · burk",
    back: "pickup · burk",
    packPage: `${r.pack} · burk`,
    exportScreen: "export · burk",
  });
}, 60_000);
