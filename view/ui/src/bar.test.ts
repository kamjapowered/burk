// the search screen's bar and panel: the search in the url, its words, the
// kind tabs and the pack filter, against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type SearchQuery } from "./api";
import { foundText, headingText, nothingText, numberText, queryOfURL, renderTabs, urlOfQuery } from "./bar";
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

describe("the words of the search screen", () => {
  test("numberText groups thousands with a comma, as the bar's counters do", () => {
    expect(numberText(118037)).toBe("118,037");
    expect(numberText(10000)).toBe("10,000");
    expect(numberText(39)).toBe("39");
    expect(numberText(0)).toBe("0");
  });

  test("foundText is the heading: n found", () => {
    expect(foundText(28)).toBe("28 found");
    expect(foundText(0)).toBe("0 found");
    expect(foundText(12345)).toBe("12,345 found");
  });

  const headings: [string, SearchQuery, number, string][] = [
    ["no words is every asset: n assets", { q: "" }, 118037, "118,037 assets"],
    ["one asset is 1 asset", { q: "" }, 1, "1 asset"],
    ["spaces alone are no words", { q: "   " }, 12, "12 assets"],
    ["a kind alone is still every asset of it", { q: "", kind: "image" }, 80151, "80,151 assets"],
    ["a pack alone is that pack's assets", { q: "", pack: "assets/kenney.zip" }, 9, "9 assets"],
    ["words are a search: n found", { q: "door" }, 3, "3 found"],
    ["a tag is a search: n found", { q: "", tag: "ui" }, 2, "2 found"],
    ["words and a pack are a search", { q: "door", pack: "assets/kenney.zip" }, 0, "0 found"],
  ];
  for (const [name, q, total, want] of headings) {
    test(`headingText, the heading over the grid: ${name}`, () => {
      expect(headingText(q, total)).toBe(want);
    });
  }

  test("nothingText says what matched nothing, the words quoted", () => {
    expect(nothingText("pickpu")).toBe("nothing matches “pickpu”");
  });
});

describe("the kind tabs", () => {
  const counts = { image: 19, audio: 5, video: 3, model: 1, animation: 2, font: 1, other: 4 };
  const tabNames = ["all", "image", "audio", "video", "model", "animation", "font", "other"];

  function tabs(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("tab"));
  }

  function part(tab: FakeElement, name: string): string {
    return elements(tab).find((e) => classes(e).includes(name))?.textContent ?? "";
  }

  test("a tablist of tabs: all, then each kind in the index's order", () => {
    const root = fake(renderTabs(counts, undefined, () => {}));
    expect(root.getAttribute("role")).toBe("tablist");
    expect(classes(root).includes("tabs")).toBe(true);
    const got = tabs(root);
    expect(got.map((t) => t.getAttribute("data-kind"))).toEqual(tabNames);
    expect(got.map((t) => part(t, "tab-label"))).toEqual(tabNames);
    expect(got.map((t) => t.getAttribute("role"))).toEqual(got.map(() => "tab"));
    expect(got.every((t) => classes(t).includes("frame"))).toBe(true);
  });

  test("each tab shows its kind's count; all their sum, or allCount when given (no double-counting)", () => {
    const got = tabs(fake(renderTabs(counts, "audio", () => {})));
    expect(got.map((t) => part(t, "tab-count"))).toEqual(["35", "19", "5", "3", "1", "2", "1", "4"]);
    const noDouble = tabs(fake(renderTabs(counts, undefined, () => {}, 34)));
    expect(noDouble.map((t) => part(t, "tab-count"))).toEqual(["34", "19", "5", "3", "1", "2", "1", "4"]);
  });

  test("a kind the counts leave out counts 0", () => {
    const got = tabs(fake(renderTabs({}, undefined, () => {})));
    expect(got.map((t) => part(t, "tab-count"))).toEqual(["0", "0", "0", "0", "0", "0", "0", "0"]);
  });

  test("no kind: the all tab is selected and on, only it", () => {
    const got = tabs(fake(renderTabs(counts, undefined, () => {})));
    expect(got.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false", "false", "false", "false", "false", "false"]);
    expect(got.filter((t) => classes(t).includes("tab-on")).map((t) => t.getAttribute("data-kind"))).toEqual(["all"]);
  });

  test("a kind: its tab is selected and on, only it", () => {
    const got = tabs(fake(renderTabs(counts, "font", () => {})));
    expect(got.filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.getAttribute("data-kind"))).toEqual(["font"]);
    expect(got.filter((t) => classes(t).includes("tab-on")).map((t) => t.getAttribute("data-kind"))).toEqual(["font"]);
  });

  test("a click on a kind's tab picks it", () => {
    const picked: (string | undefined)[] = [];
    const got = tabs(fake(renderTabs(counts, undefined, (k) => picked.push(k))));
    fire(got.find((t) => t.getAttribute("data-kind") === "audio")!, "click");
    expect(picked).toEqual(["audio"]);
  });

  test("a click on the all tab picks none", () => {
    const picked: (string | undefined)[] = [];
    const got = tabs(fake(renderTabs(counts, "image", (k) => picked.push(k))));
    fire(got[0], "click");
    expect(picked).toEqual([undefined]);
  });
});

