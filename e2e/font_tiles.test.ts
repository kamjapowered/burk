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

test("font tiles load their own faces, share them with the viewer, and invalid tiles stay quiet", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const requests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/raw/")) requests.push(request.url()); });
  await page.goto(`${served.url}/?q=blocky`);
  const tile = page.locator('.tile[data-kind="font"]');
  await tile.waitFor();
  const id = (await tile.getAttribute("data-id"))!;
  await page.waitForFunction((id) => document.querySelector<HTMLElement>('.face-font')?.style.fontFamily.includes(`burk-${id}`), id);
  expect(await page.evaluate((id) => document.fonts.check(`28px "burk-${id}"`), id)).toBe(true);
  for (const scheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `/tmp/burk-m27.2/${scheme}.png` });
  }
  await tile.click();
  await page.locator(".viewer.font .font-sample").first().waitFor();
  expect(requests.filter((url) => url.endsWith(`/raw/${id}`))).toHaveLength(1);
  await page.goto(`${served.url}/shortlists`);
  const review = page.locator('.tile[data-kind="font"]');
  await review.waitFor();
  const reviewID = (await review.getAttribute("data-id"))!;
  await page.waitForFunction((id) => document.querySelector<HTMLElement>('.face-font')?.style.fontFamily.includes(`burk-${id}`), reviewID);
  expect(await page.evaluate((id) => document.fonts.check(`28px "burk-${id}"`), reviewID)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/burk-m27.2/mobile.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${served.url}/?q=cell&kind=font`);
  await page.locator('.tile[data-kind="font"]').first().waitFor();
  await page.waitForTimeout(1000);
  expect(await page.locator('.face-font[style*="font-family"]').count()).toBe(0);
  expect(await page.locator('[role="alert"]').count()).toBe(0);
  await page.locator('.tile[data-kind="font"]').first().click();
  await page.getByRole("alert").filter({ hasText: "the font did not load:" }).waitFor();
  await page.close();
}, 60_000);
