// inspector_drive.ts: the sidebar's four zones across the asset types, and
// the expanded viewer. inspector.test.ts runs it; the page is
// inventory_page.ts's, and in it:
//
//	.viewer.image|audio|font|model|none   in the preview, and in section.asset
//	.viewer.audio .progress[role=slider][aria-label=seek] .played, and its <audio>
//	buttons by name: expand, collapse, play/pause, loop, copy, put in bag,
//	take out, add tags, remove <tag>
//	toolbar: .scale, .time, input.sample-input[aria-label="sample text"],
//	button[aria-label=clip]; a refused edit is said in a [role="alert"] toast
import type { Page } from "playwright-core";
import { boxOf, button, check, eq, hitID, pick, run, zone } from "./inventory_page";

const chosen = `${zone("sidebar")} section.chosen`;
const part = (name: string) => `${chosen} [data-part="${name}"]`;
const textOf = async (page: Page, selector: string) => ((await page.locator(selector).textContent()) ?? "").trim();
const marks = async (page: Page) => (await page.locator(`${part("identity")} .mark:not(.tag)`).allTextContents()).map((m) => m.trim());
const gemOf = (url: string) => hitID(url, "pickup", "Sprites/pickup_gem_blue.png");

async function zonesAcrossTypes(page: Page, url: string): Promise<void> {
  const assets: [string, string, string][] = [
    ["image", "pickup", await gemOf(url)],
    ["audio", "theme_long", await hitID(url, "theme_long", "Audio/theme_long.wav")],
    ["font", "pickup", await hitID(url, "pickup", "Fonts/pickup_pixel.ttf")],
    ["model", "clips", await hitID(url, "clips", "clips.glb")],
    ["none", "pickup", await hitID(url, "pickup", "Audio/pickup_sfx.flp")],
  ];
  let first = "";
  for (const [type, words, id] of assets) {
    await pick(page, url, words, id);
    await page.waitForSelector(`${part("preview")} .viewer.${type}`);
    const preview = await boxOf(page, part("preview"));
    const bar = await boxOf(page, part("toolbar"));
    const identity = await boxOf(page, part("identity"));
    const actions = await boxOf(page, part("actions"));
    eq([preview.width, preview.height], [300, 240], `${type}: preview`);
    eq(bar.height, 32, `${type}: toolbar height`);
    eq(actions.height, 36, `${type}: actions height`);
    check(bar.y >= preview.y + preview.height && identity.y >= bar.y + bar.height, `${type}: zones out of order`);
    check(actions.y + actions.height <= 876 && actions.y + actions.height >= 852, `${type}: actions are not pinned: ${actions.y}`);
    eq(await page.locator(`${part("preview")} :is(button, input, select, .scale, .time)`).count(), 0, `${type}: controls over the preview`);
    const places = JSON.stringify([preview, bar, identity.y, actions]);
    if (first === "") first = places;
    eq(places, first, `${type}: the zones moved`);
  }
}

async function image(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await pick(page, url, "pickup", gem);
  const img = page.locator(`${part("preview")} img`);
  await img.waitFor();
  eq(await img.evaluate((e) => getComputedStyle(e).imageRendering), "pixelated", "rendering");
  check(await page.locator(`${part("preview")} .viewer.image`).evaluate((e) => getComputedStyle(e).backgroundImage !== "none"), "no checkerboard");
  const scale = await textOf(page, `${part("toolbar")} .scale`);
  const n = Number(scale.match(/^×(\d+)$/)?.[1] ?? 0);
  eq((await img.boundingBox())!.width, 11 * n, `drawn width at ${scale}`);
  await button(page, "expand").waitFor();
  eq(await textOf(page, `${part("identity")} h2`), "pickup_gem_blue.png", "name");
  eq((await textOf(page, `${part("identity")} a.pack-link`)), "pickup", "pack link");
  const got = await marks(page);
  eq(got.length, 3, `marks ${got}`);
  check(got[0] === "11 × 9" && / B$| KB$/.test(got[1]) && got[2] === "CC0", `marks ${got}`);
  const pads = await page.locator(`${part("identity")} .mark:not(.tag)`).evaluateAll((els) => els.map((e) => getComputedStyle(e).padding));
  eq(pads, ["2px 7px", "2px 7px", "2px 7px"], "mark padding");
  await page.waitForSelector(`${part("identity")} .tag[data-tag="collectible"]`);
  eq(await page.locator(`${zone("sidebar")} dt`).count(), 0, "field labels");

  const svg = await hitID(url, "door", "Vector/door.svg");
  await pick(page, url, "door", svg);
  await page.waitForSelector(`${part("preview")} img[src$="${svg}"]`);
  eq(await page.locator(`${part("preview")} :is(object, iframe, embed, svg)`).count(), 0, "an svg as anything but <img>");
}

