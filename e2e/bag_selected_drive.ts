// bag_selected_drive.ts: the bag's selected tab; bag_page.ts says what it
// reads. bag_selected.test.ts runs it and made the games: demo holds the
// chest in items, stray a file burk did not export at items/
// pickup_gem_blue.png. argv: url, scenario.
import { choose, options } from "./dropdown_page";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { bare, inventory, monogram, rowsAt, sidebar, tabAt, tabsAre, zonesHold } from "./bag_page";
import { boxOf, button, check, eq, hitID, run } from "./inventory_page";

const frames = join(import.meta.dir, "shots", "m22.3-live");

const pickups = async (url: string) => [
  await hitID(url, "pickup_heart", "Sprites/pickup_heart.png"),
  await hitID(url, "pickup_chest", "Sprites/pickup_chest.png"),
  await hitID(url, "pickup_gem_blue", "Sprites/pickup_gem_blue.png"),
];
const names = ["pickup_heart.png", "pickup_chest.png", "pickup_gem_blue.png"];

// open loads path with ids in the bag and nothing else kept.
async function open(page: Page, url: string, ids: string[], path = "/bag"): Promise<void> {
  await page.goto(url + "/");
  await page.evaluate((ids) => {
    sessionStorage.clear();
    sessionStorage.setItem("burk.selection", JSON.stringify(ids));
  }, ids);
  await page.goto(url + path);
  await page.waitForSelector(tabAt("selected"));
  await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel as string).length === n, [rowsAt, ids.length] as const);
}

const game = (page: Page) => page.locator(`${sidebar} button[aria-label="game"]`);
const folder = (page: Page) => page.locator(`${sidebar} input[aria-label="folder"]`);

async function setFolder(page: Page, to: string): Promise<void> {
  await folder(page).fill(to);
  await folder(page).press("Enter");
}

// column is each row's text of part.
const column = (page: Page, part: string) =>
  page.locator(rowsAt).evaluateAll((els, part) => els.map((e) => (e.querySelector(part)?.textContent ?? "").trim()), part);

async function columnIs(page: Page, part: string, want: string[]): Promise<void> {
  await page.waitForFunction(([rows, part, want]) => {
    const got = [...document.querySelectorAll(rows)].map((e) => (e.querySelector(part)?.textContent ?? "").trim());
    return JSON.stringify(got) === want;
  }, [rowsAt, part, JSON.stringify(want)]).catch(() => undefined);
  eq(await column(page, part), want, `the rows' ${part}`);
}

const facts = (page: Page) =>
  page.locator(`${sidebar} dl dt`).evaluateAll((els) => els.map((e) => [(e.textContent ?? "").trim(), (e.nextElementSibling?.textContent ?? "").trim()]));

async function lineHas(page: Page, part: string, sel = `${sidebar} .tray-message`): Promise<void> {
  await page.waitForFunction(([sel, part]) => [...document.querySelectorAll(sel)].some((el) => (el.textContent ?? "").includes(part)), [sel, part] as const);
}

async function bagIs(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === n, String(n));
}

async function layout(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  const slot = page.locator("header.bar nav").getByRole("link", { name: "bag", exact: true });
  eq(await slot.getAttribute("href"), "/bag", "the bag slot");
  await slot.click();
  await page.waitForSelector(tabAt("selected"));
  eq(new URL(page.url()).pathname, "/bag", "the bag slot leads to");
  await tabsAre(page, "selected", 0, 2);
  await zonesHold(page, "an empty bag");
  eq(await page.locator(rowsAt).count(), 0, "rows of an empty bag");
  eq(await button(page, "export").isDisabled(), true, "export of an empty bag");

  const ids = await pickups(url);
  for (const path of ["/bag", "/export"]) {
    await open(page, url, ids, path);
    await tabsAre(page, "selected", 3, 2);
    await zonesHold(page, path);
    eq(await slot.getAttribute("aria-current"), "page", `${path}: the bag slot is current`);
  }
  await page.locator(tabAt("to review")).click();
  await page.waitForSelector(`${inventory} section[data-shortlist="picks"]`);
  await tabsAre(page, "to review", 3, 2);
  eq(await page.locator(rowsAt).count(), 0, "rows on to review");
  await page.locator(tabAt("selected")).click();
  await page.waitForSelector(rowsAt);
  await page.goto(url + "/shortlists");
  await page.waitForSelector(`${inventory} section[data-shortlist="picks"]`);
  await tabsAre(page, "to review", 3, 2);
}

