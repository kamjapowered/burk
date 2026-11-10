// asset_leave_drive.ts: steers the asset page's sound as the page is left
// and as space is typed into its fields (decisions/0016), in the chromium
// headless shell through playwright-core, pinned in the import
// (decisions/0009), and prints one json report on stdout.
// asset_leave.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/asset_leave_drive.ts <url> <scenario>
//
// scenarios, on gen's root:
//
//	leave  kenney.zip's Audio/theme_long.wav (10 min, so it cannot end by
//	       itself), opened from the grid of /?q=theme_long, played, then
//	       left by escape; opened again, played, left by the browser's back
//	typed  a space typed into theme_long.wav's tag field, then into
//	       pickup_pixel.ttf's sample field
import { chromium, type Page } from "playwright-core@1.56.1";
import { idOf, viewport, watch } from "./asset_page";

// Left is the page's <audio> once the page is left: kept aside before.
export interface Left {
  path: string; // location.pathname after leaving
  playedBefore: number; // its currentTime when left
  paused: boolean;
  moved: number; // how far currentTime went in the 400 ms after leaving
}

export interface Leaving {
  escape: Left;
  back: Left;
}

// Typed is a field a space was typed into.
export interface Typed {
  value: string; // the field's value after the space
  playing: number; // <audio> elements in the document not paused
}

export interface Typing {
  tag: Typed;
  sample: Typed;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Leaving | Typing | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };

// openPlaying opens theme_long.wav from the grid and plays it a while; its
// <audio> is kept as window.burkLeft, to be read once the page is gone.
async function openPlaying(page: Page, id: string): Promise<void> {
  await page.goto(`${url}/?q=theme_long`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${id}"] .viewer.audio button.play`);
  await page.locator("section.asset .viewer.audio button.play").click();
  await page.waitForFunction(() => {
    const a = document.querySelector("section.asset .viewer audio") as HTMLAudioElement | null;
    if (a === null || a.currentTime <= 0.2) return false;
    Reflect.set(window, "burkLeft", a);
    return true;
  });
}

async function left(page: Page): Promise<Left> {
  await page.waitForFunction(() => location.pathname === "/");
  const at = () => page.evaluate(() => {
    const a = Reflect.get(window, "burkLeft") as HTMLAudioElement;
    return { time: a.currentTime, paused: a.paused };
  });
  const first = await at();
  await page.waitForTimeout(400);
  const then = await at();
  return { path: await page.evaluate(() => location.pathname), playedBefore: first.time, paused: then.paused, moved: then.time - first.time };
}

async function leave(page: Page): Promise<Leaving> {
  const id = await idOf(url, "theme_long", "assets/kenney.zip", "Audio/theme_long.wav");
  await openPlaying(page, id);
  await page.keyboard.press("Escape");
  const escape = await left(page);
  await openPlaying(page, id);
  await page.goBack();
  const back = await left(page);
  return { escape, back };
}

// typeSpace types a space at the end of the field selector names.
async function typeSpace(page: Page, selector: string): Promise<Typed> {
  const field = page.locator(selector);
  await field.click();
  await field.press("End");
  await page.keyboard.press(" ");
  await page.waitForTimeout(300);
  return {
    value: await field.inputValue(),
    playing: await page.evaluate(() => [...document.querySelectorAll("audio")].filter((a) => !a.paused).length),
  };
}

async function typed(page: Page): Promise<Typing> {
  const sound = await idOf(url, "theme_long", "assets/kenney.zip", "Audio/theme_long.wav");
  await page.goto(`${url}/a/${sound}`);
  await page.waitForSelector("section.asset input.tag-input");
  const tag = await typeSpace(page, "section.asset input.tag-input");
  const font = await idOf(url, "pickup_pixel", "assets/pickup.zip", "Fonts/pickup_pixel.ttf");
  await page.goto(`${url}/a/${font}`);
  await page.waitForSelector("section.asset input.sample-input");
  const sample = await typeSpace(page, "section.asset input.sample-input");
  return { tag, sample };
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { leave, typed };

const browser = await chromium.launch({
  executablePath: process.env.BURK_CHROME,
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required"],
});
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors);
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
