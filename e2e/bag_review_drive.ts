// bag_review_drive.ts: the bag's to review tab; bag_page.ts says what it
// reads. bag_review.test.ts runs it and made the shortlists: level-one (with
// a note: coin, heart, gem, the ogg rejected, the font), steps (no note:
// footstep, gem) and old, closed. argv: url, scenario.
import { join } from "node:path";
import type { Page } from "playwright-core";
import { bare, inventory, monogram, sidebar, tabAt, tabsAre, zonesHold } from "./bag_page";
import { boxOf, button, check, eq, hitID, pick, run } from "./inventory_page";

const frames = join(import.meta.dir, "shots", "m22.3-live");
const group = (name: string) => `${inventory} section[data-shortlist="${name}"]`;
const tile = (name: string, id: string) => `${group(name)} .tile[data-id="${id}"]`;
const chosen = `${sidebar} section.chosen`;
const actions = `${chosen} [data-part="actions"]`;

const gemOf = (url: string) => hitID(url, "pickup_gem_blue", "Sprites/pickup_gem_blue.png");
const heartOf = (url: string) => hitID(url, "pickup_heart", "Sprites/pickup_heart.png");
const oggOf = (url: string) => hitID(url, "pickup_coin_01", "Audio/pickup_coin_01.ogg");
const fontOf = (url: string) => hitID(url, "pickup_pixel", "Fonts/pickup_pixel.ttf");

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url + "/shortlists");
  await page.waitForSelector(group("level-one"));
  await page.waitForSelector(group("steps"));
}

// choose clicks id's tile in the list name and waits for its sidebar.
async function choose(page: Page, name: string, id: string): Promise<void> {
  await page.locator(tile(name, id)).click();
  await page.waitForSelector(`${chosen}[data-id="${id}"] [data-part="actions"]`);
}

const namesIn = (page: Page, name: string) =>
  page.locator(`${group(name)} .tile .name`).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));

const dimmed = (page: Page, name: string, id: string) =>
  page.locator(tile(name, id)).evaluate((e) => ({ rejected: e.classList.contains("rejected"), faded: Number(getComputedStyle(e).opacity) < 1 }));

async function groups(page: Page, url: string): Promise<void> {
  await open(page, url);
  await zonesHold(page, "to review");
  await tabsAre(page, "to review", 0, 7);
  eq(await page.locator(`${inventory} section[data-shortlist]`).count(), 2, "open lists only");
  for (const name of ["level-one", "steps"]) {
    eq((await page.locator(group(name)).getByRole("heading").textContent())?.trim(), name, "heading");
  }
  eq((await page.locator(`${group("level-one")} .note`).textContent())?.trim(), "gems and coins for level one", "note");
  eq(await page.locator(`${group("steps")} .note`).count(), 0, "no note, no note line");
  const head = await boxOf(page, `${group("level-one")} :is(h2, h3)`);
  const note = await boxOf(page, `${group("level-one")} .note`);
  const first = await boxOf(page, `${group("level-one")} .tile .face`);
  check(note.y >= head.y + head.height && first.y >= note.y + note.height, "heading, note, slots in that order");
  eq([first.width, first.height], [128, 128], "slot");
  eq(await namesIn(page, "level-one"), ["pickup_coin.png", "pickup_heart.png", "pickup_gem_blue.png", "pickup_coin_01.ogg", "pickup_pixel.ttf"], "items in order");
  eq(await namesIn(page, "steps"), ["footstep_grass.wav", "pickup_gem_blue.png"], "items in order");
  eq(await dimmed(page, "level-one", await oggOf(url)), { rejected: true, faded: true }, "a rejected item is dimmed");
  eq(await dimmed(page, "level-one", await gemOf(url)), { rejected: false, faded: false }, "a pending item is not");
  eq(await page.locator(`${inventory} :is(select, input)`).count(), 0, "no dropdown or checkbox");
  eq(await page.locator(".audition, .shortlists, .shortlist-list").count(), 0, "the old shortlist screens");
  await monogram(page, [`${tabAt("to review")} .tab-label`, `${group("level-one")} :is(h2, h3)`]);
  await choose(page, "level-one", await gemOf(url));
  await monogram(page, [`${actions} button`]);
  await bare(page, "to review");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: join(frames, `${scheme}-bag-to-review.png`) });
  }
}

