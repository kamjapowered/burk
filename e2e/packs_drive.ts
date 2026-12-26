// packs_drive.ts: the packs view (decisions/0033 §7). packs.test.ts runs it;
// the page is inventory_page.ts's, and in it:
//
//	[data-zone=tabs] [role=tab][data-tab=all|unconfirmed|unreadable] .tab-count
//	.pack-row[data-key]          .selected once clicked
//	  .pack-thumb[data-thumb=mosaic|model|audio|broken]
//	  .pack-name .pack-count .pack-size .pack-status, .pack-error
//	section.pack-chosen[data-key] 4 .pack-sample, h2, .tag[data-tag], add tags,
//	  button[aria-label="licence file"], input[aria-label="licence label"],
//	  confirm; confirmed: a.licence-file and the label; open pack
import type { Page } from "playwright-core";
import { boxOf, button, check, eq, run, zone } from "./inventory_page";

interface Listed { key: string; name: string; assets: number; size: number; error?: string; licence: { label?: string } | null }

const packs = async (url: string) => (await (await fetch(`${url}/api/packs`)).json()) as Listed[];
const row = (page: Page, key: string) => page.locator(`.pack-row[data-key="${key}"]`);
const tab = (page: Page, name: string) => page.locator(`${zone("tabs")} [role="tab"][data-tab="${name}"]`);
const side = `${zone("sidebar")} section.pack-chosen`;
const keys = (page: Page) => page.locator(`${zone("inventory")} .pack-row`).evaluateAll((els) => els.map((e) => e.getAttribute("data-key")!).sort());
const tabCount = async (page: Page, name: string) => Number(((await tab(page, name).locator(".tab-count").textContent()) ?? "").replace(/,/g, ""));

