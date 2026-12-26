import type { Page } from "playwright-core";
import { button, check, eq, hitID, pick, run, zone } from "./inventory_page";

const sidebar = zone("sidebar");
const inventory = zone("inventory");
const tabNames = ["all", "image", "audio", "video", "model", "animation", "font", "other"];

function tab(page: Page, name: string) {
  return page.locator(`${zone("tabs")} [role="tab"][data-kind="${name}"]`);
}

async function counts(page: Page): Promise<void> {
  const tabs = page.locator(`${zone("tabs")} [role="tab"]`);
  eq(await tabs.locator(".tab-label").allTextContents(), tabNames, "tab order");
  eq(await tabs.locator(".tab-count").allTextContents(), ["13", "1", "1", "3", "1", "1", "1", "5"], "sibling counts");
}

async function tabs(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=categories`);
  await page.waitForSelector(".tile");
  await counts(page);
  for (const [name, path] of [["model", "still.obj"], ["animation", "motion.glb"], ["video", "preview.webm"], ["other", "scene.unitypackage"]]) {
    const id = await hitID(url, "categories", path);
    await tab(page, name).click();
    await page.waitForSelector(`${zone("tabs")} [data-kind="${name}"][aria-selected="true"]`);
    await page.waitForSelector(`.tile[data-id="${id}"]`);
    await page.waitForFunction((total) => document.querySelector(".count")?.textContent === total, ({ model: "1 found", animation: "1 found", video: "3 found", other: "5 found" } as Record<string, string>)[name]);
    await counts(page);
  }
}

async function projects(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=categories&kind=other`);
  const project = page.locator('.tag-strip .tag-chip[data-tag="project"]');
  const archive = page.locator('.tag-strip .tag-chip[data-tag="archive"]');
  await project.waitFor();
  eq(await project.locator(".tag-chip-count").textContent(), "2", "project count");
  eq(await archive.locator(".tag-chip-count").textContent(), "3", "archive count");
  await project.click();
  await page.waitForSelector('header.bar [data-token="tag"][data-tag="project"]');
  await page.waitForFunction(() => document.querySelector(".count")?.textContent === "2 found");
  const blend = await hitID(url, "categories", "scene.BLEND");
  const unity = await hitID(url, "categories", "scene.unitypackage");
  await page.waitForSelector(`.tile[data-id="${blend}"]`);
  await page.waitForSelector(`.tile[data-id="${unity}"]`);
  await archive.click();
  await page.waitForSelector('header.bar [data-token="tag"][data-tag="archive"]');
  await page.waitForFunction(() => document.querySelector(".count")?.textContent === "1 found");
  await page.waitForSelector(`.tile[data-id="${unity}"]`);
  eq(await page.locator(".tile").count(), 1, "archive + project intersection");
}

async function video(page: Page, url: string): Promise<void> {
  const id = await hitID(url, "categories", "preview.webm");
  await pick(page, url, "preview", id);
  const small = page.locator(`${sidebar} .viewer.frame.video video`);
  await small.waitFor();
  eq(await small.getAttribute("src"), `/raw/${id}`, "raw source");
  eq(await small.getAttribute("preload"), "metadata", "preload");
  check(await small.getAttribute("playsinline") !== null, "playsinline missing");
  check(await small.getAttribute("controls") === null, "native controls present");
  await page.waitForFunction(() => {
    const v = document.querySelector<HTMLVideoElement>("aside .viewer.video video");
    return v !== null && v.readyState >= 1 && v.duration > 0;
  });
  const toolbar = page.locator(`${sidebar} [data-part="toolbar"]`);
  const time = toolbar.locator(".time");
  await time.filter({ hasText: "0:04" }).waitFor();
  const loop = toolbar.getByRole("button", { name: "loop", exact: true });
  const wasLooping = await small.evaluate((v: HTMLVideoElement) => v.loop);
  await loop.click();
  eq(await small.evaluate((v: HTMLVideoElement) => v.loop), !wasLooping, "loop changes video");
  eq(await loop.getAttribute("aria-pressed"), String(!wasLooping), "loop pressed");
  await button(page, "play").click();
  await page.waitForFunction(() => {
    const v = document.querySelector<HTMLVideoElement>("aside .viewer.video video");
    return v !== null && !v.paused && v.currentTime > 0;
  });
  await button(page, "pause").click();
  check(await small.evaluate((v: HTMLVideoElement) => v.paused), "pause stops video");
  await button(page, "play").click();
  const previous = await small.elementHandle();
  check(previous !== null, "sidebar video missing before expand");
  await button(page, "expand").click();
  const expanded = page.locator(`${inventory} .viewer.frame.video video`);
  await expanded.waitFor();
  eq(await previous!.evaluate((v: HTMLVideoElement) => v.paused), true, "expanding pauses sidebar video");
  await page.waitForFunction(() => {
    const v = document.querySelector<HTMLVideoElement>('[data-zone="inventory"] .viewer.video video');
    return v !== null && v.readyState >= 1;
  });
  await button(page, "play").click();
  await page.waitForFunction(() => {
    const v = document.querySelector<HTMLVideoElement>('[data-zone="inventory"] .viewer.video video');
    return v !== null && !v.paused && v.currentTime > 0;
  });
  const playing = await expanded.elementHandle();
  check(playing !== null, "expanded video missing before leaving");
  await page.getByRole("link", { name: "packs", exact: true }).click();
  await page.waitForURL("**/packs");
  eq(await playing!.evaluate((v: HTMLVideoElement) => v.paused), true, "leaving pauses expanded video");
}

await run({ tabs, projects, video });
