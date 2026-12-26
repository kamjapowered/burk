// trim_audio_drive.ts: trim_audio.test.ts's scenarios. argv: url, scenario.
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Page } from "playwright-core";
import { button, check, eq, hitID, pick, run, zone } from "./inventory_page";

const sidebar = zone("sidebar");
const shots = process.env.BURK_E2E_SHOTS ?? tmpdir();

const trimButton = (page: Page) => page.getByRole("button", { name: "trim silence", exact: true });
const strip = (page: Page) => button(page, "strip silence");
const toneID = (url: string) => hitID(url, "tone", "tone.wav");

async function shoot(page: Page, name: string): Promise<void> {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: join(shots, `${scheme}-${name}.png`) });
  }
}

// joined checks the trim control in place is one: its button and its dropdown
// as tall as each other, on one line, sharing the 2 px seam between them.
async function joined(page: Page, place: string): Promise<void> {
  const parts = page.locator(`${place} .trim-group > button`);
  eq(await parts.count(), 2, `${place}: parts of the trim control`);
  const [a, b] = [(await parts.nth(0).boundingBox())!, (await parts.nth(1).boundingBox())!];
  eq([b.y, b.height], [a.y, a.height], `${place}: the parts' line and height`);
  eq(Math.round(a.x + a.width - b.x), 2, `${place}: the seam`);
}

const bars = (page: Page) => page.locator(".wave").evaluate((e) => (e as HTMLElement).style.clipPath);

// previews waits for the preview to be in the mode on: the button, the
// source, the duration and bars drawn.
async function previews(page: Page, id: string, on: boolean): Promise<string> {
  const src = on ? `/raw/${id}?trim=1&db=-40` : `/raw/${id}`;
  await page.locator(`audio[src="${src}"]`).waitFor({ state: "attached" });
  await page.locator(".viewer-controls .time").filter({ hasText: on ? /\/ 0:01$/ : /\/ 0:05$/ }).waitFor();
  await page.waitForFunction(() => (document.querySelector(".wave") as HTMLElement | null)?.style.clipPath.startsWith("path("));
  eq(await trimButton(page).getAttribute("aria-pressed"), String(on), "trim pressed");
  return bars(page);
}

async function preview(page: Page, url: string): Promise<void> {
  const id = await toneID(url);
  await pick(page, url, "tone", id);
  const whole = await previews(page, id, false);
  await trimButton(page).click();
  const cut = await previews(page, id, true);
  check(cut !== whole, "the waveform was not redrawn");
  await joined(page, sidebar);
  await shoot(page, "preview-trim");
  await trimButton(page).click();
  eq(await previews(page, id, false), whole, "the untrimmed waveform");
  await page.locator(sidebar).getByRole("button", { name: "expand", exact: true }).click();
  await page.waitForSelector("section.asset");
  await previews(page, id, false);
  await joined(page, "section.asset");
  await trimButton(page).click();
  await previews(page, id, true);
  await shoot(page, "expanded-trim");
}

async function openBag(page: Page, url: string, id: string): Promise<void> {
  await page.goto(url + "/");
  await page.evaluate((id) => {
    sessionStorage.clear();
    sessionStorage.setItem("burk.selection", JSON.stringify([id]));
  }, id);
  await page.goto(url + "/bag");
  await page.locator(`${sidebar} button[aria-label="game"]`).click();
  await page.getByRole("option", { name: "demo", exact: true }).click();
}

const outcome = (page: Page, want: string) => page.locator(".tray-item .outcome").filter({ hasText: new RegExp(`^${want}$`) }).waitFor();

async function bag(page: Page, url: string): Promise<void> {
  const sent: { dry_run: boolean; trim: boolean }[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/export") sent.push(JSON.parse(r.postData() ?? "{}"));
  });
  await openBag(page, url, await toneID(url));
  await outcome(page, "new");
  eq(await strip(page).getAttribute("aria-pressed"), "false", "strip silence before a press");
  await strip(page).click();
  await outcome(page, "new");
  eq(await strip(page).getAttribute("aria-pressed"), "true", "strip silence pressed");
  await shoot(page, "bag-strip");
  await button(page, "export").click();
  await outcome(page, "in game");
  eq(sent.filter((r) => !r.dry_run).map((r) => r.trim), [true], "the export's trim");
  eq(sent[sent.length - 1]!.trim, true, "the plan's trim");
  await strip(page).click();
  await outcome(page, "conflict");
  eq(sent[sent.length - 1]!.trim, false, "the plan's trim once released");
  eq(await page.locator(".tray-item .owner").textContent(), "different trim mode", "the row's reason");
  await page.locator(".tray-message.conflict").filter({ hasText: "switch strip silence back" }).waitFor();
  eq(await button(page, "export").isDisabled(), true, "export with a conflict");
  await shoot(page, "bag-conflict");
}

