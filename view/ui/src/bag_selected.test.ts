// the selected tab's races and its selected row, against the fake document
// (testdata/fake_document.ts) and an api answered by hand.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { createSelected, type Selected } from "./bag_selected";
import { createTrimDefault, type TrimDefault } from "./trim_default";
import { addToSelection, chooseGame, selectedIDs, setBagFolder } from "./tray";
import { classes, elements, fake, fakeDocument, FakeElement, fire } from "../testdata/fake_document";

const real = { fetch: globalThis.fetch, element: Reflect.get(globalThis, "Element") };
// plans are the dry runs asked and not answered yet, oldest first.
let plans: { ids: string[]; trim: boolean; answer: (outcome: string) => void }[] = [];

beforeEach(() => {
  plans = [];
  Reflect.set(globalThis, "document", fakeDocument);
  Reflect.set(globalThis, "Element", FakeElement);
  Reflect.set(FakeElement.prototype, "closest", function (this: FakeElement, of: string) {
    for (let at: FakeElement | null = this; at !== null; at = at.parentNode) if (of.split(", ").includes(at.tagName)) return at;
    return null;
  });
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    if (path === "/api/games") return Response.json({ folder: "/games", games: ["demo"] });
    if (path !== "/api/export") return Response.json({ id: path.split("/").pop(), path: `${path.split("/").pop()}.wav`, kind: "audio" });
    const req = JSON.parse(String(init?.body)) as { items: { id: string }[]; trim: boolean };
    const ids = req.items.map((i) => i.id);
    return new Promise<Response>((done) => {
      plans.push({ ids, trim: req.trim, answer: (outcome) => done(Response.json({ game: "demo", dry_run: true, steps: ids.map((id) => ({ id, outcome, file: `sfx/${id}.wav` })) })) });
    });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
  Reflect.deleteProperty(FakeElement.prototype, "closest");
  Reflect.set(globalThis, "Element", real.element);
  globalThis.fetch = real.fetch;
});

const settle = () => new Promise((done) => setTimeout(done, 5));

// opened is the tab over a and b, demo chosen, its first dry run out.
async function opened(trim?: TrimDefault) {
  const items: Record<string, string> = {};
  const store = { getItem: (k: string) => items[k] ?? null, setItem: (k: string, v: string) => void (items[k] = v) };
  for (const id of ["a", "b"]) addToSelection(store, id);
  chooseGame(store, "demo");
  setBagFolder(store, "sfx");
  const tab: Selected = createSelected({ store, changed: () => tab.showBag(), inspecting: { failed: () => undefined, follow: () => undefined, trim } });
  await tab.show();
  return { store, tab };
}

const all = (tab: Selected, zone: "panel" | "side", cls: string) => elements(fake(tab[zone])).filter((e) => classes(e).includes(cls));
const ids = (tab: Selected, cls = "tray-item") => all(tab, "panel", cls).map((r) => r.getAttribute("data-id"));
const disabled = (tab: Selected) => Reflect.get(all(tab, "side", "export-run")[0]!, "disabled") as boolean;

async function answer(outcome: string): Promise<void> {
  plans.shift()!.answer(outcome);
  await settle();
}

test("export waits for the dry run of the bag as it is, and an older one's answer does not turn it on", async () => {
  const { tab } = await opened();
  expect(disabled(tab)).toBe(true);
  await answer("new");
  expect(disabled(tab)).toBe(false);

  const folder = elements(fake(tab.side)).find((e) => e.getAttribute("aria-label") === "folder")!;
  folder.value = "one";
  fire(folder, "change");
  expect(disabled(tab)).toBe(true);
  folder.value = "two";
  fire(folder, "change");
  await answer("new");
  expect(disabled(tab)).toBe(true);
  await answer("conflict");
  expect(disabled(tab)).toBe(true);
});

test("an asset put in the bag meanwhile gets its row and is planned", async () => {
  const { store, tab } = await opened();
  await answer("new");
  addToSelection(store, "c");
  tab.showBag();
  expect(disabled(tab)).toBe(true);
  await settle();
  expect(ids(tab)).toEqual(["a", "b", "c"]);
  expect(plans.map((p) => p.ids)).toEqual([["a", "b", "c"]]);
  await answer("new");
  expect(disabled(tab)).toBe(false);
});

test("a bag its rows already show is not read again", async () => {
  const { tab } = await opened();
  await answer("new");
  tab.showBag();
  await settle();
  expect(plans).toHaveLength(0);
  expect(disabled(tab)).toBe(false);
});

test("the first row is selected until another is clicked; one removed gives way to the first", async () => {
  const { store, tab } = await opened();
  expect(ids(tab, "selected")).toEqual(["a"]);
  fire(all(tab, "panel", "tray-slot")[1]!, "click");
  expect(ids(tab, "selected")).toEqual(["b"]);
  fire(all(tab, "panel", "remove")[1]!, "click");
  expect(selectedIDs(store)).toEqual(["a"]);
  expect(ids(tab, "selected")).toEqual(["a"]);
});

test("strip silence starts from the saved default, follows it, and every press plans again", async () => {
  const trim = createTrimDefault();
  trim.set(true);
  const { tab } = await opened(trim);
  const strip = all(tab, "side", "tray-trim")[0]!;
  expect(strip.getAttribute("aria-pressed")).toBe("true");
  expect(plans.map((p) => p.trim)).toEqual([true]);
  await answer("new");
  fire(strip, "click");
  expect(strip.getAttribute("aria-pressed")).toBe("false");
  expect(disabled(tab)).toBe(true);
  expect(plans.map((p) => p.trim)).toEqual([false]);
  await answer("new");
  trim.set(false);
  trim.set(true);
  expect(strip.getAttribute("aria-pressed")).toBe("true");
  expect(plans.map((p) => p.trim)).toEqual([true]);
});

test("missing games folder is quiet until export and points to settings", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (path: string, init?: RequestInit) => path === "/api/games"
    ? Response.json({ error: 'no games folder: edit config.json' }, { status: 500 })
    : original(path, init)) as typeof fetch;
  const items: Record<string, string> = {};
  const store = { getItem: (k: string) => items[k] ?? null, setItem: (k: string, v: string) => void (items[k] = v) };
  addToSelection(store, "a");
  const failures: string[] = [];
  const tab = createSelected({ store, changed: () => undefined, inspecting: { follow: () => undefined, failed: (s) => failures.push(s) } });
  await tab.show();
  expect(failures).toEqual([]);
  expect(disabled(tab)).toBe(false);
  fire(all(tab, "side", "export-run")[0]!, "click");
  expect(failures).toEqual(["no games folder: set one in settings"]);
});
