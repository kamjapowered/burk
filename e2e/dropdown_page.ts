import type { Locator, Page } from "playwright-core";

export async function options(page: Page, trigger: Locator): Promise<string[]> {
  await trigger.click();
  return (await page.getByRole("option").allTextContents()).map((s) => s.trim());
}

export async function choose(page: Page, trigger: Locator, label: string): Promise<void> {
  if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.click();
  await page.getByRole("option", { name: label, exact: true }).click();
}
