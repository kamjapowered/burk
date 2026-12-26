import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { chromium, type Browser } from "playwright-core";
import { serve, type Served } from "./harness";

let served: Served;
let browser: Browser;
beforeAll(async () => {
  served = await serve();
  const res = await fetch(`${served.url}/api/search?q=pickup_pixel`);
  const hits = (await res.json()) as { hits: { id: string; path: string }[] };
  const font = hits.hits.find((hit) => hit.path === "Fonts/pickup_pixel.ttf")!;
  served.cli(["shortlist", "create", "fonts", font.id]);
  browser = await chromium.launch({ executablePath: served.chrome, headless: true });
  mkdirSync("/tmp/burk-m27.2", { recursive: true });
}, 120_000);
afterAll(async () => { await browser?.close(); await served?.stop(); });

function fontLoaded(id: string): boolean {
  return [...document.fonts].some((f) => f.family.includes(`burk-${id}`) && f.status === "loaded");
}

test("font tiles load their own faces, share them with the viewer, and invalid tiles stay quiet", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const requests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/raw/")) requests.push(request.url()); });
  await page.goto(`${served.url}/?q=blocky`);
  const tile = page.locator('.tile[data-kind="font"]');
  await tile.waitFor();
  const id = (await tile.getAttribute("data-id"))!;
  await page.waitForFunction((id) => document.querySelector<HTMLElement>('.face-font')?.style.fontFamily.includes(`burk-${id}`), id);
  expect(await page.evaluate(fontLoaded, id)).toBe(true);
  for (const scheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `/tmp/burk-m27.2/${scheme}.png` });
  }
  await tile.click();
  await page.locator(".viewer.font .font-sample").first().waitFor();
  await page.getByRole("button", { name: "expand", exact: true }).click();
  await page.locator("section.asset .viewer.font .font-sample").first().waitFor();
  await page.getByRole("button", { name: "collapse", exact: true }).click();
  await page.locator(".viewer.font .font-sample").first().waitFor();
  await page.locator('header.bar nav').getByRole("link", { name: "bag", exact: true }).click();
  await page.locator(".tray-items").waitFor();
  expect(await page.evaluate(fontLoaded, id)).toBe(true);
  expect(requests.filter((url) => url.endsWith(`/raw/${id}`))).toHaveLength(1);
  await page.goto(`${served.url}/shortlists`);
  const review = page.locator('.tile[data-kind="font"]');
  await review.waitFor();
  const reviewID = (await review.getAttribute("data-id"))!;
  await page.waitForFunction((id) => document.querySelector<HTMLElement>('.face-font')?.style.fontFamily.includes(`burk-${id}`), reviewID);
  expect(await page.evaluate(fontLoaded, reviewID)).toBe(true);
  await page.goto(`${served.url}/?q=cell&kind=font`);
  const firstBroken = page.locator('.tile[data-kind="font"]').first();
  await firstBroken.waitFor();
  const brokenID = (await firstBroken.getAttribute("data-id"))!;
  const broken = page.locator(`.tile[data-id="${brokenID}"]`);
  await page.waitForFunction((id) => performance.getEntriesByType("resource").some((entry) => new URL(entry.name).pathname === `/raw/${id}`), brokenID);
  await page.locator(".grid").evaluate((grid) => { grid.scrollTop = grid.scrollHeight; });
  await broken.waitFor({ state: "detached" });
  await page.locator(".grid").evaluate((grid) => { grid.scrollTop = 0; });
  await broken.waitFor();
  await page.waitForTimeout(300);
  expect(requests.filter((url) => url.endsWith(`/raw/${brokenID}`))).toHaveLength(1);
  expect(await page.locator('.face-font[style*="font-family"]').count()).toBe(0);
  expect(await page.locator('[role="alert"]').count()).toBe(0);
  await page.locator('.tile[data-kind="font"]').first().click();
  await page.getByRole("alert").filter({ hasText: "the font did not load:" }).waitFor();
  await page.close();
}, 60_000);


test("selected bag font slots do not request font files", async () => {
  const res = await fetch(`${served.url}/api/search?q=pickup_pixel`);
  const hits = (await res.json()) as { hits: { id: string; path: string }[] };
  const id = hits.hits.find((hit) => hit.path === "Fonts/pickup_pixel.ttf")!.id;
  const page = await browser.newPage();
  const requests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname === `/raw/${id}`) requests.push(request.url()); });
  await page.goto(`${served.url}/?q=no-such-font`);
  await page.evaluate((id) => sessionStorage.setItem("burk.selection", JSON.stringify([id])), id);
  await page.goto(`${served.url}/bag`);
  await page.locator(`.tray-item[data-id="${id}"]`).waitFor();
  await page.waitForTimeout(500);
  expect(requests).toHaveLength(0);
  await page.close();
}, 60_000);