async function rows(page: Page, url: string): Promise<void> {
  const ids = await pickups(url);
  await open(page, url, ids);
  eq(await page.locator(rowsAt).evaluateAll((els) => els.map((e) => e.getAttribute("data-id"))), ids, "rows in the order added");
  eq((await page.locator(`${inventory} .count`).textContent())?.trim(), "3 selected", "count");
  await columnIs(page, ".tray-name", names);
  await columnIs(page, ".outcome", ["", "", ""]);
  eq(await game(page).locator(".dropdown-value").textContent(), "choose a game", "no game until one is chosen");
  const gameNames = (await options(page, game(page))).filter((v) => v !== "choose a game");
  await game(page).click();
  eq(gameNames, ["busy", "demo", "other", "stray"], "games");
  eq(await button(page, "export").isDisabled(), true, "export with no game");
  eq(await facts(page), [], "facts with no game");
  await lineHas(page, "choose a game");
  await bare(page, "selected, no game");

  await setFolder(page, "items");
  await choose(page, game(page), "demo");
  await columnIs(page, ".outcome", ["new", "in game", "new"]);
  await columnIs(page, ".target", names.map((n) => `items/${n}`));
  eq(await facts(page), [["new", "2"], ["in game", "1"], ["conflict", "0"]], "facts");
  const games = await page.evaluate(async () => ((await (await fetch("/api/games")).json()) as { folder: string }).folder);
  check((await page.locator(sidebar).innerText()).includes(join(games, "demo")), "the game's path is not said");
  eq(await page.locator(`${inventory} :is(input, select)`).count(), 0, "inputs in the inventory");
  eq(await page.locator(`${sidebar} input`).count(), 1, "one folder field");
  for (let i = 0; i < 3; i++) {
    const row = page.locator(rowsAt).nth(i);
    const slot = (await row.locator(".tray-slot").boundingBox())!;
    eq([slot.width, slot.height], [40, 40], "thumbnail box");
    eq(await row.locator("img").getAttribute("src"), `/thumb/${ids[i]}`, "thumbnail");
    eq((await row.getByRole("button", { name: "remove", exact: true }).textContent())?.trim(), "×", "remove glyph");
    check(!/\bpickup\b(?![_/])/.test(await row.innerText()), "a row names its pack");
  }
  const side = await boxOf(page, sidebar);
  const exportBox = await boxOf(page, `${sidebar} button:text-is("export")`);
  const emptyBox = await boxOf(page, `${sidebar} button:text-is("empty bag")`);
  check(exportBox.y >= side.y + side.height - 110, `export is not pinned: y ${exportBox.y}`);
  check(emptyBox.y >= exportBox.y + exportBox.height, "empty bag is not under export");
  check(side.y + side.height - (emptyBox.y + emptyBox.height) <= 24, "empty bag is not at the bottom");
  await monogram(page, [`${tabAt("selected")} .tab-label`, `${sidebar} button:text-is("export")`, `${sidebar} button:text-is("empty bag")`]);
  await bare(page, "selected, planned");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: join(frames, `${scheme}-bag-selected.png`) });
  }

  await page.locator(rowsAt).nth(0).getByRole("button", { name: "remove", exact: true }).click();
  await bagIs(page, 2);
  await columnIs(page, ".tray-name", names.slice(1));
  await tabsAre(page, "selected", 2, 2);

  await button(page, "empty bag").click();
  await bagIs(page, 0);
  await tabsAre(page, "selected", 0, 2);
  eq(await page.locator(rowsAt).count(), 0, "rows once emptied");
  eq(await button(page, "export").isDisabled(), true, "export once emptied");
  eq(await game(page).locator(".dropdown-value").textContent(), "demo", "the game is kept");
  eq(await page.evaluate(() => JSON.parse(sessionStorage.getItem("burk.selection") ?? "null")), [], "selection once emptied");
}