async function audio(page: Page, url: string): Promise<void> {
  const theme = await hitID(url, "theme_long", "Audio/theme_long.wav");
  const ranged: number[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(`/raw/${theme}`)) ranged.push(r.status());
  });
  await pick(page, url, "theme_long", theme);
  const player = `${part("preview")} .viewer.audio audio`;
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement | null)?.readyState! >= 1, player);
  const state = () => page.locator(player).evaluate((a) => ({ at: (a as HTMLAudioElement).currentTime, paused: (a as HTMLAudioElement).paused, loop: (a as HTMLAudioElement).loop }));
  check(/0:00 \/ 10:00/.test(await textOf(page, `${part("toolbar")} .time`)), "time");
  check((await marks(page)).includes("10:00"), "no duration mark");
  const wave = page.getByRole("slider", { name: "seek" });
  const box = (await wave.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement).currentTime > 200, player);
  check((await state()).at < 400, "seek past the middle");
  await page.waitForTimeout(200);
  const played = (await page.locator(`${part("preview")} .progress .played`).boundingBox())!.width / box.width;
  check(Math.abs(played - 0.5) < 0.05, `played share ${played}`);
  check(ranged.includes(206), `no range request: ${ranged}`);
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction((s) => (document.querySelector(s) as HTMLAudioElement).currentTime > 400, player);
  eq((await state()).loop, false, "loop at first");
  await button(page, "loop").click();
  eq([(await state()).loop, await button(page, "loop").getAttribute("aria-pressed")], [true, "true"], "loop on");
  await button(page, "play").click();
  await page.waitForFunction((s) => !(document.querySelector(s) as HTMLAudioElement).paused, player);
  await button(page, "pause").waitFor();
  const held = (await page.locator(player).elementHandle())!;
  await page.locator(".tile[data-id]").first().waitFor();
  await page.locator(`${zone("tabs")} [role="tab"][data-kind="image"]`).click();
  await page.waitForFunction((s) => document.querySelector(s) === null, player);
  eq(await held.evaluate((a) => (a as HTMLAudioElement).paused), true, "the sound after a tab drops it");
}

