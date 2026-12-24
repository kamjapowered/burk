// asset_page.ts: what viewer_drive.ts and asset_side_drive.ts share about
// the asset page (/a/<id>, decisions/0013, docs/design.md): finding an
// asset's id, opening its page, the tokens, boxes and the page's errors.
// nothing here runs on import: a drive file runs its scenario when loaded.
//
// the page, as both drives read it:
//
//	section.asset[data-id=<id>]        the asset page: the main panel and
//	                                   the side, both inside it
//	  .panel.frame                     the main panel
//	    .heading h2                    the file's name; an image's .heading
//	                                   also holds .scale, "×k"
//	    .message                       the error line, under the heading:
//	                                   the one .message of the page, empty
//	                                   while nothing went wrong, in --accent
//	    .viewer.frame.<kind>           the viewer: image, audio, font or none
//	  aside.side                       the side column, 336 px: framed
//	                                   sections, each an h2
//	    section.asset-pack.frame       the pack: h2 its name (a .sprite-jar
//	                                   beside it), dl.facts (dt, dd), then
//	                                   button.put-in-bag and a.open-pack
//	    section.tags.frame             h2 "tags", a .tag.mark.frame[data-tag]
//	                                   each, and a label.field "add" holding
//	                                   input.tag-input and a keycap "enter"
//	    section.keys.frame             h2 "keys", a .key per key: its .keycap
//	                                   and what it does
import type { ConsoleMessage, Page } from "playwright-core";

// Box is an element's bounding box, in css px.
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Tokens are the 11 tokens as rgb(), as the page computes them.
export type Tokens = Record<string, string>;

// the figma frames' size.
export const viewport = { width: 1440, height: 900 };

// idOf asks the server at url for the id of the asset at path in pack
// among the hits of words.
export async function idOf(url: string, words: string, pack: string, path: string): Promise<string> {
  const res = await fetch(`${url}/api/search?q=${encodeURIComponent(words)}&limit=200`);
  const body = (await res.json()) as { hits: { id: string; pack: string; path: string }[] };
  const hit = body.hits.find((h) => h.pack === pack && h.path === path);
  if (hit === undefined) throw new Error(`no asset ${pack}!/${path} among the hits of ${words}`);
  return hit.id;
}

// openAsset loads the asset page of id and waits for its pack's facts.
export async function openAsset(page: Page, url: string, id: string): Promise<void> {
  await page.goto(`${url}/a/${id}`);
  await page.waitForSelector(`section.asset[data-id="${id}"] aside.side section.asset-pack dl.facts dd`);
}

export async function tokens(page: Page): Promise<Tokens> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const name of ["bg", "surface", "tile", "check", "edge", "ink", "muted", "accent", "on-accent", "new", "there"]) {
      const probe = document.createElement("div");
      probe.style.color = `var(--${name})`;
      document.body.appendChild(probe);
      out[name] = getComputedStyle(probe).color;
      probe.remove();
    }
    return out;
  });
}

// boxOf is the first match of selector's box, all -1 when there is none.
export async function boxOf(page: Page, selector: string): Promise<Box> {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return { x: -1, y: -1, width: -1, height: -1 };
  const b = await loc.boundingBox();
  return { x: b?.x ?? -1, y: b?.y ?? -1, width: b?.width ?? -1, height: b?.height ?? -1 };
}

// textOf is the trimmed text of selector's first match, "" when none.
export async function textOf(page: Page, selector: string): Promise<string> {
  const loc = page.locator(selector).first();
  if ((await loc.count()) === 0) return "";
  return ((await loc.textContent()) ?? "").trim();
}

// keysOf are the side's keys: each .key's keycap, then what it does.
export async function keysOf(page: Page): Promise<[string, string][]> {
  return page.locator("section.asset aside.side section.keys .key").evaluateAll((els) =>
    els.map((k): [string, string] => {
      const cap = (k.querySelector(".keycap")?.textContent ?? "").trim();
      const all = (k.textContent ?? "").trim();
      return [cap, all.slice(all.indexOf(cap) + cap.length).trim()];
    }),
  );
}

// bagCount is the bar's bag counter.
export async function bagCount(page: Page): Promise<string> {
  return textOf(page, 'header.bar [data-counter="bag"] .counter-n');
}

// thumbMiss says whether m is the browser's own line for a /thumb it was
// answered 404: an uncached 3d thumbnail, which the grid then renders.
export function thumbMiss(m: ConsoleMessage): boolean {
  const at = m.location().url;
  return at !== "" && new URL(at).pathname.startsWith("/thumb/") && m.text().includes("404");
}

// watch records the page's script and console errors into errors, but
// for a thumbMiss and a console line that allowed matches (an answer the page asked for and
// was refused, which the browser logs itself).
export function watch(page: Page, errors: string[], allowed: RegExp | null = null): void {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error" || thumbMiss(m)) return;
    if (allowed !== null && allowed.test(m.text())) return;
    errors.push(`console: ${m.text()}`);
  });
}
