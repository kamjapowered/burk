import { chromium, type Page } from "playwright-core";
import { join } from "node:path";

export interface Report { errors: string[]; failure: string; done: boolean }
const [url, scenario] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", done: false };
const browser = await chromium.connect(process.env.BURK_BROWSER!);
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
page.setDefaultTimeout(3000);
const assert = (condition: boolean, message: string) => { if (!condition) throw new Error(message); };
const text = async (selector: string) => (await page.locator(selector).first().textContent() ?? "").trim();
const shot = async (name: string) => page.screenshot({ path: join(import.meta.dir, "shots", `${name}.png`) });
async function open(): Promise<void> {
  await page.goto(`${url}/shortlists/doors`);
  await page.getByRole("heading", { name: "doors" }).waitFor();
}
async function list(): Promise<void> {
  await page.goto(url);
  const counter = page.locator('header [data-counter="shortlists"]');
  await counter.waitFor();
  assert((await counter.innerText()).includes("2"), "open shortlist count");
  await page.locator('header a[href="/shortlists"]').click();
  await page.getByRole("link", { name: /doors/ }).waitFor();
  assert(await page.title() === "shortlists · burk", "list title");
  const listText = await page.locator("main").innerText();
  for (const word of ["agent note", "pending", "picked", "rejected"]) assert(listText.includes(word), `list missing ${word}`);
  assert(await page.getByRole("link", { name: /old/ }).count() === 0, "closed hidden");
  await shot("burk-dark-shortlists");
  await page.getByLabel(/closed/i).click();
  await page.getByRole("link", { name: /old/ }).waitFor();
}
async function audition(): Promise<void> {
  await open();
  assert(await page.title() === "doors · burk", "audition title");
  const main = page.locator("main");
  assert((await main.innerText()).includes("agent note"), "agent note missing");
  assert((await main.innerText()).includes("1 / 2"), "item index missing");
  await page.locator(".viewer.image img").waitFor();
  for (const name of ["pick", "reject", "reset", "put in bag", "send picked to bag", "close shortlist"]) await page.getByRole("button", { name: new RegExp(`^${name}$`, "i") }).waitFor();
  for (const key of ["←", "→", "p", "r", "u", "x", "esc"]) assert(await page.getByText(key, { exact: true }).count() > 0, `keycap ${key}`);
  await shot("burk-dark-audition");
  await page.emulateMedia({ colorScheme: "light" });
  await shot("burk-light-audition");
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.audio button.play").waitFor();
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector(".viewer.audio audio") instanceof HTMLAudioElement && !(document.querySelector(".viewer.audio audio") as HTMLAudioElement).paused);
  await page.keyboard.press("Space");
  await page.locator("section.keys .keycap").filter({ hasText: "space" }).first().click();
  await page.waitForFunction(() => document.querySelector(".viewer.audio audio") instanceof HTMLAudioElement && !(document.querySelector(".viewer.audio audio") as HTMLAudioElement).paused);
  await page.locator("section.keys .keycap").filter({ hasText: "←" }).first().click();
  await page.locator(".viewer.image img").waitFor();
  await page.locator("section.keys .keycap").filter({ hasText: "→" }).first().click();
  await page.locator(".viewer.audio button.play").waitFor();
  await page.locator("section.keys .keycap").filter({ hasText: "esc" }).first().click();
  await page.waitForURL("**/shortlists");
}
async function previews(): Promise<void> {
  await page.goto(`${url}/shortlists/previews`);
  await page.getByRole("heading", { name: "previews" }).waitFor();
  await page.locator(".viewer.image img").waitFor();
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.audio button.play").waitFor();
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.font .font-sample").first().waitFor();
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.model canvas").waitFor();
  await page.locator(".viewer.model button.play").waitFor();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.model canvas").waitFor();
  await page.keyboard.press("ArrowRight");
  await page.locator(".viewer.none .no-preview").waitFor();
  assert(await page.locator(".viewer.model canvas").count() === 0, "model viewer was not torn down");
}
async function status(want: string): Promise<void> {
  await page.waitForFunction(async (want) => {
    const response = await fetch("/api/shortlists/doors");
    if (!response.ok) return false;
    const data = await response.json() as { shortlist: { items: { status: string }[] } };
    return data.shortlist.items[0]?.status === want;
  }, want);
}
async function decisions(): Promise<void> {
  await open();
  await page.keyboard.press("p");
  await status("picked");
  await page.reload();
  await page.getByRole("heading", { name: "doors" }).waitFor();
  assert((await page.locator("main").innerText()).includes("picked"), "pick did not persist");
  await page.keyboard.press("r");
  await status("rejected");
  await page.keyboard.press("u");
  await status("pending");
  await page.keyboard.press("p");
  await status("picked");
  for (const [key, state] of [["r", "rejected"], ["u", "pending"], ["p", "picked"]] as const) {
    await page.locator("section.keys .keycap").filter({ hasText: key }).first().click();
    await status(state);
  }
  await page.locator("section.keys .keycap").filter({ hasText: "x" }).first().click();
  await page.waitForFunction(() => (document.querySelector(`header [data-counter="bag"] .counter-n`)?.textContent ?? "").trim() === "1");
  await page.locator("section.keys .keycap").filter({ hasText: "x" }).first().click();
  await page.waitForFunction(() => (document.querySelector(`header [data-counter="bag"] .counter-n`)?.textContent ?? "").trim() === "0");
  await page.getByRole("button", { name: /send picked to bag/i }).click();
  await page.waitForFunction(() => (document.querySelector('header [data-counter="bag"] .counter-n')?.textContent ?? "").trim() === "1");
  assert((await page.evaluate(() => sessionStorage.getItem("burk.selection") ?? "")) !== "", "bag not stored");
  await page.getByRole("button", { name: /close shortlist/i }).click();
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll("button")].find((el) => /^pick$/i.test((el.textContent ?? "").trim()));
    return b instanceof HTMLButtonElement && b.disabled;
  });
  assert(await page.getByRole("button", { name: /^pick$/i }).isDisabled(), "closed pick enabled");
  assert(await page.getByRole("button", { name: /^reject$/i }).isDisabled(), "closed reject enabled");
  assert(await page.getByRole("button", { name: /^reset$/i }).isDisabled(), "closed reset enabled");
  await page.keyboard.press("r");
  await status("picked");
}
try {
  const scenarios: Record<string, (page: Page) => Promise<void>> = { list, audition, decisions, previews };
  const run = scenarios[scenario];
  if (!run) throw new Error(`unknown scenario ${scenario}`);
  await run(page);
  report.done = true;
} catch (error) { report.failure = error instanceof Error ? error.message : String(error); }
finally { await browser.close(); }
console.log(JSON.stringify(report));