async function exporting(page: Page, url: string): Promise<void> {
  const ids = await pickups(url);
  const sent: { dry_run?: boolean; items: { id: string; to?: string }[] }[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/export") sent.push(JSON.parse(r.postData() ?? "{}"));
  });
  await open(page, url, ids);
  await choose(page, game(page), "other");
  await columnIs(page, ".target", names.map((n) => `images/${n}`));
  await setFolder(page, "sfx");
  await columnIs(page, ".target", names.map((n) => `sfx/${n}`));
  await page.reload();
  await columnIs(page, ".target", names.map((n) => `sfx/${n}`));
  eq([await game(page).locator(".dropdown-value").textContent(), await folder(page).inputValue()], ["other", "sfx"], "kept over a reload");
  await columnIs(page, ".outcome", ["new", "new", "new"]);
  eq(sent.filter((r) => r.dry_run !== true).length, 0, "nothing exported by planning");

  await button(page, "export").click();
  await lineHas(page, "exported 3 files into other, listed in assets/burk.json.");
  eq(await page.locator(`${sidebar} .tray-message.done`).count(), 1, "done line");
  await columnIs(page, ".outcome", ["in game", "in game", "in game"]);
  eq(await facts(page), [["new", "0"], ["in game", "3"], ["conflict", "0"]], "facts once exported");
  eq(sent.filter((r) => r.dry_run !== true).map((r) => r.items.map((i) => [i.id, i.to])), [ids.map((id) => [id, "sfx"])], "the export's items");
  await bare(page, "selected, exported");
}

async function refused(page: Page, url: string): Promise<void> {
  await open(page, url, await pickups(url));
  await choose(page, game(page), "stray");
  await columnIs(page, ".outcome", ["new", "new", "new"]);
  for (const bad of ["burk.json", "../up"]) {
    await setFolder(page, bad);
    await lineHas(page, bad, '[role="alert"]');
    eq(await button(page, "export").isDisabled(), true, `export into ${bad}`);
  }
  await setFolder(page, "fine");
  await columnIs(page, ".outcome", ["new", "new", "new"]);
  eq(await button(page, "export").isDisabled(), false, "export once the folder is fine");
}

async function conflict(page: Page, url: string): Promise<void> {
  await open(page, url, await pickups(url));
  await setFolder(page, "items");
  await choose(page, game(page), "stray");
  await columnIs(page, ".outcome", ["new", "new", "conflict"]);
  eq(await facts(page), [["new", "2"], ["in game", "0"], ["conflict", "1"]], "facts with a conflict");
  const said = await page.locator(rowsAt).nth(2).evaluate((e) =>
    [e.textContent ?? "", ...[e, ...e.querySelectorAll("[title]")].map((t) => t.getAttribute("title") ?? "")].join("\n"));
  check(said.includes("not exported by burk"), `the conflict's owner is not said: ${said}`);
  await lineHas(page, "conflict");
  eq(await button(page, "export").isDisabled(), true, "export with a conflict");
  await bare(page, "selected, a conflict");
  await setFolder(page, "gems");
  await columnIs(page, ".outcome", ["new", "new", "new"]);
  eq(await button(page, "export").isDisabled(), false, "export once resolved");

  const roofs = [await hitID(url, "roof", "Sprites/roof.png"), await hitID(url, "roof", "Tiles/roof.png")];
  await open(page, url, roofs);
  await choose(page, game(page), "stray");
  await columnIs(page, ".outcome", ["new", "conflict"]);
  eq(await button(page, "export").isDisabled(), true, "export with two files at one path");
  await page.locator(rowsAt).nth(1).getByRole("button", { name: "remove", exact: true }).click();
  await columnIs(page, ".outcome", ["new"]);
  eq(await button(page, "export").isDisabled(), false, "export once one is removed");
}

// busy: the export is held back and the folder changed meanwhile.
async function busy(page: Page, url: string): Promise<void> {
  let posts = 0;
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/export", async (route) => {
    if ((JSON.parse(route.request().postData() ?? "{}") as { dry_run?: boolean }).dry_run !== true) {
      posts++;
      await held;
    }
    await route.continue();
  });
  await open(page, url, (await pickups(url)).slice(0, 2));
  await setFolder(page, "busy");
  await choose(page, game(page), "busy");
  await columnIs(page, ".outcome", ["new", "new"]);
  await button(page, "export").click();
  await setFolder(page, "later");
  // a dry run, were one asked now, answers well within this.
  await page.waitForTimeout(300);
  eq(await button(page, "export").isDisabled(), true, "export while one is out");
  release();
  await lineHas(page, "exported 2 files into busy, listed in assets/burk.json.");
  eq(posts, 1, "exports");
}

await run({ layout, rows, exporting, refused, conflict, busy }, /400/);
