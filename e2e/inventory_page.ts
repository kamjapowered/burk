// inventory_page.ts: what the drives of the shell, the asset inspector and
// the packs view share (decisions/0033). a drive asserts as it goes and
// reports whether its scenario ran to the end.
//
//	BURK_BROWSER=<websocket> bun run e2e/<name>_drive.ts <url> <scenario>
//
// the page, as these drives read it:
//
//	header.bar[data-zone=toolbar]   .logo, .search, then nav
//	  .search                       [data-icon=magnifier], button[data-token=pack|tag],
//	                                input[type=search], [role=group][aria-label=scope]
//	  nav a                         assets, packs, bag[data-counter=bag] .counter-n,
//	                                settings; each holds a [data-icon]
//	[data-zone=tabs]                the view's [role=tab]s
//	[data-zone=inventory]           the grid with .count, the pack rows, or section.asset
//	aside[data-zone=sidebar]        section.chosen[data-id] > [data-part=preview|toolbar|
//	                                identity|path|actions]; or section.pack-chosen[data-key]
import { chromium, type Page } from "playwright-core";
import { thumbMiss } from "./asset_page";

export const zone = (name: string) => `[data-zone="${name}"]`;

export function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(what);
}

export function eq(got: unknown, want: unknown, what: string): void {
  check(JSON.stringify(got) === JSON.stringify(want), `${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

export interface Box { x: number; y: number; width: number; height: number }

// boxOf is selector's one box, in whole px.
export async function boxOf(page: Page, selector: string): Promise<Box> {
  await page.waitForSelector(selector);
  const b = await page.locator(selector).first().boundingBox();
  if (b === null) throw new Error(`${selector} is not drawn`);
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// hitID is the id of the asset at path in the search for words.
export async function hitID(url: string, words: string, path: string): Promise<string> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; path: string }[] };
  const hit = body.hits.find((h) => h.path === path);
  if (hit === undefined) throw new Error(`no ${path} for ${words}`);
  return hit.id;
}

// pick loads the search for words and clicks id's tile, waiting for the sidebar.
export async function pick(page: Page, url: string, words: string, id: string): Promise<void> {
  await page.goto(`${url}/?q=${words}`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.waitForSelector(`${zone("sidebar")} section.chosen[data-id="${id}"]`);
}

// run runs the scenario argv names and prints the report harness.ts reads.
// allowed is a console line the scenario asks for.
export async function run(scenarios: Record<string, (page: Page, url: string) => Promise<void>>, allowed: RegExp | null = null): Promise<void> {
  const [url, name] = process.argv.slice(2);
  const report = { errors: [] as string[], failure: "", done: false };
  const browser = await chromium.connect(process.env.BURK_BROWSER!);
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    const page = await context.newPage();
    page.setDefaultTimeout(3_000);
    page.on("pageerror", (e) => report.errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !thumbMiss(m) && !(allowed?.test(m.text()) ?? false)) report.errors.push(`console: ${m.text()}`);
    });
    const scenario = scenarios[name];
    if (scenario === undefined) throw new Error(`no scenario ${name}`);
    await scenario(page, url);
    report.done = true;
  } catch (e) {
    report.failure = e instanceof Error ? e.message : String(e);
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(report));
}
