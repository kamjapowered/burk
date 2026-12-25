// title_drive.ts: the page title each screen sets, in the chromium headless
// shell through playwright-core, locked by bun.lock (decisions/0028), on
// one page through every screen, and prints one json report on stdout.
// search.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> bun run e2e/title_drive.ts <url>
//
// on gen's root, pickup_gem_blue.png tagged ui (search.test.ts tags it):
// /, find typed "pickup", /?tag=ui, /?q=pickup&tag=ui, /?q=pickup and its
// gem picked and expanded, collapsed back to the grid, then /export.
import { chromium, type Page } from "playwright-core";
import { idOf, viewport, watch } from "./asset_page";
import { followed, retype } from "./find_page";

// Titled is each screen's document.title, in the order the drive went.
export interface Titled {
  gem: string; // the gem's id
  every: string; // /
  typed: string; // after "pickup" typed into find
  tag: string; // /?tag=ui
  wordsAndTag: string; // /?q=pickup&tag=ui
  asset: string; // the gem's page, opened from /?q=pickup
  back: string; // collapsed back to the grid
  exportScreen: string; // /export
}

export interface Report {
  errors: string[];
  failure: string;
  result: Titled | null;
}

const [url] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

// titled waits a while for the title to read want and returns it as it is
// then, so a wrong title fails on the test's assertion, not a timeout.
async function titled(page: Page, want: string): Promise<string> {
  await page.waitForFunction((w) => document.title === w, want, { timeout: 3_000 }).catch(() => undefined);
  return page.title();
}

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);

  await page.goto(url + "/");
  await page.waitForSelector(".tile[data-id]");
  const every = await titled(page, "every asset · burk");

  await retype(page, "pickup");
  await followed(page, "pickup");
  const typed = await titled(page, "pickup · burk");

  await page.goto(url + "/?tag=ui");
  await page.waitForSelector(".tile[data-id]");
  const tag = await titled(page, "tag ui · burk");

  await page.goto(url + "/?q=pickup&tag=ui");
  await page.waitForSelector(".tile[data-id]");
  const wordsAndTag = await titled(page, "pickup · burk");

  await page.goto(url + "/?q=pickup");
  await page.locator(`.tile[data-id="${gem}"]`).click();
  await page.getByRole("button", { name: "expand", exact: true }).click();
  await page.waitForSelector(`section.asset[data-id="${gem}"]`);
  const asset = await titled(page, "pickup_gem_blue.png · burk");

  await page.getByRole("button", { name: "collapse", exact: true }).click();
  await page.waitForSelector(".tile[data-id]");
  const back = await titled(page, "pickup · burk");

  await page.goto(url + "/export");
  await page.waitForSelector('[data-zone="sidebar"]');
  const exportScreen = await titled(page, "export · burk");

  report.result = { gem, every, typed, tag, wordsAndTag, asset, back, exportScreen };
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
