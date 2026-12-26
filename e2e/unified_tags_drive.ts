// unified_tags_drive.ts: browser checks for unified tags in burk serve:
// tagging an image with audio moves it into the audio tab without double-
// counting all, clicking tag-strip chips composes repeatable [tag ×] tokens
// with tabs, and the asset sidebar renders read-only derived tags alongside
// removable owner tags. unified_tags.test.ts runs it.
import type { Page } from "playwright-core";
import { button, check, eq, hitID, pick, run, zone } from "./inventory_page";

const chosen = `${zone("sidebar")} section.chosen`;
const part = (name: string) => `${chosen} [data-part="${name}"]`;

async function tabCount(page: Page, kind: string): Promise<number> {
  const raw = (await page.locator(`${zone("tabs")} [role="tab"][data-kind="${kind}"] .tab-count`).textContent()) ?? "";
  return Number(raw.replaceAll(",", "").trim());
}

async function tagImageAudio(page: Page, url: string): Promise<void> {
  const gem = await hitID(url, "pickup", "Sprites/pickup_gem_blue.png");
  await pick(page, url, "pickup", gem);
  const beforeAll = await tabCount(page, "all");
  const beforeAudio = await tabCount(page, "audio");

  await button(page, "add tags").click();
  await page.locator(`${chosen} input.tag-input`).fill("audio");
  await page.locator(`${chosen} input.tag-input`).press("Enter");
  await page.waitForSelector(`${part("identity")} .tag[data-tag="audio"]:not([data-derived])`);

  // audio tab count increments live without double-counting all.
  await page.waitForFunction(
    ([wantAudio, wantAll]) => {
      const read = (k: string) => Number((document.querySelector(`[data-zone="tabs"] [role="tab"][data-kind="${k}"] .tab-count`)?.textContent ?? "").replaceAll(",", "").trim());
      return read("audio") === wantAudio && read("all") === wantAll;
    },
    [beforeAudio + 1, beforeAll],
  );

  // clicking audio tab lists the image under audio.
  await page.locator(`${zone("tabs")} [role="tab"][data-kind="audio"]`).click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "audio");
  await page.waitForSelector(`.tile[data-id="${gem}"]`);
}

async function tagStripAndTokens(page: Page, url: string): Promise<void> {
  await page.goto(`${url}/?q=pickup`);
  await page.waitForSelector('.tag-strip .tag-chip[data-tag="sfx"]');
  const stripText = (await page.locator(".tag-strip").innerText()) ?? "";
  check(!stripText.includes("·"), `tag-strip has middot: ${JSON.stringify(stripText)}`);

  // compose audio tab + sfx + retro chips.
  await page.locator(`${zone("tabs")} [role="tab"][data-kind="audio"]`).click();
  await page.waitForFunction(() => new URLSearchParams(location.search).get("kind") === "audio");

  await page.locator('.tag-strip .tag-chip[data-tag="sfx"]').click();
  await page.waitForSelector('.tag-strip .tag-chip[data-tag="sfx"][aria-pressed="true"]');
  await page.waitForSelector('header.bar .search button[data-token="tag"][data-tag="sfx"]');
  check(new URLSearchParams(new URL(page.url()).search).getAll("tag").includes("sfx"), "sfx in url");

  await page.locator('.tag-strip .tag-chip[data-tag="retro"]').click();
  await page.waitForSelector('.tag-strip .tag-chip[data-tag="retro"][aria-pressed="true"]');
  await page.waitForSelector('header.bar .search button[data-token="tag"][data-tag="retro"]');
  const bothTags = new URLSearchParams(new URL(page.url()).search).getAll("tag");
  check(bothTags.includes("sfx") && bothTags.includes("retro"), `both tags in url: ${JSON.stringify(bothTags)}`);

  // clicking × on sfx removes only sfx, keeping retro and kind=audio.
  await page.locator('header.bar .search button[data-token="tag"][data-tag="sfx"]').click();
  await page.waitForFunction(() => {
    const p = new URLSearchParams(location.search);
    return p.get("kind") === "audio" && JSON.stringify(p.getAll("tag")) === JSON.stringify(["retro"]);
  });
  eq(await page.locator('header.bar .search button[data-token="tag"][data-tag="sfx"]').count(), 0, "sfx token removed");
  eq(await page.locator('header.bar .search button[data-token="tag"][data-tag="retro"]').count(), 1, "retro token kept");
}

async function sidebarDerivedTags(page: Page, url: string): Promise<void> {
  const coin = await hitID(url, "pickup", "Audio/pickup_coin_01.ogg");
  await pick(page, url, "pickup", coin);

  const owner = page.locator(`${part("identity")} .tag[data-tag="retro"]`);
  await owner.waitFor();
  eq(await owner.getAttribute("data-derived"), null, "owner tag is not derived");
  eq(await owner.locator(".tag-remove").count(), 1, "owner tag has remove button");

  for (const word of ["audio", "sfx"]) {
    const derived = page.locator(`${part("identity")} .tag[data-tag="${word}"][data-derived="true"]`);
    await derived.waitFor();
    eq(await derived.getAttribute("title"), "derived tag", `${word} title`);
    eq(await derived.locator(".tag-remove").count(), 0, `${word} has no remove button`);
  }

  // clicking derived content tag navigates to ?tag=sfx.
  await page.locator(`${part("identity")} .tag[data-tag="sfx"][data-derived="true"] a.tag-search`).click();
  await page.waitForFunction(() => JSON.stringify(new URLSearchParams(location.search).getAll("tag")) === JSON.stringify(["sfx"]));
  await page.waitForSelector('header.bar .search button[data-token="tag"][data-tag="sfx"]');

  // clicking derived kind tag navigates to ?kind=audio.
  await pick(page, url, "pickup", coin);
  await page.locator(`${part("identity")} .tag[data-tag="audio"][data-derived="true"] a.tag-search`).click();
  await page.waitForSelector(`${zone("tabs")} [role="tab"][data-kind="audio"][aria-selected="true"]`);
  eq(new URLSearchParams(new URL(page.url()).search).get("kind"), "audio", "kind=audio in url");
}

await run({ tagImageAudio, tagStripAndTokens, sidebarDerivedTags });
