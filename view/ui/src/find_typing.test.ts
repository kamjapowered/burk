// find searches as it is typed into (find_typing.ts): what is searched on
// each screen, and how a burst of typing makes one history entry.
import { describe, expect, test } from "bun:test";
import { createFindTyping, typedQuery } from "./find_typing";

describe("typedQuery", () => {
  test("keeps what the screen searches, the words changed", () => {
    const cases: [string, string, string, string, object][] = [
      ["the_search_keeps_kind_pack_and_tag", "/", "?q=cell&kind=audio&pack=p&tag=ui", "door", { q: "door", kind: "audio", pack: "p", tags: ["ui"] }],
      ["the_search_keeps_multiple_tags", "/", "?q=cell&tag=audio&tag=sfx", "door", { q: "door", tags: ["audio", "sfx"] }],
      ["the_start", "/", "", "door", { q: "door" }],
      ["an_emptied_find", "/", "?q=cell", "", { q: "" }],
      ["a_pack_page_searches_its_pack", "/p/assets%2Fgrid.zip", "", "door", { q: "door", pack: "assets/grid.zip" }],
      ["a_pack_page_keeps_its_tab", "/p/assets%2Fgrid.zip", "?kind=image", "door", { q: "door", pack: "assets/grid.zip", kind: "image" }],
      ["an_asset_searches_everything", "/a/abc", "", "door", { q: "door" }],
      ["the_export_screen_searches_everything", "/export", "", "door", { q: "door" }],
    ];
    for (const [name, path, search, words, want] of cases) expect([name, typedQuery(path, search, words)]).toEqual([name, want]);
  });
});

// a fake page: the url shown and every route, pushed or replaced.
function fakePage(start: string) {
  const page = { url: start, routes: [] as string[] };
  const typing = createFindTyping(
    {
      here: () => {
        const at = page.url.indexOf("?");
        return at < 0 ? { pathname: page.url, search: "" } : { pathname: page.url.slice(0, at), search: page.url.slice(at) };
      },
      show: (path, replace) => {
        page.url = path;
        page.routes.push(`${replace ? "replace" : "push"} ${path}`);
        typing.end();
      },
    },
    5,
  );
  return { page, typing };
}

const pause = () => new Promise((ok) => setTimeout(ok, 20));

describe("createFindTyping", () => {
  test("a burst asks once, after the pause, for the last words", async () => {
    const { page, typing } = fakePage("/?q=pickup");
    for (const w of ["d", "do", "doo", "door"]) typing.typed(w);
    expect(page.routes).toEqual([]);
    await pause();
    expect(page.routes).toEqual(["push /?q=door"]);
  });

  test("the burst's first search pushes, the later ones replace", async () => {
    const { page, typing } = fakePage("/");
    typing.typed("do");
    await pause();
    typing.typed("door");
    await pause();
    expect(page.routes).toEqual(["push /?q=do", "replace /?q=door"]);
  });

  test("another route ends the burst and drops the pause", async () => {
    const { page, typing } = fakePage("/");
    typing.typed("do");
    await pause();
    typing.typed("door");
    typing.end();
    await pause();
    typing.typed("doors");
    await pause();
    expect(page.routes).toEqual(["push /?q=do", "push /?q=doors"]);
  });

  test("enter searches at once, drops the pause, replaces the burst and ends it", async () => {
    const { page, typing } = fakePage("/");
    typing.typed("do");
    await pause();
    typing.typed("door");
    typing.entered("door");
    await pause();
    typing.typed("doors");
    await pause();
    expect(page.routes).toEqual(["push /?q=do", "replace /?q=door", "push /?q=doors"]);
  });

  test("typed words that change nothing show nothing; entered, they search in place", async () => {
    const { page, typing } = fakePage("/?q=door");
    typing.typed("door");
    await pause();
    typing.entered("door");
    expect(page.routes).toEqual(["replace /?q=door"]);
  });
});
