// thumb3d_drive.ts: visits the grid of thumb3d.test.ts's models twice in the
// chromium headless shell and prints one json report on stdout. it reports
// what it saw even when no thumbnail ever appears, so each test says what is
// missing.
//
//	BURK_BROWSER=<ws> bun run e2e/thumb3d_drive.ts <url>
import { chromium, type Browser, type Page } from "playwright-core";
import { join } from "node:path";
import { viewport } from "./asset_page";

export interface Tile {
  name: string;
  id: string;
  img: string; // the loaded thumbnail's path, "" with none
  face: string; // the face's text
}

export interface Picture {
  name: string;
  type: string;
  width: number;
  height: number;
  filled: number; // the share of pixels unlike the corner's
  sha256: string; // of its file
}

export interface Visit {
  tiles: Tile[];
  bundle: number; // requests of viewer3d.js
  contexts: number; // webgl contexts made
  uploads: { id: string; status: number }[];
  raw: string[]; // ids asked of /raw
  uncaught: string[];
}

export interface Thumbs3d {
  plainBundle: number; // requests of viewer3d.js by a search with no model
  first: Visit & { pictures: Picture[] };
  second: Visit;
}

export interface Report {
  errors: string[];
  failure: string;
  result: Thumbs3d | null;
}

const [url] = process.argv.slice(2);
const report: Report = { errors: [], failure: "", result: null };
const BUNDLE = "/static/viewer3d.js";

type Seen = Omit<Visit, "tiles" | "contexts">;

async function fresh(browser: Browser): Promise<{ page: Page; seen: Seen }> {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5_000);
  const seen: Seen = { bundle: 0, uploads: [], raw: [], uncaught: [] };
  page.on("pageerror", (e) => seen.uncaught.push(e.message));
  // an uncached thumbnail's 404 and a corrupt model may be logged; a broken
  // policy may not.
  page.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("Content Security Policy")) report.errors.push(`console: ${m.text()}`);
  });
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path === BUNDLE) seen.bundle++;
    if (path.startsWith("/raw/")) seen.raw.push(path.slice("/raw/".length));
  });
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.request().method() === "PUT" && path.startsWith("/api/thumbs/")) seen.uploads.push({ id: path.slice("/api/thumbs/".length), status: r.status() });
  });
  // every webgl context the page makes, on a canvas in the dom or off it.
  await page.addInitScript(() => {
    const made = new Set<unknown>();
    Reflect.set(window, "burkGL", made);
    const kinds: { prototype: object }[] = [HTMLCanvasElement];
    if (typeof OffscreenCanvas !== "undefined") kinds.push(OffscreenCanvas);
    for (const kind of kinds) {
      const get = Reflect.get(kind.prototype, "getContext") as (this: unknown, ...args: unknown[]) => unknown;
      Reflect.set(kind.prototype, "getContext", function (this: unknown, ...args: unknown[]) {
        const context = get.apply(this, args);
        if (String(args[0]).startsWith("webgl") && context !== null) made.add(context);
        return context;
      });
    }
  });
  return { page, seen };
}

const contexts = (page: Page) => page.evaluate(() => (Reflect.get(window, "burkGL") as Set<unknown>).size);

const tiles = (page: Page): Promise<Tile[]> =>
  page.locator(".tile[data-id]").evaluateAll((els) =>
    els
      .map((tile) => {
        const img = tile.querySelector<HTMLImageElement>(".face img");
        const loaded = img !== null && img.complete && img.naturalWidth > 0;
        return {
          name: tile.querySelector(".name")?.textContent ?? "",
          id: tile.getAttribute("data-id") ?? "",
          img: loaded ? new URL(img.src).pathname : "",
          face: (tile.querySelector(".face")?.textContent ?? "").trim(),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

// thumbnailed waits for n tiles to show a loaded image, at most ms; a page
// where they never do is reported as it is.
async function thumbnailed(page: Page, n: number, ms: number): Promise<void> {
  await page
    .waitForFunction(
      (want) => [...document.querySelectorAll<HTMLImageElement>(".tile .face img")].filter((i) => i.complete && i.naturalWidth > 0).length >= want,
      n,
      { timeout: ms },
    )
    .catch((e: unknown) => {
      if (!(e instanceof Error && e.name === "TimeoutError")) throw e;
    });
}

async function pictureOf(page: Page, tile: Tile): Promise<Picture> {
  const got = await page.evaluate(async (path) => {
    const res = await fetch(path);
    const blob = await res.blob();
    const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].join();
    const image = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const px = ctx.getImageData(0, 0, image.width, image.height).data;
    let filled = 0;
    for (let i = 0; i < px.length; i += 4) {
      if ([0, 1, 2, 3].reduce((sum, c) => sum + Math.abs(px[i + c] - px[c]), 0) > 30) filled++;
    }
    return { type: res.headers.get("content-type") ?? "", width: image.width, height: image.height, filled: filled / (px.length / 4), sha256 };
  }, tile.img);
  return { name: tile.name, ...got };
}

async function run(browser: Browser): Promise<Thumbs3d> {
  const plain = await fresh(browser);
  await plain.page.goto(`${url}/?q=door`);
  await plain.page.waitForSelector(".tile[data-id]");
  await plain.page.waitForLoadState("networkidle");
  await plain.page.close();

  const one = await fresh(browser);
  await one.page.goto(`${url}/?q=thumbs3d`);
  await one.page.waitForSelector(".tile[data-id]");
  await thumbnailed(one.page, 7, 10_000);
  // the corrupt one has had its turn, and nothing more follows.
  await one.page.waitForLoadState("networkidle");
  await one.page.waitForTimeout(500);
  await one.page.screenshot({ path: join(process.env.BURK_E2E_SHOTS!, "first.png") });
  const first: Thumbs3d["first"] = { tiles: await tiles(one.page), contexts: await contexts(one.page), ...one.seen, pictures: [] };
  for (const tile of first.tiles) if (tile.img !== "") first.pictures.push(await pictureOf(one.page, tile));
  await one.page.close();

  const two = await fresh(browser);
  await two.page.goto(`${url}/?q=good`);
  await two.page.waitForSelector(".tile[data-id]");
  await thumbnailed(two.page, 7, 3_000);
  await two.page.waitForLoadState("networkidle");
  await two.page.waitForTimeout(300);
  await two.page.screenshot({ path: join(process.env.BURK_E2E_SHOTS!, "second.png") });
  const second: Visit = { tiles: await tiles(two.page), contexts: await contexts(two.page), ...two.seen };
  await two.page.close();
  return { plainBundle: plain.seen.bundle, first, second };
}

const browser = await chromium.connect(process.env.BURK_BROWSER!);
try {
  report.result = await run(browser);
} catch (e) {
  report.failure = e instanceof Error ? e.message : String(e);
} finally {
  await browser.close();
}
console.log(JSON.stringify(report));
