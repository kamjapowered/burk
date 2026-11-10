// drive.ts: opens the app in the chromium headless shell through
// playwright-core, pinned in the import (decisions/0009), runs the searches
// given, and prints one json report on stdout. search.test.ts runs it with
// bun run: bun run installs a pinned import into bun's global cache when no
// node_modules exists, bun test does not (bun 1.4.3, 2026-11-09).
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/drive.ts <url> [<words>...]
//
// after each search it waits for /api/search's answer and for the grid to
// show its hits: one .tile[data-id] each (the searches are small enough to
// fit the view), and a .count naming the total.
import { chromium } from "playwright-core@1.56.1";
import { join } from "node:path";

export interface Step {
  words: string;
  total: number; // what /api/search answered
  items: string[]; // the text of each .tile[data-id], in order
  count: string; // the text of .count
}

export interface Report {
  title: string;
  searchBar: boolean; // an input[type=search] is visible
  steps: Step[];
  errors: string[]; // script errors and console errors, a csp violation included
  failure: string; // why the drive stopped early; "" when it did not
}

const [url, ...searches] = process.argv.slice(2);
const report: Report = { title: "", searchBar: false, steps: [], errors: [], failure: "" };
const shots = process.env.BURK_E2E_SHOTS ?? "";
const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") report.errors.push(`console: ${m.text()}`);
  });
  await page.goto(url + "/");
  report.title = await page.title();
  const bar = page.locator('input[type="search"]');
  report.searchBar = await bar.isVisible();
  if (shots !== "") await page.screenshot({ path: join(shots, "loaded.png") });
  for (const [i, words] of searches.entries()) {
    // the start screen asks /api/search too, with no words: only this search's answer counts.
    const answered = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/search" && new URL(r.url()).searchParams.get("q") === words,
      { timeout: 5_000 },
    );
    await bar.fill(words);
    await bar.press("Enter");
    const body = (await (await answered).json()) as { total: number; hits: unknown[] };
    await page.waitForFunction(
      ([n, total]) =>
        document.querySelectorAll(".tile[data-id]").length === n &&
        (document.querySelector(".count")?.textContent ?? "").includes(String(total)),
      [body.hits.length, body.total] as const,
      { timeout: 5_000 },
    );
    report.steps.push({
      words,
      total: body.total,
      items: await page.locator(".tile[data-id]").allTextContents(),
      count: (await page.locator(".count").textContent()) ?? "",
    });
    if (shots !== "") await page.screenshot({ path: join(shots, `search-${i}-${words}.png`) });
  }
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
