// the search's tags: repeatable &tag= in the url, removable tag marks, and
// the browsable tag-filter strip, against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SearchQuery } from "./api";
import { queryOfURL, renderTagMark, renderTagStrip, sortedTagCounts, urlOfQuery } from "./bar";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("the tag in the url", () => {
  test("queryOfURL reads single and repeatable tags, deduplicated", () => {
    expect(queryOfURL("?q=roof&tag=medieval")).toEqual({ q: "roof", tags: ["medieval"] });
    expect(queryOfURL("?q=roof&tag=audio&tag=sfx&tag=audio")).toEqual({ q: "roof", tags: ["audio", "sfx"] });
  });

  test("a tag alone is a search with no words", () => {
    expect(queryOfURL("?tag=medieval")).toEqual({ q: "", tags: ["medieval"] });
  });

  test("an empty tag is no tag", () => {
    expect(queryOfURL("?q=roof&tag=&tag=")).toEqual({ q: "roof" });
  });

  test("urlOfQuery puts repeatable tags after the other filters", () => {
    expect(urlOfQuery({ q: "roof", kind: "image", pack: "assets/sounds", tags: ["medieval", "ui"] })).toBe(
      "/?q=roof&kind=image&pack=assets%2Fsounds&tag=medieval&tag=ui",
    );
    expect(urlOfQuery({ q: "roof", tag: "medieval" })).toBe("/?q=roof&tag=medieval");
  });

  test("urlOfQuery leaves out empty tags", () => {
    expect(urlOfQuery({ q: "roof", tag: "", tags: [""] })).toBe("/?q=roof");
  });

  const trips: [string, SearchQuery][] = [
    ["a tag alone", { q: "", tags: ["medieval"] }],
    ["multiple tags", { q: "", tags: ["audio", "sfx", "horror"] }],
    ["words and a tag", { q: "roof", tags: ["cozy"] }],
    ["every filter", { q: "tree", kind: "image", pack: "assets/town pack.zip!/Extras (15ü).zip", tags: ["ui", "icons"] }],
  ];
  for (const [name, q] of trips) {
    test(`a search with a tag survives its url: ${name}`, () => {
      const url = new URL(urlOfQuery(q), "http://127.0.0.1:8095");
      expect(url.pathname).toBe("/");
      expect(queryOfURL(url.search)).toEqual(q);
    });
  }
});

describe("the tag mark", () => {
  function marks(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("tag-mark"));
  }

  test("a set tag is one framed mark carrying it", () => {
    const got = marks(fake(renderTagMark("medieval", () => {})));
    expect(got).toHaveLength(1);
    expect(got[0].getAttribute("data-tag")).toBe("medieval");
    expect(got[0].getAttribute("data-token")).toBe("tag");
    expect(classes(got[0]).includes("mark")).toBe(true);
    expect(classes(got[0]).includes("frame")).toBe(true);
    expect((got[0].textContent ?? "").includes("medieval")).toBe(true);
  });

  test("no tag, no mark", () => {
    expect(marks(fake(renderTagMark(undefined, () => {})))).toHaveLength(0);
    expect(marks(fake(renderTagMark("", () => {})))).toHaveLength(0);
  });

  test("a click on the mark removes the tag", () => {
    let cleared = 0;
    const got = marks(fake(renderTagMark("medieval", () => cleared++)));
    fire(got[0], "click");
    expect(cleared).toBe(1);
  });

  test("a tag is text, never html", () => {
    const root = fake(renderTagMark(`<img src=x onerror="alert(1)">`, () => {}));
    expect(elements(root).some((e) => e.tagName === "img")).toBe(false);
  });
});

describe("the tag-filter strip", () => {
  function chips(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("tag-chip"));
  }

  test("sortedTagCounts orders by count desc then name and drops zeros", () => {
    expect(sortedTagCounts({ ui: 10, sfx: 4343, icons: 10, empty: 0, music: 20 })).toEqual([
      ["sfx", 4343],
      ["music", 20],
      ["icons", 10],
      ["ui", 10],
    ]);
    expect(sortedTagCounts(undefined)).toEqual([]);
  });

  test("renderTagStrip renders sorted chips with formatted counts and highlights active ones", () => {
    const toggled: string[] = [];
    const el = renderTagStrip({ ui: 10, sfx: 4343, icons: 10 }, ["ui"], (t) => toggled.push(t));
    expect(el.hidden).toBe(false);
    const root = fake(el);
    const got = chips(root);
    expect(got.map((c) => c.getAttribute("data-tag"))).toEqual(["sfx", "icons", "ui"]);
    expect(got.map((c) => c.textContent)).toEqual(["sfx4,343", "icons10", "ui10"]);
    expect(got.map((c) => c.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    expect(got.map((c) => classes(c).includes("tag-chip-on"))).toEqual([false, false, true]);
    fire(got[0], "click");
    fire(got[2], "click");
    expect(toggled).toEqual(["sfx", "ui"]);
  });

  test("renderTagStrip is hidden when there are no non-zero tag counts", () => {
    expect(renderTagStrip(undefined, [], () => {}).hidden).toBe(true);
    expect(renderTagStrip({ sfx: 0 }, [], () => {}).hidden).toBe(true);
  });
});
