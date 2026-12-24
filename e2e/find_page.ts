// find_page.ts: what find_drive.ts and find_keep_drive.ts share about the
// find field as it searches while it is typed into: typing like a person
// (keys some ms apart), the searches the page asks, and the page read back.
// nothing here runs on import: a drive file runs its scenario when loaded.
//
// the page, beyond screen_drive.ts's map:
//
//	header input[type=search]   find: the grid follows it as it is typed
//	main .panel .count          the heading: "n found", or "n assets"
//	.grid .tile[data-id]        a slot; .selected the selected one
//	button.tab[data-kind]       aria-selected="true" the active tab
//	.tag-mark[data-tag]         the search's tag, removable
//	select.pack-filter          the pack select
import type { Page } from "playwright-core@1.56.1";

// GAP is the ms between two keys of a burst: a person typing quickly. the
// pause find waits for is longer than it, so a burst asks one search.
export const GAP = 40;

// FOLLOW is the most ms the url may take to follow find after the last key.
export const FOLLOW = 1_000;

export const FIND = 'header input[type="search"]';

// Found is the page as read after a step.
export interface Found {
  url: string; // pathname + search
  value: string; // find's value
  caret: number; // find's selectionStart
  focused: boolean; // find holds the focus
  heading: string; // main .panel .count's text, "" when none
  tiles: number; // .tile[data-id] in the dom
  kinds: string[]; // the distinct data-kind of the tiles
  selected: string[]; // .tile.selected data-ids
  scroll: number; // .grid's scrollTop
  tab: string; // the active tab's data-kind, "" when none
  marks: string[]; // .tag-mark data-tags
  bag: string; // the bag counter's number
  history: number; // history.length
}

export async function read(page: Page): Promise<Found> {
  return page.evaluate((find) => {
    const f = document.querySelector<HTMLInputElement>(find);
    const tiles = [...document.querySelectorAll(".tile[data-id]")];
    return {
      url: location.pathname + location.search,
      value: f?.value ?? "",
      caret: f?.selectionStart ?? -1,
      focused: f !== null && document.activeElement === f,
      heading: (document.querySelector("main .panel .count")?.textContent ?? "").trim(),
      tiles: tiles.length,
      kinds: [...new Set(tiles.map((t) => t.getAttribute("data-kind") ?? ""))],
      selected: [...document.querySelectorAll(".tile.selected")].map((e) => e.getAttribute("data-id") ?? ""),
      scroll: document.querySelector(".grid")?.scrollTop ?? -1,
      tab: document.querySelector('button.tab[aria-selected="true"]')?.getAttribute("data-kind") ?? "",
      marks: [...document.querySelectorAll(".tag-mark")].map((e) => e.getAttribute("data-tag") ?? ""),
      bag: (document.querySelector("header.bar [data-counter=bag] .counter-n")?.textContent ?? "").trim(),
      history: history.length,
    };
  }, FIND);
}

// asked records the words of every first page of /api/search the page asks
// from now on (a page past the first carries after=).
export function asked(page: Page): string[] {
  const words: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/search" && !u.searchParams.has("after")) words.push(u.searchParams.get("q") ?? "");
  });
  return words;
}

// retype clicks find, selects what it holds and types words over it, GAP
// ms apart (gap 0: at once); "" clears it with a backspace.
export async function retype(page: Page, words: string, gap = GAP): Promise<void> {
  await page.locator(FIND).click();
  await page.keyboard.press("ControlOrMeta+a");
  if (words === "") await page.keyboard.press("Backspace");
  else await page.keyboard.type(words, { delay: gap });
}

// typeOn types words where find's caret is, GAP ms apart.
export async function typeOn(page: Page, words: string, gap = GAP): Promise<void> {
  await page.keyboard.type(words, { delay: gap });
}

// followed waits until the url's q is words and says how many ms that took
// from now, or -1 when it did not within wait ms.
export async function followed(page: Page, words: string, wait = 3_000): Promise<number> {
  const from = Date.now();
  const ok = await page
    .waitForFunction((w) => location.pathname === "/" && new URLSearchParams(location.search).get("q") === w, words, { timeout: wait })
    .then(() => true, () => false);
  return ok ? Date.now() - from : -1;
}

// headed waits until the heading matches want (a regexp's source), or the
// wait ends.
export async function headed(page: Page, want: string, wait = 5_000): Promise<void> {
  await page
    .waitForFunction((w) => new RegExp(w).test((document.querySelector("main .panel .count")?.textContent ?? "").trim()), want, { timeout: wait })
    .catch(() => undefined);
}

// tiles waits until the grid holds n slots.
export async function tiles(page: Page, n: number): Promise<void> {
  await page.waitForFunction((n) => document.querySelectorAll(".tile[data-id]").length === n, n);
}

// back goes back in history and waits for the url to change.
export async function back(page: Page): Promise<void> {
  const from = await page.evaluate(() => location.pathname + location.search);
  await page.evaluate(() => history.back());
  await page.waitForFunction((f) => location.pathname + location.search !== f, from, { timeout: 3_000 }).catch(() => undefined);
  await page.waitForTimeout(300);
}
