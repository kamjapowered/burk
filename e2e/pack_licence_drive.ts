// pack_licence_drive.ts: steers the pack page's licence (decisions/0013,
// docs/design.md: one form, the candidates and "no licence file" as radios,
// show all past three, the label, one confirm; the confirmed state) in the
// chromium headless shell through playwright-core, pinned in the import
// (decisions/0009), through one scenario, at the figma frames' size, and
// prints one json report on stdout. pack_licence.test.ts runs it with bun
// run. the page is pack_page.ts's.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/pack_licence_drive.ts <url> <scenario> [<frames dir>]
//
// scenarios, on gen's root (pack_licence.test.ts tags meadow.zip cozy and
// confirms pickup.zip's License.txt, labelled CC0, first):
//
//	form   meadow.zip's form, then show all; sounds' form (no candidate);
//	       kenney.zip's second candidate picked, labelled, confirmed, then
//	       a reload
//	shots  every pack frame, light and dark, into <frames dir>
import { chromium, type Browser, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { idOf, viewport, watch } from "./asset_page";
import { formOf, openPack, pick, type Form } from "./pack_page";

const kenney = "assets/kenney.zip";

// Request is the request the page sent to the api, and its answer.
export interface Request {
  method: string;
  path: string; // decoded
  contentType: string;
  body: unknown;
  status: number;
}

// Formed is the form scenario's report.
export interface Formed {
  meadow: Form; // meadow.zip's form as loaded
  meadowIDs: Record<string, string>; // /api/packs/<meadow>'s ids
  meadowCandidates: string[]; // and its candidates
  shown: Form; // after show all
  sounds: Form; // sounds' form, no candidate
  kenneyIDs: Record<string, string>;
  kenneyCandidates: string[];
  picked: Form; // kenney's form once its second candidate is picked and labelled
  confirm: Request | null; // the PUT confirm sent
  confirmed: Form; // the form then
  reloaded: Form; // after a reload
}

export interface Shot {
  frame: string;
  file: string;
  barBackground: string;
  bodyBackground: string;
}

export interface Shotted {
  shots: Shot[];
}

export interface Report {
  errors: string[];
  failure: string;
  result: Formed | Shotted | null;
}

const [url, scenario, frames] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function info(key: string): Promise<{ ids: Record<string, string>; candidates: string[] }> {
  const body = (await (await fetch(`${url}/api/packs/${encodeURIComponent(key)}`)).json()) as { ids: Record<string, string>; candidates?: string[] };
  return { ids: body.ids, candidates: body.candidates ?? [] };
}

// sent waits for the next non-GET api request whose decoded path is want.
async function sent(page: Page, want: string, act: () => Promise<void>): Promise<Request> {
  const answered = page.waitForResponse((r) => decodeURIComponent(new URL(r.url()).pathname) === want && r.request().method() !== "GET");
  await act();
  const r = await answered;
  const req = r.request();
  return {
    method: req.method(),
    path: decodeURIComponent(new URL(r.url()).pathname),
    contentType: req.headers()["content-type"] ?? "",
    body: req.postDataJSON(),
    status: r.status(),
  };
}

async function formScenario(page: Page): Promise<Formed> {
  const meadow = await info("assets/meadow.zip");
  const ken = await info(kenney);
  await openPack(page, url, "assets/meadow.zip");
  const out: Formed = {
    meadow: await formOf(page),
    meadowIDs: meadow.ids,
    meadowCandidates: meadow.candidates,
    shown: await formOf(page),
    sounds: await formOf(page),
    kenneyIDs: ken.ids,
    kenneyCandidates: ken.candidates,
    picked: await formOf(page),
    confirm: null,
    confirmed: await formOf(page),
    reloaded: await formOf(page),
  };
  await shot(page, "form-meadow");
  const more = page.locator("section.pack section.licence button.show-all");
  if ((await more.count()) > 0) await more.click();
  out.shown = await formOf(page);
  await shot(page, "form-meadow-all");

  await openPack(page, url, "assets/sounds");
  out.sounds = await formOf(page);
  await shot(page, "form-sounds");

  await openPack(page, url, kenney);
  const second = ken.candidates[1] ?? "";
  if ((await page.locator("section.pack section.licence .candidate.choice input[type=radio]").count()) === 0) return out;
  await pick(page, second);
  await page.locator("section.pack section.licence input.licence-label-input").fill("CC0 kenney");
  out.picked = await formOf(page);
  out.confirm = await sent(page, `/api/packs/${kenney}/licence`, () => page.locator("section.pack section.licence button.confirm-licence").click());
  await page.waitForSelector("section.pack section.licence a.licence-file");
  out.confirmed = await formOf(page);
  await shot(page, "form-kenney-confirmed");
  await page.reload();
  await page.waitForSelector(`section.pack[data-key="${kenney}"] section.licence a.licence-file`);
  out.reloaded = await formOf(page);
  return out;
}

// the pack frames of figma's page 4 · screens, the pack each shows, and
// what to wait for.
const packFrames: [string, string, string][] = [
  ["pack · licence not confirmed", "assets/meadow.zip", "section.licence .candidate.choice"],
  ["pack · licence confirmed", "assets/pickup.zip", "section.licence a.licence-file"],
  ["pack · no licence file", "assets/sounds", "section.licence .no-licence.choice"],
];

// fileOf is a frame's screenshot's file name: "burk / light / pack ·
// licence not confirmed" is burk-light-pack-licence-not-confirmed.png.
function fileOf(frame: string): string {
  return frame.replace(/ · | \/ /g, "-").replace(/ /g, "-") + ".png";
}

async function shotsScenario(browser: Browser): Promise<Shotted> {
  if (frames === undefined || frames === "") throw new Error("no frames folder given");
  const bag = [
    await idOf(url, "pickup_heart", "assets/pickup.zip", "Sprites/pickup_heart.png"),
    await idOf(url, "pickup_chest", "assets/pickup.zip", "Sprites/pickup_chest.png"),
    await idOf(url, "pickup_gem_blue", "assets/pickup.zip", "Sprites/pickup_gem_blue.png"),
  ];
  const out: Shot[] = [];
  for (const mode of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport, colorScheme: mode });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    watch(page, report.errors);
    await page.goto(url + "/");
    // figma's frames hold three in the bag.
    await page.evaluate((ids) => sessionStorage.setItem("burk.selection", JSON.stringify(ids)), bag);
    for (const [name, key, ready] of packFrames) {
      await openPack(page, url, key);
      await page.waitForSelector(`section.pack[data-key="${key}"] ${ready}`);
      await page.waitForFunction(() => (document.querySelector('header.bar [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === "3");
      await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("section.pack img")].every((i) => i.complete));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(100);
      const frame = `burk / ${mode} / ${name}`;
      const file = join(frames, fileOf(frame));
      await page.screenshot({ path: file });
      const colours = await page.evaluate(() => ({
        bar: getComputedStyle(document.querySelector("header.bar") ?? document.body).backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
      }));
      out.push({ frame, file, barBackground: colours.bar, bodyBackground: colours.body });
    }
    await context.close();
  }
  return { shots: out };
}

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  if (scenario === "shots") {
    report.result = await shotsScenario(browser);
  } else if (scenario === "form") {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(5_000);
    watch(page, report.errors);
    report.result = await formScenario(page);
  } else {
    throw new Error(`no scenario ${scenario}: want form or shots`);
  }
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
