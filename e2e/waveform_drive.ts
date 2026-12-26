// waveform_drive.ts: waveform.test.ts's scenarios. argv: url, scenario.
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Page } from "playwright-core";
import { check, eq, hitID, run, zone } from "./inventory_page";

const shots = process.env.BURK_E2E_SHOTS ?? tmpdir();

async function shoot(page: Page, name: string): Promise<void> {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: join(shots, `${scheme}-${name}.png`) });
  }
}

const tile = (id: string) => `${zone("inventory")} .tile[data-id="${id}"]`;
const bars = (id: string) => `${tile(id)} .wave-bars`;

const ids = (url: string) => Promise.all(["swell", "broken", "huge"].map((n) => hitID(url, "waves", `${n}.wav`)));

// raws records the ids the page's own code fetches from /raw, the <audio>'s
// reads left out.
function raws(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    const { pathname, search } = new URL(r.url());
    if (r.resourceType() === "fetch" && pathname.startsWith("/raw/")) asked.push(pathname.slice("/raw/".length) + search);
  });
  return asked;
}

async function drawn(page: Page, [swell, broken, huge]: string[]): Promise<void> {
  await page.locator(bars(swell!)).waitFor();
  await page.waitForLoadState("networkidle");
  const clip = await page.locator(bars(swell!)).evaluate((e) => (e as HTMLElement).style.clipPath);
  check(clip.startsWith('path("M '), `clip-path ${clip}`);
  eq(await page.locator(`${tile(swell!)} .face`).textContent(), "1.0 s", "the drawn tile's text");
  for (const id of [broken!, huge!]) {
    eq(await page.locator(bars(id)).count(), 0, "bars of a sound not decoded");
    eq(await page.locator(`${tile(id)} .face .icon`).count(), 1, "its glyph");
    check(/ s$|^\d+:\d\d$/.test((await page.locator(`${tile(id)} .face-text`).textContent()) ?? ""), "its length");
  }
  eq(await page.getByRole("alert").count(), 0, "toasts");
}

async function grid(page: Page, url: string): Promise<void> {
  const all = await ids(url);
  const [swell, , huge] = all;
  const asked = raws(page);
  await page.goto(url + "/?q=waves");
  await drawn(page, all);
  check(!asked.includes(huge!), "a sound over 48 MiB was fetched");
  await shoot(page, "assets-waveforms");
  const colours: string[] = [];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    colours.push(await page.locator(bars(swell!)).evaluate((e) => getComputedStyle(e).backgroundColor));
  }
  check(colours[0] !== colours[1], "the bars do not follow the theme");
  await page.locator(tile(swell!)).click();
  await page.waitForFunction(() => (document.querySelector(".wave") as HTMLElement | null)?.style.clipPath.startsWith("path("));
  eq(asked.filter((id) => id === swell), [swell], "fetches of the drawn sound after the sidebar's");
  await shoot(page, "assets-selected");
}

async function review(page: Page, url: string): Promise<void> {
  const all = await ids(url);
  await page.goto(url + "/shortlists");
  await drawn(page, all);
  await shoot(page, "review-waveforms");
  await page.evaluate((id) => sessionStorage.setItem("burk.selection", JSON.stringify([id])), all[0]!);
  await page.goto(url + "/bag");
  await page.locator(".tray-item .tray-slot .icon").first().waitFor();
  eq(await page.locator(".wave-bars").count(), 0, "bars in the compact rows");
}

await run({ grid, review });
