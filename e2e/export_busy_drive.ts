// export_busy_drive.ts: the export screen while an export is out, in the
// chromium headless shell through playwright-core (decisions/0009). the
// export's POST is held back for a while; meanwhile a folder is changed.
// prints one json report on stdout; export_busy.test.ts runs it.
//
//	BURK_CHROME=<binary> bun run e2e/export_busy_drive.ts <url> <game>
//
// on gen's root: pickup.zip's pickup_heart.png and pickup_gem_blue.png in
// the bag, into the folder items of <game>, which the test made empty.
import { chromium } from "playwright-core@1.56.1";
import { idOf, viewport, watch } from "./asset_page";
import { folderOf, lineIs } from "./export_page";

// Busy is what the drive saw.
export interface Busy {
  disabledWhileOut: boolean; // export disabled once the folder changed, the export still out
  line: string; // the plan's line once the export answered
  posts: number; // POST /api/export requests that were no dry run
}

export interface Report {
  errors: string[];
  failure: string;
  result: Busy | null;
}

const [url, game] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const heart = await idOf(url, "pickup_heart", "assets/pickup.zip", "Sprites/pickup_heart.png");
  const gem = await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png");
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);
  let posts = 0;
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/export", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { dry_run?: boolean };
    if (body.dry_run !== true) {
      posts++;
      await held;
    }
    await route.continue();
  });
  await page.goto(url + "/");
  await page.evaluate(([game, heart, gem]) => {
    sessionStorage.setItem("burk.selection", JSON.stringify([heart, gem]));
    sessionStorage.setItem("burk.folders", JSON.stringify({ [heart]: "items", [gem]: "items" }));
    sessionStorage.setItem("burk.game", game);
  }, [game, heart, gem]);
  await page.goto(url + "/export");
  const run = page.locator("section.tray button.export-run");
  await page.waitForFunction(() => {
    const b = document.querySelector("section.tray button.export-run");
    return b instanceof HTMLButtonElement && !b.disabled;
  });
  await run.click();
  await folderOf(page, gem, "gems");
  // a dry run, were one asked now, answers well within this.
  await page.waitForTimeout(500);
  const disabledWhileOut = await run.isDisabled();
  release();
  await lineIs(page, `exported 2 files into ${game}, listed in assets/burk.json.`);
  const line = ((await page.locator("section.tray .tray-message").textContent()) ?? "").trim();
  report.result = { disabledWhileOut, line, posts };
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
