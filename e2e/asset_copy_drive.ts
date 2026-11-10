// asset_copy_drive.ts: the asset page copies its id and its burk export
// line for an agent (decisions/0007: on localhost the clipboard is a secure
// context's), in the chromium headless shell through playwright-core,
// pinned in the import (decisions/0009), the clipboard granted, one page
// through the scenario. prints one json report on stdout;
// asset_side.test.ts runs it with bun run. the page is asset_page.ts's;
// the copy controls sit in section.asset-pack after dl.facts:
//
//	button.copy-id.button.frame.pressable      "copy id"
//	button.copy-export.button.frame.pressable  "copy export"; none on a file
//	                                           not indexed, as put in bag
//
// each reads "copied" once its text is on the clipboard, then its own
// words again.
//
//	BURK_CHROME=<binary> bun run e2e/asset_copy_drive.ts <url>
//
// on gen's root: the gem's page with no game chosen (copy id, copy
// export), then with burk.game demo (copy export), sounds' rain.wav's and
// pickup_sfx.flp's (kind other) pages, and pickup_extra.unitypackage's.
import { chromium, type Page } from "playwright-core@1.56.1";
import { idOf, openAsset, viewport, watch } from "./asset_page";

// Control is a copy button as shown.
export interface Control {
  text: string;
  pressable: boolean; // .button.frame.pressable
  afterFacts: boolean; // inside section.asset-pack, after its dl.facts
}

// Copied is a press of a copy button: its text once pressed, the clipboard
// then, and its text a while after.
export interface Copied {
  pressed: string;
  clipboard: string;
  later: string;
}

export interface Copy {
  ids: { gem: string; wav: string; flp: string; pkg: string };
  idControl: Control | null; // the gem's button.copy-id
  exportControl: Control | null; // the gem's button.copy-export
  id: Copied | null; // copy id on the gem
  noGame: Copied | null; // copy export on the gem, no game chosen
  demo: Copied | null; // copy export on the gem, burk.game demo
  wav: Copied | null; // copy export on rain.wav, demo
  flp: Copied | null; // copy export on pickup_sfx.flp, demo
  pkgId: Control | null; // pickup_extra.unitypackage's button.copy-id
  pkgExport: Control | null; // and its button.copy-export
}

export interface Report {
  errors: string[];
  failure: string;
  result: Copy | null;
}

const [url] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

async function control(page: Page, cls: string): Promise<Control | null> {
  return page.evaluate((cls) => {
    const b = document.querySelector(`section.asset aside.side button.${cls}`);
    if (b === null) return null;
    const pack = b.closest("section.asset-pack");
    const facts = pack?.querySelector("dl.facts") ?? null;
    return {
      text: (b.textContent ?? "").trim(),
      pressable: ["button", "frame", "pressable"].every((c) => b.classList.contains(c)),
      afterFacts: facts !== null && (facts.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    };
  }, cls);
}

// press clicks the copy button cls, and reads what it says and what the
// clipboard holds once it says copied, then its text a while after.
async function press(page: Page, cls: string): Promise<Copied | null> {
  const b = page.locator(`section.asset aside.side button.${cls}`);
  if ((await b.count()) === 0) return null;
  await page.evaluate(() => navigator.clipboard.writeText(""));
  const before = ((await b.textContent()) ?? "").trim();
  await b.click();
  await page.waitForFunction((cls) => (document.querySelector(`button.${cls}`)?.textContent ?? "").trim() === "copied", cls, { timeout: 2_000 }).catch(() => undefined);
  const pressed = ((await b.textContent()) ?? "").trim();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  await page.waitForFunction(([cls, before]) => (document.querySelector(`button.${cls}`)?.textContent ?? "").trim() === before, [cls, before], { timeout: 4_000 }).catch(() => undefined);
  const later = ((await b.textContent()) ?? "").trim();
  return { pressed, clipboard, later };
}

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const ids = {
    gem: await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"),
    wav: await idOf(url, "rain", "assets/sounds", "rain.wav"),
    flp: await idOf(url, "pickup_sfx", "assets/pickup.zip", "Audio/pickup_sfx.flp"),
    pkg: await idOf(url, "pickup_extra", "assets/pickup.zip", "pickup_extra.unitypackage"),
  };
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: url });
  const page = await context.newPage();
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);

  await page.goto(url + "/");
  await page.evaluate(() => sessionStorage.removeItem("burk.game"));
  await openAsset(page, url, ids.gem);
  const idControl = await control(page, "copy-id");
  const exportControl = await control(page, "copy-export");
  const id = await press(page, "copy-id");
  const noGame = await press(page, "copy-export");

  await page.evaluate(() => sessionStorage.setItem("burk.game", "demo"));
  await openAsset(page, url, ids.gem);
  const demo = await press(page, "copy-export");
  await openAsset(page, url, ids.wav);
  const wav = await press(page, "copy-export");
  await openAsset(page, url, ids.flp);
  const flp = await press(page, "copy-export");

  await openAsset(page, url, ids.pkg);
  const pkgId = await control(page, "copy-id");
  const pkgExport = await control(page, "copy-export");

  report.result = { ids, idControl, exportControl, id, noGame, demo, wav, flp, pkgId, pkgExport };
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
