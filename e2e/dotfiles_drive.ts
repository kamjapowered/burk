// dotfiles_drive.ts: the hide dotfiles toggle (issues/0013). dotfiles.test.ts
// runs it. argv: url, scenario (show, then hide).
import { join } from "node:path";
import type { Page } from "playwright-core";
import { check, eq, run, zone } from "./inventory_page";

const inventory = zone("inventory");
const frames = process.env.BURK_E2E_SHOTS ?? "";
const toggle = (page: Page) =>
  page.locator(inventory).getByRole("group", { name: "defaults" }).getByRole("button", { name: "hide dotfiles", exact: true });

async function openSettings(page: Page, url: string, hidden: boolean): Promise<void> {
  await page.goto(url + "/settings");
  await page.locator(inventory).getByRole("list", { name: "asset roots" }).getByRole("listitem").first().waitFor();
  eq(await toggle(page).getAttribute("aria-pressed"), String(hidden), "hide dotfiles pressed");
}

// flip presses the toggle and saves.
async function flip(page: Page, hidden: boolean): Promise<void> {
  await toggle(page).click();
  eq(await toggle(page).getAttribute("aria-pressed"), String(hidden), "hide dotfiles after a click");
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PUT"),
    page.locator(inventory).getByRole("button", { name: "save", exact: true }).click(),
  ]);
  eq(res.status(), 200, "save's status");
  eq(((await res.json()) as { hide_dotfiles: boolean }).hide_dotfiles, hidden, "saved hide_dotfiles");
}

// shows checks assets and packs, with the dotfiles hidden or not.
async function shows(page: Page, url: string, hidden: boolean): Promise<void> {
  await page.goto(url + "/?q=dotprobe");
  const want = hidden ? 2 : 7;
  await page.locator(`${inventory} .count`).filter({ hasText: new RegExp(`^${want} found`) }).waitFor();
  eq(await page.locator(`${inventory} .tile`).count(), want, "tiles for dotprobe");

  await page.goto(url + "/packs");
  await page.locator('.pack-row[data-key="assets/bundle.zip"]').waitFor();
  eq(await page.locator('.pack-row[data-key="assets/.hidden_pack"]').count(), hidden ? 0 : 1, "rows of .hidden_pack");
  const packs = (await (await fetch(url + "/api/packs")).json()) as { key: string; assets: number }[];
  eq(packs.find((p) => p.key === "assets/bundle.zip")?.assets, hidden ? 1 : 4, "assets of bundle.zip");
  check(packs.some((p) => p.key === "assets/.hidden_pack") !== hidden, ".hidden_pack in /api/packs");
  check(packs.some((p) => p.key === "assets/__MACOSX") !== hidden, "__MACOSX in /api/packs");
}

async function hide(page: Page, url: string): Promise<void> {
  await shows(page, url, false);
  await openSettings(page, url, false);
  await flip(page, true);
  for (const scheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    if (frames !== "") await page.screenshot({ path: join(frames, `${scheme}-settings-hide-dotfiles.png`) });
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await shows(page, url, true);
}

async function show(page: Page, url: string): Promise<void> {
  await shows(page, url, true);
  await openSettings(page, url, true);
  await flip(page, false);
  await shows(page, url, false);
}

await run({ hide, show });
