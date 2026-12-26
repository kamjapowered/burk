import { mkdirSync } from "node:fs";
import type { Locator, Page } from "playwright-core";
import { idOf } from "./asset_page";
import { check, eq, run } from "./inventory_page";

async function visibleMenu(page: Page, trigger: Locator): Promise<void> {
  await trigger.locator(".field-arrow").click();
  eq(await trigger.getAttribute("aria-expanded"), "true", "triangle opens menu");
  const menu = page.getByRole("listbox");
  await menu.waitFor();
  const box = await menu.boundingBox();
  check(box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900, "menu is inside the viewport");
}

async function scenario(page: Page, url: string): Promise<void> {
  mkdirSync("/tmp/burk-m27.3", { recursive: true });
  const id = await idOf(url, "clips", "assets/models3d", "clips.glb");
  await page.goto(`${url}/?q=clips`);
  await page.locator(`.tile[data-id="${id}"]`).click();
  let clip = page.locator('[data-zone="sidebar"] button[aria-label="clip"]');
  await clip.waitFor();
  eq(await page.locator("select").count(), 0, "assets has no native select");
  for (const key of ["Enter", "Space"]) {
    await clip.focus();
    await page.keyboard.press(key);
    eq(await clip.getAttribute("aria-expanded"), "true", `${key} opens menu`);
    await page.getByRole("option", { name: "Idle", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    eq(await clip.getAttribute("aria-expanded"), "false", "escape closes keyboard-opened menu");
  }
  await visibleMenu(page, clip);
  await page.screenshot({ path: "/tmp/burk-m27.3/dark.png" });
  await page.getByRole("option", { name: "Walk", exact: true }).click();
  eq((await clip.locator(".dropdown-value").textContent())?.trim(), "Walk", "sidebar clip changed");
  await clip.click();
  await clip.click();
  eq(await clip.getAttribute("aria-expanded"), "false", "open trigger closes without reopening");
  await clip.click();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  eq((await clip.locator(".dropdown-value").textContent())?.trim(), "Idle", "keyboard selects clip");
  await page.getByRole("button", { name: "expand", exact: true }).click();
  clip = page.locator('section.asset button[aria-label="clip"]');
  await clip.waitFor();
  eq(await page.locator("select").count(), 0, "expanded asset has no native select");
  await page.emulateMedia({ colorScheme: "light" });
  await visibleMenu(page, clip);
  await page.screenshot({ path: "/tmp/burk-m27.3/light.png" });
  await page.getByRole("option", { name: "Walk", exact: true }).click();
  eq((await clip.locator(".dropdown-value").textContent())?.trim(), "Walk", "expanded clip changed");
  await page.goto(`${url}/packs`);
  await page.locator('.pack-row[data-key="assets/meadow.zip"]').click();
  const licence = page.getByRole("button", { name: "licence file", exact: true });
  await licence.waitFor();
  eq(await page.locator("select").count(), 0, "packs has no native select");
  await visibleMenu(page, licence);
  await page.getByRole("option", { name: "terms.pdf", exact: true }).click();
  eq((await licence.locator(".dropdown-value").textContent())?.trim(), "terms.pdf", "licence changed");
  await licence.click();
  await page.keyboard.press("Escape");
  eq(await licence.getAttribute("aria-expanded"), "false", "escape closes");
  await page.goto(`${url}/bag`);
  const game = page.getByRole("button", { name: "game", exact: true });
  await game.waitFor();
  eq(await page.locator("select").count(), 0, "bag has no native select");
  await visibleMenu(page, game);
  await page.getByRole("option", { name: "demo", exact: true }).click();
  eq((await game.locator(".dropdown-value").textContent())?.trim(), "demo", "game changed");
  await game.click();
  await page.locator(".tray-field").filter({ has: game }).locator("span").first().click();
  eq(await game.getAttribute("aria-expanded"), "false", "caption closes without reopening");
  await game.click();
  await page.locator("header").click({ position: { x: 2, y: 2 } });
  eq(await game.getAttribute("aria-expanded"), "false", "outside closes");
  await game.evaluate((element) => { element.style.position = "fixed"; element.style.bottom = "8px"; });
  await game.click();
  const triggerBox = await game.boundingBox();
  const menuBox = await page.getByRole("listbox").boundingBox();
  check(triggerBox !== null && menuBox !== null && menuBox.y + menuBox.height <= triggerBox.y + 1 && menuBox.y >= 0, "menu flips upward inside viewport");
}

await run({ dropdown: scenario });
