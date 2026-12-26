// bag_page.ts: the bag view's contract (decisions/0033 §4, §8, docs/design.md)
// and what its two drives share. nothing here runs on import.
//
// routes: the toolbar's bag link is href="/bag". /bag and /export show the
// selected tab, /shortlists shows to review. the zones are inventory_page.ts's,
// at the same boxes on both tabs.
//
//	[data-zone=tabs] [role=tab][data-tab="selected"|"to review"][aria-selected]
//	  .tab-label "selected" | "to review"; .tab-count: the bag's size | every
//	  item of every open shortlist, rejected ones included
//
// selected:
//
//	[data-zone=inventory]
//	  .count                       "3 selected"
//	  .tray-item[data-id]          a row per asset in the bag, in order; no
//	    .tray-slot                 input, no pack name in it. 40 × 40, the
//	                               thumbnail's img[src=/thumb/<id>]
//	    .tray-name                 the file's base name
//	    .target                    the destination path; "" with no plan
//	    .outcome                   "new" | "in game" | "conflict"; "" with no plan
//	    button[aria-label=remove]  ×
//	                               a conflict's owner is said in the row's
//	                               text or in a title attribute of it
//	aside[data-zone=sidebar]
//	  button[aria-label=game]      /api/games, value "" while none is chosen;
//	                               the chosen game's folder is named under it
//	  input[aria-label=folder]     one for the whole bag, sent on enter or
//	                               change, as every item's "to"; "" leaves
//	                               each to its kind's. kept over a reload
//	  dl dt + dd                   new, in game, conflict; none with no plan
//	  .tray-message                the choose, conflict or done line;
//	[role="alert"]                a toast for a refusal;
//	                               .done once exported
//	  button "export", "empty bag" both always there, pinned at the bottom
//
// to review:
//
//	[data-zone=inventory]
//	  section[data-shortlist=<name>]  a group per open shortlist
//	    heading (h2 or h3)            the name
//	    .note                         the note, under it; none without one
//	    .tile[data-id]                in the list's order: .face 128 × 128,
//	                                  .name; .rejected (opacity under 1),
//	                                  .selected, .in-bag
//	aside[data-zone=sidebar]          section.chosen[data-id] > [data-part=
//	                                  preview|toolbar|identity|actions], as on
//	                                  assets; actions holds buttons pick, reject
import type { Page } from "playwright-core";
import { boxOf, check, eq, zone } from "./inventory_page";

export const inventory = zone("inventory");
export const sidebar = zone("sidebar");
export const rowsAt = `${inventory} .tray-item[data-id]`;
export const tabAt = (name: "selected" | "to review") => `${zone("tabs")} [role="tab"][data-tab="${name}"]`;

export async function zonesHold(page: Page, where: string): Promise<void> {
  eq(await boxOf(page, zone("toolbar")), { x: 0, y: 0, width: 1440, height: 64 }, `${where}: toolbar`);
  eq(await boxOf(page, inventory), { x: 24, y: 130, width: 1032, height: 746 }, `${where}: inventory`);
  eq(await boxOf(page, sidebar), { x: 1080, y: 130, width: 336, height: 746 }, `${where}: sidebar`);
  const tabs = await boxOf(page, zone("tabs"));
  eq([tabs.x, tabs.y, tabs.height], [24, 88, 42], `${where}: tabs`);
}

// tabsAre waits for the two tabs, their counts and which one is shown.
export async function tabsAre(page: Page, shown: "selected" | "to review", selected: number, review: number): Promise<void> {
  for (const [name, n] of [["selected", selected], ["to review", review]] as const) {
    const tab = page.locator(tabAt(name));
    await page.waitForFunction(
      ([sel, n]) => (document.querySelector(`${sel} .tab-count`)?.textContent ?? "").trim() === n,
      [tabAt(name), String(n)],
    );
    eq((await tab.locator(".tab-label").textContent())?.trim(), name, "tab label");
    eq(await tab.getAttribute("aria-selected"), String(name === shown), `${name}: aria-selected`);
  }
  eq(await page.locator(`${zone("tabs")} [role="tab"]`).count(), 2, "tabs");
}

// bare says the view writes no middot, in its text or a title, no filler
// label on a line of its own, and never "there".
export async function bare(page: Page, where: string): Promise<void> {
  const text = await page.locator("body").innerText();
  const titles = await page.locator("[title]").evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
  check(![text, ...titles].some((t) => t.includes("·")), `${where}: a middot`);
  const filler = ["plan", "export the bag", "empty the bag", "shortlist", "shortlists", "item", "items", "kind", "pack", "licence", "size", "tags", "path", "id", "status", "include closed", "already there", "there", "remove"];
  const lines = text.split("\n").map((l) => l.trim().toLowerCase());
  eq(lines.filter((l) => filler.includes(l)), [], `${where}: filler labels`);
  eq(await page.locator(".keycap, section.keys").count(), 0, `${where}: keys`);
}

// monogram says each selector's first match is set in the loaded pixel font.
export async function monogram(page: Page, selectors: string[]): Promise<void> {
  for (const selector of selectors) {
    await page.waitForSelector(selector);
    const got = await page.locator(selector).first().evaluate(async (el) => {
      await document.fonts.ready;
      return {
        family: getComputedStyle(el).fontFamily.split(",")[0].trim().replace(/["']/g, ""),
        loaded: [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "monogram" && f.status === "loaded"),
      };
    });
    eq(got, { family: "monogram", loaded: true }, `font of ${selector}`);
  }
}
