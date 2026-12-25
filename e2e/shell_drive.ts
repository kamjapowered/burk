// shell_drive.ts: the three zones and the toolbar every view shares, and no
// keys panel anywhere. shell.test.ts runs it; the page is inventory_page.ts's.
import type { Page } from "playwright-core";
import { boxOf, button, check, eq, hitID, pick, run, zone } from "./inventory_page";

const PACK_KEY = "assets/pickup.zip";
const gemOf = (url: string) => hitID(url, "pickup", "Sprites/pickup_gem_blue.png");

async function zones(page: Page, where: string, tabbed: boolean): Promise<void> {
  eq(await boxOf(page, zone("toolbar")), { x: 0, y: 0, width: 1440, height: 64 }, `${where}: toolbar`);
  eq(await boxOf(page, zone("inventory")), { x: 24, y: 130, width: 1032, height: 746 }, `${where}: inventory`);
  eq(await boxOf(page, zone("sidebar")), { x: 1080, y: 130, width: 336, height: 746 }, `${where}: sidebar`);
  if (!tabbed) return;
  const tabs = await boxOf(page, zone("tabs"));
  eq([tabs.x, tabs.y, tabs.height], [24, 88, 42], `${where}: tabs`);
}

async function geometry(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await page.goto(`${url}/?q=pickup`);
  await page.waitForSelector(".tile[data-id]");
  await zones(page, "assets, nothing selected", true);
  await pick(page, url, "pickup", gem);
  await zones(page, "assets, an image selected", true);
  await page.goto(`${url}/a/${gem}`);
  await page.waitForSelector(`section.asset[data-id="${gem}"]`);
  await zones(page, "expanded", false);
  await page.goto(`${url}/packs`);
  await page.waitForSelector(".pack-row");
  await zones(page, "packs", true);
}

// toolbarBoxes are the logo, the search and the four slots.
async function toolbarBoxes(page: Page) {
  const out = [await boxOf(page, "header.bar .logo"), await boxOf(page, "header.bar .search")];
  for (const name of ["assets", "packs", "bag", "settings"]) {
    const link = page.locator("header.bar nav").getByRole("link", { name, exact: true });
    await link.waitFor();
    const b = (await link.boundingBox())!;
    out.push({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) });
  }
  return out;
}