const setting = (page: Page) => button(page, "strip audio silence");

async function save(page: Page): Promise<void> {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "PUT"),
    button(page, "save").click(),
  ]);
  eq(res.status(), 200, "save's status");
}

async function settings(page: Page, url: string): Promise<void> {
  const id = await toneID(url);
  await page.goto(url + "/settings");
  await page.locator(".settings-save:enabled").waitFor();
  eq(await setting(page).getAttribute("aria-pressed"), "false", "the default at first");
  await setting(page).click();
  await save(page);
  // without a reload: the views already made take the new default.
  await page.locator("header.bar nav").getByRole("link", { name: "bag", exact: true }).click();
  await strip(page).and(page.locator('[aria-pressed="true"]')).waitFor();
  await page.goto(url + "/settings");
  await page.locator(".settings-save:enabled").waitFor();
  eq(await setting(page).getAttribute("aria-pressed"), "true", "the default after a reload");
  await joined(page, ".settings-defaults");
  await shoot(page, "settings-defaults");
  await pick(page, url, "tone", id);
  await previews(page, id, true);
  // the page's first render may come before the settings answer.
  await page.goto(`${url}/a/${id}`);
  await previews(page, id, true);
  await openBag(page, url, id);
  eq(await strip(page).getAttribute("aria-pressed"), "true", "strip silence from the default");
}

async function chooseThreshold(page: Page, trigger: ReturnType<Page["locator"]>, db: number): Promise<void> {
  await trigger.click();
  const menu = page.getByRole("listbox");
  const options = menu.getByRole("option");
  eq(await options.allTextContents(), ["-50 dB", "-40 dB", "-36 dB", "-30 dB"], "threshold choices");
  await menu.getByRole("option", { name: `${db} dB`, exact: true }).click();
}

async function threshold(page: Page, url: string): Promise<void> {
  await page.goto(url + "/settings");
  await page.locator(".settings-save:enabled").waitFor();
  const settingDB = page.getByRole("group", { name: "defaults" }).locator('button[aria-haspopup="listbox"]');
  await settingDB.waitFor();
  check((await settingDB.textContent())?.includes("-40 dB") === true, "default threshold is -40 dB");
  await chooseThreshold(page, settingDB, -36);
  if (await setting(page).getAttribute("aria-pressed") !== "true") await setting(page).click();
  await save(page);
  const saved = await (await fetch(url + "/api/settings")).json() as { audio_trim_db: number };
  eq(saved.audio_trim_db, -36, "saved threshold");
  await page.reload();
  await page.locator(".settings-save:enabled").waitFor();
  check((await settingDB.textContent())?.includes("-36 dB") === true, "saved threshold after reload");
  const id = await hitID(url, "room", "room.wav");
  await pick(page, url, "room", id);
  const previewDB = page.locator('.viewer-controls button[aria-haspopup="listbox"]');
  async function wave(db: number, seconds: number): Promise<string> {
    await page.locator(`audio[src="/raw/${id}?trim=1&db=${db}"]`).waitFor({ state: "attached" });
    await page.locator(".viewer-controls .time").filter({ hasText: new RegExp(`/ 0:0${seconds}$`) }).waitFor();
    await page.waitForFunction(() => (document.querySelector(".wave") as HTMLElement | null)?.style.clipPath.startsWith("path("));
    return bars(page);
  }
  const initial = await wave(-36, 2);
  check((await previewDB.textContent())?.includes("-36 dB") === true, "preview starts with saved threshold");
  await chooseThreshold(page, previewDB, -50);
  const whole = await wave(-50, 4);
  check(initial !== whole, "waveform was not redrawn at -50 dB");
  await chooseThreshold(page, previewDB, -30);
  const cut = await wave(-30, 1);
  check(cut !== whole && cut !== initial, "waveform was not redrawn at -30 dB");
  await chooseThreshold(page, previewDB, -36);
  eq(await wave(-36, 2), initial, "returning to the previous threshold restores its waveform");
  await shoot(page, "preview-threshold");
  await page.locator(sidebar).getByRole("button", { name: "expand", exact: true }).click();
  await page.waitForSelector("section.asset");
  await wave(-36, 2);
  await chooseThreshold(page, previewDB, -40);
  await wave(-40, 3);
}

await run({ preview, bag, settings, threshold });
