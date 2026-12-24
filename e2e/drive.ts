// drive.ts: opens the app in the file's shared chromium headless shell
// (browser.ts) through playwright-core, locked by bun.lock (decisions/0028),
// runs the searches given, and prints one json report on stdout.
// search.test.ts runs it with bun run.
//
//	BURK_BROWSER=<websocket> BURK_E2E_SHOTS=<dir> bun run e2e/drive.ts <url> [<words>...]
//
// after each search it waits for /api/search's answer and for the grid to
// show its hits: one .tile[data-id] each (the searches are small enough to
// fit the view), and a .count naming the total.
import { chromium } from "playwright-core";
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
const browser = await chromium.connect(process.env.BURK_BROWSER!);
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
