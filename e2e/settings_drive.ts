// settings_drive.ts: the settings view (decisions/0033 §9). settings.test.ts
// runs it. argv: url, scenario. the page, as it reads it:
//
//	[data-zone=inventory]        "asset roots", [role=list][aria-label="asset roots"] of
//	                             li, each the path and button "remove"; input[aria-label="add root"]
//	                             and button "add"; input[aria-label="games folder"];
//	                             [role=group][aria-label=theme] of buttons system, dark,
//	                             light with aria-pressed; button "save"
//	aside[data-zone=sidebar]     "cache", buttons "rebuild index", "clear thumbnails",
//	                             their outcome in a [role=status]
//	html[data-theme=dark|light]  the chosen theme; neither for system
import type { Page } from "playwright-core";
import { boxOf, button, check, eq, run, zone } from "./inventory_page";

const inventory = zone("inventory");
const sidebar = zone("sidebar");
const DARK = "#161412";
const LIGHT = "#ebe3d3";

const rootRows = (page: Page) => page.locator(inventory).getByRole("list", { name: "asset roots" }).getByRole("listitem");
const games = (page: Page) => page.locator(inventory).getByRole("textbox", { name: "games folder" });
const theme = (page: Page, name: string) => page.locator(inventory).getByRole("group", { name: "theme" }).getByRole("button", { name, exact: true });

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url + "/settings");
  await rootRows(page).first().waitFor();
}

async function save(page: Page): Promise<void> {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PUT"),
    page.locator(inventory).getByRole("button", { name: "save", exact: true }).click(),
  ]);
  eq(res.status(), 200, "save's status");
}

// paper waits for --bg to be want, and reports what it is when it never does.
async function paper(page: Page, want: string, when: string): Promise<void> {
  const read = () => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().toLowerCase();
  await page.waitForFunction(([want]) => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim().toLowerCase() === want, [want]).catch(() => undefined);
  eq(await page.evaluate(read), want, `--bg ${when}`);
}

const chosen = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));

async function pressed(page: Page, want: string): Promise<void> {
  for (const name of ["system", "dark", "light"]) eq(await theme(page, name).getAttribute("aria-pressed"), String(name === want), `${name} pressed`);
}

async function layout(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  const slot = page.locator("header.bar nav").getByRole("link", { name: "settings", exact: true });
  await slot.click();
  await rootRows(page).first().waitFor();
  eq(new URL(page.url()).pathname, "/settings", "the settings slot leads to");
  eq(await slot.getAttribute("aria-current"), "page", "the settings slot is current");
  eq(await boxOf(page, zone("toolbar")), { x: 0, y: 0, width: 1440, height: 64 }, "toolbar");
  eq(await boxOf(page, inventory), { x: 24, y: 130, width: 1032, height: 746 }, "inventory");
  eq(await boxOf(page, sidebar), { x: 1080, y: 130, width: 336, height: 746 }, "sidebar");
  eq(await page.locator(`${zone("tabs")}, [role=tab]`).count(), 0, "tabs on settings");
  for (const name of ["asset roots", "games folder", "theme"]) {
    check(await page.locator(inventory).getByText(name, { exact: true }).first().isVisible(), `the inventory does not say ${name}`);
  }
  check(await games(page).isVisible(), "no games folder input");
  check(await page.locator(inventory).getByRole("textbox", { name: "add root" }).isVisible(), "no add root input");
  for (const name of ["add", "save", "remove"]) check(await page.locator(inventory).getByRole("button", { name, exact: true }).first().isVisible(), `no ${name}`);
  await pressed(page, "system");
  check(await page.locator(sidebar).getByText("cache", { exact: true }).isVisible(), "the sidebar does not say cache");
  for (const name of ["rebuild index", "clear thumbnails"]) check(await page.locator(sidebar).getByRole("button", { name, exact: true }).isVisible(), `no ${name} in the sidebar`);
}

async function themes(page: Page, url: string): Promise<void> {
  await open(page, url);
  eq((await chosen(page)) ?? "system", "system", "data-theme before a choice");
  await paper(page, DARK, "system on a dark system");
  await theme(page, "light").click();
  eq(await chosen(page), "light", "data-theme");
  await paper(page, LIGHT, "once light is clicked");
  await pressed(page, "light");
  await theme(page, "dark").click();
  eq(await chosen(page), "dark", "data-theme");
  await paper(page, DARK, "once dark is clicked");

  await theme(page, "light").click();
  await save(page);
  await page.reload();
  await rootRows(page).first().waitFor();
  await paper(page, LIGHT, "saved light, reloaded");
  await pressed(page, "light");
  await page.goto(url + "/packs");
  await page.waitForSelector(".pack-row");
  await paper(page, LIGHT, "saved light, on packs");

  await page.emulateMedia({ colorScheme: "light" });
  await open(page, url);
  await theme(page, "dark").click();
  await paper(page, DARK, "dark on a light system");
  await save(page);
  await page.goto(url + "/");
  await paper(page, DARK, "saved dark on a light system");

  await open(page, url);
  await theme(page, "system").click();
  await paper(page, LIGHT, "system on a light system");
  await save(page);
  await page.reload();
  await rootRows(page).first().waitFor();
  await pressed(page, "system");
  await paper(page, LIGHT, "saved system on a light system");
  await page.emulateMedia({ colorScheme: "dark" });
  await paper(page, DARK, "saved system once the system turns dark");
}

// roots swaps the served root for /tmp-added and changes the games folder.
async function roots(page: Page, url: string): Promise<void> {
  await open(page, url);
  eq(await rootRows(page).count(), 1, "roots listed");
  const add = page.locator(inventory).getByRole("textbox", { name: "add root" });
  await add.fill("~/more-assets");
  await button(page, "add").click();
  eq(await rootRows(page).count(), 2, "roots after add");
  check(((await rootRows(page).nth(1).textContent()) ?? "").includes("~/more-assets"), "the added root is not listed");
  await rootRows(page).first().getByRole("button", { name: "remove", exact: true }).click();
  eq(await rootRows(page).count(), 1, "roots after remove");
  await games(page).fill("~/my-games");
  await save(page);
  await page.reload();
  await rootRows(page).first().waitFor();
  eq(await rootRows(page).count(), 1, "roots after a reload");
  check(((await rootRows(page).first().textContent()) ?? "").includes("~/more-assets"), "the saved root is not listed");
  eq(await games(page).inputValue(), "~/my-games", "games folder after a reload");
}

// act clicks name in the sidebar and waits for its status to say the number
// the answer holds under key.
async function act(page: Page, name: string, path: string, key: string): Promise<void> {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(path) && r.request().method() === "POST"),
    page.locator(sidebar).getByRole("button", { name, exact: true }).click(),
  ]);
  eq(res.status(), 200, `${name}'s status`);
  const n = ((await res.json()) as Record<string, number>)[key];
  await page.locator(sidebar).getByRole("status").filter({ hasText: new RegExp(`(^|\\D)${n}(\\D|$)`) }).waitFor();
}

async function rebuild(page: Page, url: string): Promise<void> {
  await open(page, url);
  await act(page, "rebuild index", "/api/cache/rebuild", "assets");
}

async function thumbs(page: Page, url: string): Promise<void> {
  await open(page, url);
  await act(page, "clear thumbnails", "/api/cache/thumbs/clear", "removed");
}

await run({ layout, themes, roots, rebuild, thumbs });
