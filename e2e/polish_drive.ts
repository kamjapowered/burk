import type { Page, Locator } from "playwright-core";
import { check, eq, run } from "./inventory_page";

async function inset(icon: Locator, frame: Locator, max: number, label: string): Promise<void> {
  const i = await icon.boundingBox();
  const f = await frame.boundingBox();
  check(i !== null && f !== null, `${label}: missing box`);
  if (i === null || f === null) return;
  check(i.width > 0 && i.height > 0 && i.width <= max && i.height <= max, `${label}: ${i.width} × ${i.height}, maximum ${max}`);
  check(i.x > f.x && i.y > f.y && i.x + i.width < f.x + f.width && i.y + i.height < f.y + f.height, `${label}: icon is not inset`);
}
async function magnifier(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  await inset(page.locator('.search .pixel-icon[data-icon="magnifier"]'), page.locator(".search.frame"), 18, "magnifier");
}
async function slots(page: Page, url: string): Promise<void> {
  await page.goto(url + "/");
  const frames = page.locator("header.bar .slot-face");
  eq(await frames.count(), 4, "toolbar slots");
  for (let n = 0; n < 4; n++) {
    const frame = frames.nth(n);
    const box = await frame.boundingBox();
    check(box !== null, `slot ${n}: missing box`);
    eq([box?.width, box?.height], [36, 36], `slot ${n}`);
    await inset(frame.locator(".pixel-icon"), frame, 31.999, `slot ${n} icon`);
  }
}
async function credits(page: Page, url: string): Promise<void> {
  await page.goto(url + "/settings");
  const heading = page.getByRole("heading", { name: "credits", exact: true });
  check(await heading.isVisible(), "credits heading is not visible");
  const section = page.locator("section").filter({ has: heading });
  check(await section.isVisible(), "credits section is not visible");
  const text = (await section.innerText()).toLowerCase();
  for (const name of ["1-bit pixel icons", "monogram", "karla", "three.js"]) check(text.includes(name), `credits missing ${name}`);
}
await run({ magnifier, slots, credits });
