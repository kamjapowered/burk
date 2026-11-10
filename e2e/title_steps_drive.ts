// title_steps_drive.ts: the page title as the history and the asset steps
// move, in the chromium headless shell through playwright-core, pinned in
// the import (decisions/0009), one page through the scenario; prints one
// json report on stdout. title_steps.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/title_steps_drive.ts <url>
//
// on gen's root: /?q=pickup, its first tile opened by a double click, → and
// ← on it, escape back, then /export, back and forward.
import { chromium, type Page } from "playwright-core@1.56.1";
import { viewport, watch } from "./asset_page";

// Stepped is each title, with the asset page's own heading beside it.
export interface Stepped {
  first: { title: string; name: string }; // the first tile's page
  right: { title: string; name: string }; // after →
  left: { title: string; name: string }; // after ←
  escaped: string; // escape back to the grid
  exported: string; // /export
  back: string; // the browser's back
  forward: string; // and forward
}

export interface Report {
  errors: string[];
  failure: string;
  result: Stepped | null;
}

const [url] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

// named waits for the asset page of a heading other than not, then reads
// its heading and, once it matches, the title.
async function named(page: Page, not: string): Promise<{ title: string; name: string }> {
  await page.waitForFunction((n) => {
    const t = document.querySelector("section.asset .heading h2")?.textContent ?? "";
    return t !== "" && t !== n && document.title === `${t} · burk`;
  }, not, { timeout: 3_000 }).catch(() => undefined);
  return { title: await page.title(), name: ((await page.textContent("section.asset .heading h2")) ?? "").trim() };
}

async function titled(page: Page, want: string): Promise<string> {
  await page.waitForFunction((w) => document.title === w, want, { timeout: 3_000 }).catch(() => undefined);
  return page.title();
}

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);
  await page.goto(url + "/?q=pickup");
  await page.locator(".tile[data-id]").first().dblclick();
  const first = await named(page, "");
  await page.keyboard.press("ArrowRight");
  const right = await named(page, first.name);
  await page.keyboard.press("ArrowLeft");
  const left = await named(page, right.name);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".tile[data-id]");
  const escaped = await titled(page, "pickup · burk");
  await page.goto(url + "/export");
  await page.waitForSelector("section.tray");
  const exported = await titled(page, "export · burk");
  await page.goBack();
  const back = await titled(page, "pickup · burk");
  await page.goForward();
  const forward = await titled(page, "export · burk");
  report.result = { first, right, left, escaped, exported, back, forward };
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
