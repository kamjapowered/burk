// asset_step_keep_drive.ts: a step keeps the asset page it leaves on screen
// until the next one is read (asset_step.ts): no blank screen while → is
// held. steered in the chromium headless shell through playwright-core,
// pinned in the import (decisions/0009); prints one json report on stdout.
// asset_step_keep.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/asset_step_keep_drive.ts <url> keep
//
// keep: /?q=cell, the first slot opened, then → 10 times, each waited for,
// a MutationObserver counting the moments main held no section.asset.
import { chromium } from "playwright-core@1.56.1";
import { viewport, watch } from "./asset_page";

// Kept is the keep scenario's report.
export interface Kept {
  steps: number; // the → presses that reached the next asset's page
  blanks: number; // the mutations after which main held no section.asset
  ended: string; // the data-id shown at the end
  want: string; // the 11th hit's id
}

export interface Report {
  errors: string[];
  failure: string;
  result: Kept | null;
}

const [url] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const page = await (await browser.newContext({ viewport })).newPage();
  page.setDefaultTimeout(10_000);
  watch(page, report.errors);
  const res = await fetch(`${url}/api/search?q=cell&limit=11`);
  const ids = ((await res.json()) as { hits: { id: string }[] }).hits.map((h) => h.id);
  await page.goto(url + "/?q=cell");
  await page.locator(`.tile[data-id="${ids[0]}"]`).click();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${ids[0]}"] dl.facts dd`);
  await page.evaluate(() => {
    const w = window as unknown as { blanks: number };
    w.blanks = 0;
    new MutationObserver(() => {
      if (document.querySelector("main > section.asset") === null) w.blanks++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  let steps = 0;
  for (let i = 1; i <= 10; i++) {
    await page.keyboard.press("ArrowRight");
    const came = await page.waitForSelector(`section.asset[data-id="${ids[i]}"] dl.facts dd`, { timeout: 3_000 }).then(() => true, () => false);
    if (!came) break;
    steps++;
  }
  const blanks = await page.evaluate(() => (window as unknown as { blanks: number }).blanks);
  const ended = await page.evaluate(() => document.querySelector("section.asset")?.getAttribute("data-id") ?? "");
  report.result = { steps, blanks, ended, want: ids[10] };
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
