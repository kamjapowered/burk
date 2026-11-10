// pack_form_drive.ts: what the pack page's licence form and side keep
// (decisions/0017), in the chromium headless shell through playwright-core,
// pinned in the import (decisions/0009), through one scenario, printing one
// json report on stdout. pack_form.test.ts runs it with bun run.
//
//	BURK_CHROME=<binary> BURK_E2E_SHOTS=<dir> bun run e2e/pack_form_drive.ts <url> <scenario>
//
// scenarios, on gen's root:
//
//	refused  meadow.zip's confirm, its PUT held then answered 400 by a route
//	kept     meadow.zip: a radio picked, a label and a tag half typed, then
//	         the image tab; then escape
import { chromium, type Page } from "playwright-core@1.56.1";
import { join } from "node:path";
import { viewport, watch } from "./asset_page";
import { formOf, openPack, pick, type Form } from "./pack_page";

const meadow = "assets/meadow.zip";
const refusal = "the pack holds no file License.txt";

// Refused is the refused scenario's report.
export interface Refused {
  puts: number; // PUTs the route saw
  disabledWhileSent: boolean; // button.confirm-licence while its PUT is held
  message: string; // the error line once refused
  enabledAfter: boolean;
  form: Form; // the form then: still not confirmed
}

// Kept is the kept scenario's report.
export interface Kept {
  url: string; // after the image tab
  sameSide: boolean; // the aside.side element is the one before the switch
  checked: string; // the checked radio's value
  label: string; // input.licence-label-input's value
  tag: string; // input.tag-input's value
  escaped: string; // location.pathname + search after escape
}

export interface Report {
  errors: string[];
  failure: string;
  result: Refused | Kept | null;
}

const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const shots = process.env.BURK_E2E_SHOTS ?? "";

async function shot(page: Page, name: string): Promise<void> {
  if (shots !== "") await page.screenshot({ path: join(shots, `${name}.png`) });
}

async function refused(page: Page): Promise<Refused> {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let puts = 0;
  await page.route("**/api/packs/*/licence", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    puts++;
    await held;
    await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: refusal }) });
  });
  await openPack(page, url, meadow);
  const confirm = page.locator("section.pack section.licence button.confirm-licence");
  await confirm.click();
  await page.waitForFunction(() => document.querySelector<HTMLButtonElement>("section.pack button.confirm-licence")?.disabled === true);
  const disabledWhileSent = await confirm.isDisabled();
  await confirm.click({ force: true, timeout: 500 }).catch(() => undefined);
  release();
  await page.waitForFunction((want) => (document.querySelector("section.pack .panel .message")?.textContent ?? "") === want, refusal);
  const out: Refused = {
    puts,
    disabledWhileSent,
    message: ((await page.locator("section.pack .panel .message").textContent()) ?? "").trim(),
    enabledAfter: await confirm.isEnabled(),
    form: await formOf(page),
  };
  await shot(page, "refused");
  return out;
}

async function kept(page: Page): Promise<Kept> {
  await openPack(page, url, meadow);
  await pick(page, "COPYING");
  await page.locator("section.pack input.licence-label-input").fill("half a lab");
  await page.locator("section.pack input.tag-input").fill("coz");
  await page.evaluate(() => Reflect.set(window, "sideBefore", document.querySelector("section.pack aside.side")));
  await page.locator('section.pack button.tab[data-kind="image"]').click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "image");
  await page.waitForFunction(() => document.querySelector('section.pack button.tab[data-kind="image"]')?.getAttribute("aria-selected") === "true");
  const out: Kept = {
    url: await page.evaluate(() => location.pathname + location.search),
    sameSide: await page.evaluate(() => Reflect.get(window, "sideBefore") === document.querySelector("section.pack aside.side")),
    checked: await page.evaluate(() => document.querySelector<HTMLInputElement>('section.pack input[name="licence"]:checked')?.value ?? ""),
    label: await page.locator("section.pack input.licence-label-input").inputValue(),
    tag: await page.locator("section.pack input.tag-input").inputValue(),
    escaped: "",
  };
  await shot(page, "kept");
  await page.locator("section.pack .panel .heading h2").click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !new URLSearchParams(location.search).has("kind"));
  out.escaped = await page.evaluate(() => location.pathname + location.search);
  return out;
}

const scenarios: Record<string, (page: Page) => Promise<Report["result"]>> = { refused, kept };

const browser = await chromium.launch({ executablePath: process.env.BURK_CHROME, headless: true });
try {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  watch(page, report.errors, /status of 400/);
  const run = scenarios[scenario];
  if (run === undefined) throw new Error(`no scenario ${scenario}: want one of ${Object.keys(scenarios).join(", ")}`);
  report.result = await run(page);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
