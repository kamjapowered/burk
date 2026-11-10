// the search bar: its search in the url, the count, the kind chips and the
// pack filter, against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { KINDS, type Pack, type SearchQuery } from "./api";
import { countText, queryOfURL, renderChips, renderPackFilter, urlOfQuery } from "./bar";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("the search in the url", () => {
  test("queryOfURL reads q, kind and pack", () => {
    expect(queryOfURL("?q=door*&kind=image&pack=assets%2Fkenney.zip")).toEqual({ q: "door*", kind: "image", pack: "assets/kenney.zip" });
  });

  test("queryOfURL takes the query string without its ?", () => {
    expect(queryOfURL("q=door")).toEqual({ q: "door" });
  });

  test("no query string is an empty search with no filter", () => {
    expect(queryOfURL("")).toEqual({ q: "" });
  });

  test("an empty filter is no filter", () => {
    expect(queryOfURL("?q=door&kind=&pack=")).toEqual({ q: "door" });
  });

  test("limit and after in the url are not read", () => {
    expect(queryOfURL("?q=door&limit=3&after=c1")).toEqual({ q: "door" });
  });

  test("urlOfQuery is the page / with q", () => {
    expect(urlOfQuery({ q: "door" })).toBe("/?q=door");
  });

  test("urlOfQuery leaves out limit and after", () => {
    const url = new URL(urlOfQuery({ q: "door", limit: 200, after: "c1" }), "http://127.0.0.1:8095");
    expect([...url.searchParams.keys()]).toEqual(["q"]);
  });

  const trips: [string, SearchQuery][] = [
    ["words alone", { q: "door* open" }],
    ["a kind", { q: "door", kind: "audio" }],
    ["a pack key with ! and /", { q: "blip", pack: "assets/kenney.zip!/Nested/extra.zip" }],
    ["every filter", { q: "tree", kind: "image", pack: "assets/sounds" }],
    ["url syntax in the words stays words", { q: "a&kind=font #x?/%" }],
  ];
  for (const [name, q] of trips) {
    test(`a search survives its url: ${name}`, () => {
      const url = new URL(urlOfQuery(q), "http://127.0.0.1:8095");
      expect(url.pathname).toBe("/");
      expect(queryOfURL(url.search)).toEqual(q);
    });
  }
});

describe("countText", () => {
  test("says how many matched", () => {
    expect(countText(357)).toBe("357 assets");
    expect(countText(0)).toBe("0 assets");
  });

  test("one is an asset", () => {
    expect(countText(1)).toBe("1 asset");
  });
});

describe("the kind chips", () => {
  function chips(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("chip"));
  }

  test("a chip per kind, in the index's order", () => {
    const got = chips(fake(renderChips(undefined, () => {})));
    expect(got.map((c) => c.getAttribute("data-kind"))).toEqual([...KINDS]);
    expect(got.map((c) => c.textContent)).toEqual([...KINDS]);
  });

  test("none selected: every chip unpressed", () => {
    const got = chips(fake(renderChips(undefined, () => {})));
    expect(got.map((c) => c.getAttribute("aria-pressed"))).toEqual(KINDS.map(() => "false"));
  });

  test("the selected kind's chip is pressed, only it", () => {
    const got = chips(fake(renderChips("audio", () => {})));
    expect(got.filter((c) => c.getAttribute("aria-pressed") === "true").map((c) => c.getAttribute("data-kind"))).toEqual(["audio"]);
  });

  test("a click on a chip picks its kind", () => {
    const picked: (string | undefined)[] = [];
    const got = chips(fake(renderChips(undefined, (k) => picked.push(k))));
    fire(got[KINDS.indexOf("font")], "click");
    expect(picked).toEqual(["font"]);
  });

  test("a click on another chip picks that kind instead", () => {
    const picked: (string | undefined)[] = [];
    const got = chips(fake(renderChips("image", (k) => picked.push(k))));
    fire(got[KINDS.indexOf("audio")], "click");
    expect(picked).toEqual(["audio"]);
  });

  test("a click on the selected chip picks none", () => {
    const picked: (string | undefined)[] = [];
    const got = chips(fake(renderChips("image", (k) => picked.push(k))));
    fire(got[KINDS.indexOf("image")], "click");
    expect(picked).toEqual([undefined]);
  });
});

describe("the pack filter", () => {
  const listed: Pack[] = [
    { key: "assets/kenney.zip", name: "kenney", assets: 7 },
    { key: "assets/kenney.zip!/Nested/extra.zip", name: "extra", assets: 1 },
    { key: "assets/sounds", name: "sounds", assets: 1 },
  ];

  function select(root: FakeElement): FakeElement {
    const found = elements(root).filter((e) => e.tagName === "select" && classes(e).includes("pack-filter"));
    expect(found).toHaveLength(1);
    return found[0];
  }

  function options(root: FakeElement): FakeElement[] {
    return elements(select(root)).filter((e) => e.tagName === "option");
  }

  function isSelected(o: FakeElement): boolean {
    return o.getAttribute("selected") !== null || Reflect.get(o, "selected") === true;
  }

  test("every pack first, then an option per pack: its key and name", () => {
    const got = options(fake(renderPackFilter(listed, undefined, () => {})));
    expect(got.map((o) => o.getAttribute("value"))).toEqual(["", ...listed.map((p) => p.key)]);
    expect(got.slice(1).map((o) => o.textContent)).toEqual(listed.map((p) => p.name));
  });

  test("the selected pack's option is selected, only it", () => {
    const got = options(fake(renderPackFilter(listed, "assets/sounds", () => {})));
    expect(got.filter(isSelected).map((o) => o.getAttribute("value"))).toEqual(["assets/sounds"]);
  });

  test("choosing a pack picks its key", () => {
    const picked: (string | undefined)[] = [];
    const sel = select(fake(renderPackFilter(listed, undefined, (k) => picked.push(k))));
    sel.value = "assets/kenney.zip!/Nested/extra.zip";
    fire(sel, "change");
    expect(picked).toEqual(["assets/kenney.zip!/Nested/extra.zip"]);
  });

  test("choosing every pack picks none", () => {
    const picked: (string | undefined)[] = [];
    const sel = select(fake(renderPackFilter(listed, "assets/sounds", (k) => picked.push(k))));
    sel.value = "";
    fire(sel, "change");
    expect(picked).toEqual([undefined]);
  });

  test("a pack name is text, never html", () => {
    const evil: Pack[] = [{ key: "assets/x.zip", name: `<img src=x onerror="alert(1)">`, assets: 0 }];
    const root = fake(renderPackFilter(evil, undefined, () => {}));
    expect(options(root)[1].textContent).toBe(evil[0].name);
    expect(elements(root).some((e) => e.tagName === "img")).toBe(false);
  });
});