async function toolbar(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  const [logo, search, ...slots] = await toolbarBoxes(page);
  eq((await page.locator("header.bar .logo").innerText()).trim(), "burk", "logo");
  eq(await page.locator("header.bar .logo .sprite-jar").count(), 1, "the logo's jar");
  eq(search.width, 520, "search width");
  check(Math.abs(search.x + search.width / 2 - 720) <= 1, `search is not centered: ${search.x}`);
  check(logo.x + logo.width <= search.x, "the logo is left of the search");
  check(slots[0].x >= search.x + search.width, "the slots are right of the search");
  for (const s of slots) eq([s.width, s.height, s.y], [36, 36, slots[0].y], "slot");
  const gaps = slots.slice(1).map((s, i) => s.x - slots[i].x - slots[i].width);
  check(gaps.every((g) => g === gaps[0] && g >= 0 && g <= 16), `slots are not grouped: gaps ${gaps}`);
  const text = await page.locator("header.bar").innerText();
  check(!/\bfind\b|\//.test(text), `the toolbar says ${JSON.stringify(text)}`);
  eq(await page.locator("header.bar select, header.bar .keycap").count(), 0, "selects and keycaps");
  const icons: [string, string][] = [["magnifier", ".search"], ["coins", "nav"], ["zip_folder", "nav"], ["loot_bag", "nav"], ["gear", "nav"]];
  for (const [name, within] of icons) {
    const mask = await page.locator(`header.bar ${within} [data-icon="${name}"]`).evaluate((e) => {
      const s = getComputedStyle(e);
      return s.maskImage || s.webkitMaskImage;
    });
    check(mask.includes(`/sprites/${name}.svg`), `${name}'s mask is ${mask}`);
    const res = await fetch(`${url}/sprites/${name}.svg`);
    check(res.status === 200 && (await res.text()).includes("<svg"), `/sprites/${name}.svg: ${res.status}`);
  }
}

async function still(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await page.goto(url + "/");
  const first = await toolbarBoxes(page);
  for (const path of ["/?q=pickup&tag=collectible", "/packs", `/a/${gem}`, "/export", "/bag", "/shortlists"]) {
    await page.goto(url + path);
    eq(await toolbarBoxes(page), first, `toolbar on ${path}`);
  }
}

async function nav(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  const slot = (name: string) => page.locator("header.bar nav").getByRole("link", { name, exact: true });
  await slot("packs").click();
  await page.waitForSelector(".pack-row");
  eq(new URL(page.url()).pathname, "/packs", "packs slot");
  await slot("assets").click();
  await page.waitForSelector(".tile[data-id]");
  eq(new URL(page.url()).pathname, "/", "assets slot");
  eq(await slot("settings").getAttribute("href"), "/settings", "settings slot");
  await slot("bag").click();
  await page.waitForFunction(() => location.pathname === "/bag");
}

async function badge(page: Page, url: string): Promise<void> {
  const res = await fetch(`${url}/api/search?q=cell&limit=150`);
  const ids = ((await res.json()) as { hits: { id: string }[] }).hits.map((h) => h.id);
  await page.goto(url + "/");
  const read = async (n: number) => {
    await page.evaluate((s) => sessionStorage.setItem("burk.selection", s), JSON.stringify(ids.slice(0, n)));
    await page.reload();
    await page.waitForSelector(".tile[data-id]");
    const n_ = page.locator('header.bar [data-counter="bag"] .counter-n');
    return {
      text: ((await n_.textContent()) ?? "").trim(),
      slot: await boxOf(page, 'header.bar [data-counter="bag"]'),
      icon: await boxOf(page, 'header.bar [data-counter="bag"] [data-icon]'),
    };
  };
  const few = await read(5);
  const many = await read(150);
  eq([few.text, many.text], ["5", "99+"], "badge");
  eq([many.slot, many.icon], [few.slot, few.icon], "the slot and icon under a capped badge");
}

async function scope(page: Page, url: string): Promise<void> {
  await page.goto(url + "/?q=pickup");
  const group = page.locator("header.bar .search").getByRole("group", { name: "scope" });
  const pressed = async () => group.getByRole("button").evaluateAll((els) => els.map((e) => `${e.textContent?.trim()} ${e.getAttribute("aria-pressed")}`));
  await group.waitFor();
  for (const [on, off] of [["this view", "all"], ["all", "this view"]]) {
    await group.getByRole("button", { name: on, exact: true }).click();
    eq((await pressed()).sort(), [`${off} false`, `${on} true`].sort(), `after ${on}`);
  }
}

async function tokens(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=pickup&tag=collectible&pack=${encodeURIComponent(PACK_KEY)}`);
  const pack = page.locator('header.bar .search button[data-token="pack"]');
  const tag = page.locator('header.bar .search button[data-token="tag"]');
  await pack.waitFor();
  check(/pickup.*×/s.test((await pack.textContent()) ?? "") || (await pack.locator("[data-icon], .icon").count()) > 0, "pack token: its name and a remove glyph");
  eq(await tag.getAttribute("data-tag"), "collectible", "tag token");
  await pack.click();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("pack"));
  const params = new URL(page.url()).searchParams;
  eq([params.get("q"), params.get("tag"), await pack.count()], ["pickup", "collectible", 0], "after removing the pack");
  await tag.click();
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("tag"));
  eq(await tag.count(), 0, "after removing the tag");
}

// bare says the view has no keys panel, keycap or middot.
async function bare(page: Page, where: string, middots: boolean): Promise<void> {
  eq(await page.locator(".keycap, section.keys, .keys .key").count(), 0, `${where}: keys panel and keycaps`);
  if (middots) check(!(await page.locator("body").innerText()).includes("·"), `${where}: a middot`);
}

async function clickOnly(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await pick(page, url, "pickup", gem);
  await bare(page, "assets", true);
  await button(page, "expand").click();
  await page.waitForSelector(`section.asset[data-id="${gem}"]`);
  await bare(page, "expanded", true);
  await page.goto(url + "/packs");
  await page.locator(".pack-row", { hasText: "pickup" }).click();
  await page.waitForSelector(`${zone("sidebar")} section.pack-chosen`);
  await bare(page, "packs", true);
  await page.evaluate((s) => sessionStorage.setItem("burk.selection", s), JSON.stringify([gem]));
  await page.goto(url + "/export");
  await page.waitForSelector(`${zone("inventory")} .tray-item[data-id]`);
  await bare(page, "selected", true);
  await page.goto(url + "/shortlists");
  await page.getByRole("heading", { name: "picks" }).waitFor();
  await bare(page, "to review", true);
}

await run({ geometry, toolbar, still, nav, badge, scope, tokens, clickOnly });