async function stops(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=theme_long`);
  await page.locator(".tile[data-id]").first().click();
  await button(page, "play").click();
  await button(page, "pause").waitFor();
  const held = (await page.locator(`${part("preview")} audio`).elementHandle())!;
  await page.locator("header.bar nav").getByRole("link", { name: "packs", exact: true }).click();
  await page.waitForSelector(".pack-row");
  eq(await held.evaluate((a) => (a as HTMLAudioElement).paused), true, "the sound after leaving for packs");
}

async function font(page: Page, url: string): Promise<void> {
  const id = await hitID(url, "pickup", "Fonts/pickup_pixel.ttf");
  await pick(page, url, "pickup", id);
  const samples = page.locator(`${part("preview")} .viewer.font .font-sample`);
  await samples.first().waitFor();
  const all = (await samples.allTextContents()).join("\n");
  check(all.includes("Aa Bb Cc") && all.includes("ABC") && all.includes("0123456789"), `specimen ${JSON.stringify(all)}`);
  await page.locator(`${part("toolbar")} input[aria-label="sample text"]`).fill("hola mundo");
  await page.waitForFunction((s) => document.querySelector(s)?.textContent?.includes("hola mundo"), `${part("preview")} .viewer.font`);
  check((await marks(page)).includes("ttf"), "no ttf mark");
}

async function model(page: Page, url: string): Promise<void> {
  const id = await hitID(url, "clips", "clips.glb");
  await pick(page, url, "clips", id);
  await page.waitForSelector(`${part("preview")} canvas`);
  const clip = page.locator(`${part("toolbar")} button[aria-label="clip"]`);
  await clip.waitFor();
  await clip.click();
  eq((await page.getByRole("option").allTextContents()).map((o) => o.trim()), ["Idle", "Walk"], "clips");
  await clip.click();
  await page.locator(`${part("toolbar")} button.play`).waitFor();
  await button(page, "loop").waitFor();
  await page.waitForFunction((s) => [...document.querySelectorAll(s)].some((m) => m.textContent?.trim() === "2 clips"), `${part("identity")} .mark`);
}

async function unpreviewed(page: Page, url: string): Promise<void> {
  const flp = await hitID(url, "pickup", "Audio/pickup_sfx.flp");
  await pick(page, url, "pickup", flp);
  eq(await textOf(page, `${part("preview")} .ext`), ".flp", "ext");
  eq(await page.locator(`${part("toolbar")} > *`).count(), 0, "an empty toolbar");
  await button(page, "put in bag").waitFor();
  const archive = await hitID(url, "pickup", "pickup_extra.unitypackage");
  await pick(page, url, "pickup", archive);
  eq(await textOf(page, `${part("preview")} .ext`), ".unitypackage", "ext");
  eq(await page.locator(`${chosen} :is(button.put-in-bag, .tag)`).count(), 0, "bag and tags of a file not indexed");
  eq(await button(page, "copy").count() + (await button(page, "add tags").count()), 0, "copy and add of a file not indexed");
}

async function bag(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await pick(page, url, "pickup", gem);
  const count = 'header.bar [data-counter="bag"] .counter-n';
  const at = await boxOf(page, part("actions"));
  await button(page, "copy").waitFor();
  await button(page, "put in bag").click();
  await button(page, "take out").waitFor();
  eq(await textOf(page, count), "1", "badge");
  eq(await boxOf(page, part("actions")), at, "actions");
  eq(await page.locator(`.tile.in-bag[data-id="${gem}"]`).count(), 1, "the slot's mark");
  await button(page, "take out").click();
  await button(page, "put in bag").waitFor();
  eq(await textOf(page, count), "0", "badge");
}

async function tags(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await pick(page, url, "pickup", gem);
  const tag = (t: string) => page.locator(`${part("identity")} .tag[data-tag="${t}"]`);
  const add = async (word: string) => {
    if (!(await page.locator(`${chosen} input.tag-input`).isVisible())) await button(page, "add tags").click();
    await page.locator(`${chosen} input.tag-input`).fill(word);
    await page.locator(`${chosen} input.tag-input`).press("Enter");
  };
  await add("cozy");
  await tag("cozy").waitFor();
  await button(page, "remove cozy").click();
  await tag("cozy").waitFor({ state: "detached" });
  await add("no-good");
  await page.locator(`[role="alert"]`, { hasText: "no-good" }).waitFor();
  eq(await tag("no-good").count(), 0, "a refused tag");
}

async function packLink(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  await pick(page, url, "pickup_gem", gem);
  await page.locator(`${part("identity")} a.pack-link`).click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("pack") === "assets/pickup.zip");
  await page.locator('header.bar .search button[data-token="pack"]', { hasText: "pickup" }).waitFor();
}

async function expand(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=cell`);
  await page.waitForSelector(".tile[data-id]");
  await page.locator(".grid").evaluate((g) => (g.scrollTop = 2_000));
  await page.waitForTimeout(300);
  const id = await page.evaluate(() => {
    const top = document.querySelector(".grid")!.getBoundingClientRect().top;
    return [...document.querySelectorAll(".tile[data-id]")].find((t) => t.getBoundingClientRect().top >= top)!.getAttribute("data-id")!;
  });
  await page.locator(`.tile[data-id="${id}"]`).click();
  const scroll = () => page.locator(".grid").evaluate((g) => g.scrollTop);
  const left = await scroll();
  await button(page, "expand").click();
  const shown = `${zone("inventory")} section.asset[data-id="${id}"]`;
  const viewer = await boxOf(page, `${shown} .viewer`);
  eq([viewer.width, viewer.height], [996, 666], "viewer");
  eq(new URL(page.url()).pathname, `/a/${id}`, "url");
  eq(await page.locator(`${part("preview")}, ${part("toolbar")}`).count(), 0, "the sidebar's preview while expanded");
  check(/^Cells\/cell_\d{5}\.png$/.test(await textOf(page, part("path"))), "the full relative path");
  await button(page, "put in bag").waitFor();
  const close = await boxOf(page, `${zone("inventory")} [aria-label="collapse"]`);
  check(close.y >= viewer.y + viewer.height, "the viewer's toolbar is under it");
  await button(page, "collapse").click();
  await page.waitForSelector(`.tile.selected[data-id="${id}"]`);
  await page.waitForTimeout(300);
  eq(new URL(page.url()).search, "?q=cell", "the search");
  eq(await scroll(), left, "scroll");
  await page.waitForSelector(`${part("preview")} img`);
}