async function load(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/packs`);
  await page.waitForSelector(".pack-row");
}

async function tabs(page: Page, url: string): Promise<void> {
  const all = await packs(url);
  await load(page, url);
  eq(await keys(page), all.map((p) => p.key).sort(), "all");
  eq(await tabCount(page, "all"), all.length, "all's count");
  eq(await tabCount(page, "unreadable"), 1, "unreadable's count");
  await tab(page, "unreadable").click();
  eq(await keys(page), ["assets/broken.zip"], "unreadable");
  await tab(page, "unconfirmed").click();
  const got = await keys(page);
  eq(await tabCount(page, "unconfirmed"), got.length, "unconfirmed's count");
  check(!got.includes("assets/pickup.zip"), "a confirmed pack is listed as unconfirmed");
  for (const p of all.filter((p) => p.licence === null && p.error === undefined)) check(got.includes(p.key), `${p.key} is not listed as unconfirmed`);
  await tab(page, "all").click();
  eq((await keys(page)).length, all.length, "all again");
}

async function rows(page: Page, url: string): Promise<void> {
  const all = await packs(url);
  await load(page, url);
  const heights = new Set<number>();
  for (const p of all) {
    const r = `.pack-row[data-key="${p.key}"]`;
    await row(page, p.key).scrollIntoViewIfNeeded();
    const thumb = await boxOf(page, `${r} .pack-thumb`);
    eq([thumb.width, thumb.height], [40, 40], `${p.key}: thumb`);
    eq((await row(page, p.key).locator(".pack-name").textContent())?.trim(), p.name, `${p.key}: name`);
    eq(await row(page, p.key).locator(".pack-status").count(), 1, `${p.key}: one status mark`);
    eq(await row(page, p.key).locator(".sprite-jar").count(), 0, `${p.key}: the jar`);
    if (p.error !== undefined) {
      eq((await row(page, p.key).locator(".pack-error").textContent())?.trim(), p.error, `${p.key}: error`);
      continue;
    }
    eq(await row(page, p.key).locator(".pack-error").count(), 0, `${p.key}: error line`);
    heights.add((await boxOf(page, r)).height);
    const count = (await row(page, p.key).locator(".pack-count").textContent()) ?? "";
    check(count.replace(/,/g, "").includes(String(p.assets)), `${p.key}: count ${count}`);
    check(/^\s*[\d.]+ (B|KB|MB|GB)\s*$/.test((await row(page, p.key).locator(".pack-size").textContent()) ?? ""), `${p.key}: size`);
    for (const cell of [".pack-count", ".pack-size"]) {
      const boxed = await row(page, p.key).locator(cell).evaluate((e) => {
        const s = getComputedStyle(e);
        return s.borderTopWidth !== "0px" || s.backgroundColor !== "rgba(0, 0, 0, 0)" || e.querySelector(".mark") !== null;
      });
      check(!boxed, `${p.key}: ${cell} is boxed`);
    }
    const left = await boxOf(page, `${r} .pack-name`);
    const right = await boxOf(page, `${r} .pack-size`);
    check(Math.abs(left.y + left.height / 2 - right.y - right.height / 2) <= 3 && right.x > left.x + left.width, `${p.key}: not one line`);
  }
  eq(heights.size, 1, "healthy rows' heights");
  check((await row(page, "assets/pickup.zip").locator(".pack-status").textContent())!.includes("CC0"), "confirmed status");
  for (const [key, kind] of [["assets/kenney.zip", "mosaic"], ["assets/sounds", "audio"], ["assets/models3d", "model"], ["assets/broken.zip", "broken"]]) {
    eq(await row(page, key).locator(".pack-thumb").getAttribute("data-thumb"), kind, `${key}: thumb kind`);
  }
  const imgs = row(page, "assets/kenney.zip").locator(".pack-thumb img");
  await row(page, "assets/kenney.zip").scrollIntoViewIfNeeded();
  eq(await imgs.count(), 4, "a 2×2 mosaic");
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".pack-thumb img")].every((i) => i.complete && i.naturalWidth > 0));
}

async function sidebar(page: Page, url: string): Promise<void> {
  await load(page, url);
  await row(page, "assets/pickup.zip").click();
  await page.waitForSelector(`${side}[data-key="assets/pickup.zip"]`);
  await page.waitForSelector(`.pack-row.selected[data-key="assets/pickup.zip"]`);
  eq(await page.locator(`${side} .pack-sample`).count(), 4, "samples");
  await page.waitForFunction((s) => document.querySelectorAll(`${s} .pack-sample img`).length > 0, side);
  eq((await page.locator(`${side} h2`).textContent())?.trim(), "pickup", "name");
  await page.waitForSelector(`${side} .tag[data-tag="loot"]`);
  await button(page, "add tags").click();
  await page.locator(`${side} input.tag-input`).fill("cozy");
  const put = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/tags"));
  await page.locator(`${side} input.tag-input`).press("Enter");
  eq((await put).postDataJSON(), { words: ["cozy"] }, "PUT");
  await page.waitForSelector(`${side} .tag[data-tag="cozy"]`);
  await button(page, "remove cozy").click();
  await page.locator(`${side} .tag[data-tag="cozy"]`).waitFor({ state: "detached" });
  await page.locator(`${side} a.licence-file`, { hasText: "License.txt" }).waitFor();
  check((await page.locator(side).innerText()).includes("CC0"), "the label");
  eq(await page.locator(`${side} :is(dt, input[type=radio], .nested, .pack-status, .pack-count, .pack-size)`).count(), 0, "duplicates and labels");
  check(!/unconfirmed|unreadable/.test(await page.locator(side).innerText()), "the row's status again");
}

async function confirm(page: Page, url: string): Promise<void> {
  await load(page, url);
  const before = await tabCount(page, "unconfirmed");
  await row(page, "assets/meadow.zip").click();
  const file = page.locator(`${side} button[aria-label="licence file"]`);
  await file.waitFor();
  await file.click();
  check((await page.getByRole("option").allTextContents()).map((o) => o.trim()).includes("terms.pdf"), "candidates");
  await page.getByRole("option", { name: "terms.pdf", exact: true }).click();
  await page.locator(`${side} input[aria-label="licence label"]`).fill("CC-BY 4.0");
  const sent = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/licence"));
  await button(page, "confirm").click();
  eq((await sent).postDataJSON(), { file: "terms.pdf", label: "CC-BY 4.0" }, "PUT");
  await page.locator(`${side} a.licence-file`, { hasText: "terms.pdf" }).waitFor();
  await row(page, "assets/meadow.zip").locator(".pack-status", { hasText: "CC-BY 4.0" }).waitFor();
  eq(await tabCount(page, "unconfirmed"), before - 1, "unconfirmed's count");
  eq((await packs(url)).find((p) => p.key === "assets/meadow.zip")!.licence!.label, "CC-BY 4.0", "stored");
}

async function open(page: Page, url: string): Promise<void> {
  const key = "assets/pickup.zip";
  for (const act of ["button", "double click"]) {
    await load(page, url);
    if (act === "button") {
      await row(page, key).click();
      await page.locator(side).getByRole("button", { name: "open pack" }).or(page.locator(side).getByRole("link", { name: "open pack" })).click();
    } else await row(page, key).dblclick();
    await page.waitForFunction((k) => location.pathname === "/" && new URLSearchParams(location.search).get("pack") === k, key);
    await page.locator('header.bar .search button[data-token="pack"]', { hasText: "pickup" }).waitFor();
    await page.waitForFunction(() => /(^|\D)10 assets/.test(document.querySelector(".count")?.textContent ?? ""));
  }
}

await run({ tabs, rows, sidebar, confirm, open });
