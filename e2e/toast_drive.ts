import { eq, run } from "./inventory_page";

await run({
  toast: async (page, url) => {
    for (const theme of ["dark", "light"]) {
      await page.goto(`${url}/settings`);
      await page.getByRole("button", { name: theme, exact: true }).click();
      await page.getByRole("button", { name: "save", exact: true }).click();
      const status = page.locator('[data-zone="inventory"] [role="status"]');
      await status.getByText("saved (restart for root or games changes)").waitFor();
      await page.route("**/api/settings", async (route) => {
        if (route.request().method() === "PUT") await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "toast test failure" }) });
        else await route.continue();
      });
      const boxes = () => page.evaluate(() => ["toolbar", "inventory", "sidebar"].map((name) => {
        const rect = document.querySelector(`[data-zone="${name}"]`)!.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height];
      }));
      const before = await boxes();
      await page.getByRole("button", { name: "save", exact: true }).click();
      await page.locator('[role="alert"]').filter({ hasText: "toast test failure" }).waitFor();
      eq(await status.textContent(), "", `${theme} prior status cleared`);
      eq(await boxes(), before, `${theme} layout`);
      await page.locator('[role="alert"] button').click();
      eq(await page.locator('[role="alert"]').count(), 0, `${theme} dismissal`);
      await page.unroute("**/api/settings");
    }
  },
}, /400/);