async function inspector(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  const parts = async () => {
    const out = [];
    for (const part of ["preview", "toolbar", "actions"]) out.push(await boxOf(page, `${chosen} [data-part="${part}"]`));
    const id = await boxOf(page, `${chosen} [data-part="identity"]`);
    return [...out, [id.x, id.y, id.width]];
  };
  await pick(page, url, "pickup", gem);
  const onAssets = await parts();
  await open(page, url);
  await choose(page, "level-one", gem);
  eq(await parts(), onAssets, "the four zones are where assets has them");
  eq(await page.locator(`${actions} button`).evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim())), ["pick", "reject"], "actions");
  eq(await page.locator(`${sidebar} button.put-in-bag`).count(), 0, "put in bag");
  eq(await page.locator(`${chosen} h2`).first().textContent(), "pickup_gem_blue.png", "name");
  eq(await page.locator(`${inventory} .tile.selected`).count(), 1, "one slot selected, though the gem is in two lists");
  await choose(page, "level-one", await oggOf(url));
  await page.waitForSelector(`${chosen} [data-part="preview"] .viewer.audio`);
  await choose(page, "level-one", await fontOf(url));
  await page.waitForSelector(`${chosen} [data-part="preview"] .viewer.font`);
}

// statusIs waits until the server holds want for id in the list name.
async function statusIs(page: Page, name: string, id: string, want: string): Promise<void> {
  await page.waitForFunction(async ([name, id, want]) => {
    const body = (await (await fetch(`/api/shortlists/${name}`)).json()) as { shortlist: { items: { id: string; status: string }[] } };
    return body.shortlist.items.find((i) => i.id === id)?.status === want;
  }, [name, id, want] as const);
}

const bag = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("burk.selection") ?? "[]") as string[]);

async function decisions(page: Page, url: string): Promise<void> {
  const gem = await gemOf(url);
  const heart = await heartOf(url);
  await open(page, url);
  await choose(page, "steps", gem);
  await button(page, "pick").click();
  await statusIs(page, "steps", gem, "picked");
  await statusIs(page, "level-one", gem, "pending");
  await tabsAre(page, "to review", 1, 7);
  eq(await bag(page), [gem], "pick puts it in selected");
  await page.waitForSelector(`${tile("steps", gem)}.in-bag`);
  await button(page, "pick").click();
  eq(await bag(page), [gem], "picked twice is in once");

  await choose(page, "level-one", heart);
  await button(page, "reject").click();
  await statusIs(page, "level-one", heart, "rejected");
  await page.waitForSelector(`${tile("level-one", heart)}.rejected`);
  eq(await dimmed(page, "level-one", heart), { rejected: true, faded: true }, "reject dims the slot");
  eq(await bag(page), [gem], "reject adds nothing");

  await page.reload();
  await page.waitForSelector(`${tile("level-one", heart)}.rejected`);
  await choose(page, "level-one", heart);
  await button(page, "pick").click();
  await statusIs(page, "level-one", heart, "picked");
  await page.waitForSelector(`${tile("level-one", heart)}:not(.rejected)`);
  eq(await bag(page), [gem, heart], "a rejected item picked after all");
  await tabsAre(page, "to review", 2, 7);

  await page.locator(tabAt("selected")).click();
  await page.waitForSelector(`${inventory} .tray-item[data-id="${heart}"]`);
  eq(await page.locator(`${inventory} .tray-item[data-id]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-id"))), [gem, heart], "selected rows");
}

async function keyboard(page: Page, url: string): Promise<void> {
  const id = await hitID(url, "footstep_grass", "Audio/footstep_grass.wav");
  await open(page, url);
  await choose(page, "steps", id);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !document.querySelector<HTMLAudioElement>(".chosen audio")?.paused);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => document.querySelector<HTMLAudioElement>(".chosen audio")?.paused);
  await page.keyboard.press("Enter");
  await page.waitForSelector(`section.asset[data-id="${id}"]`);
}

await run({ groups, inspector, keyboard, decisions });