async function direct(page: Page, url: string): Promise<void> {
  const theme = await hitID(url, "theme_long", "Audio/theme_long.wav");
  await page.goto(`${url}/a/${theme}`);
  await page.waitForSelector(`section.asset[data-id="${theme}"] .viewer.audio audio`, { state: "attached" });
  await page.waitForSelector(part("path"));
  eq(await textOf(page, part("path")), "Audio/theme_long.wav", "path");
  eq(await page.locator("audio:not(.player)").count(), 1, "one preview of the sound");
  await button(page, "collapse").click();
  await page.waitForSelector(".tile[data-id]");
  eq(new URL(page.url()).pathname, "/", "collapse from a loaded url");
}

async function keyboardAndCopy(page: Page, url: string): Promise<void> {
  const id = await gemOf(url);
  await pick(page, url, "pickup", id);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator(`${part("identity")} h2`).click({ clickCount: 3 });
  await page.keyboard.press("ControlOrMeta+C");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  eq(copied, "pickup_gem_blue.png", "copied name");
  await page.locator(`.tile[data-id="${id}"]`).click();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${id}"]`);

  const sound = await hitID(url, "theme_long", "Audio/theme_long.wav");
  await pick(page, url, "theme_long", sound);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector(".chosen audio")?.paused);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector(".chosen audio")?.paused);
  await page.keyboard.press("Alt+Space");
  check(await page.locator(".chosen audio").evaluate((el) => (el as HTMLAudioElement).paused), "modified space started playback");
  const input = page.locator('header input').first();
  await input.focus();
  await page.keyboard.press("Space");
  check(await page.locator(".chosen audio").evaluate((el) => (el as HTMLAudioElement).paused), "input space started playback");
  await page.locator(`.tile[data-id="${sound}"]`).click();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${sound}"]`);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector(".asset audio")?.paused);

  const video = await hitID(url, "categories", "preview.webm");
  await pick(page, url, "preview", video);
  await page.waitForSelector(".chosen video");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector(".chosen video")?.paused);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector(".chosen video")?.paused);
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${video}"]`);

  const model = await hitID(url, "clips", "clips.glb");
  await pick(page, url, "clips", model);
  const play = page.locator('.chosen button.play');
  await play.waitFor();
  const before = await play.getAttribute("aria-label");
  await page.keyboard.press("Space");
  check(await play.getAttribute("aria-label") !== before, "space did not toggle animation");
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${model}"]`);
}

await run({ keyboardAndCopy, zonesAcrossTypes, image, audio, stops, font, model, unpreviewed, bag, tags, packLink, expand, direct }, /400/);
