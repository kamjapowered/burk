// the search bar's tag: in the url like kind and pack (&tag=), and its chip,
// against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SearchQuery } from "./api";
import { queryOfURL, renderTagChip, urlOfQuery } from "./bar";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

describe("the tag in the url", () => {
  test("queryOfURL reads tag", () => {
    expect(queryOfURL("?q=roof&tag=medieval")).toEqual({ q: "roof", tag: "medieval" });
  });

  test("a tag alone is a search with no words", () => {
    expect(queryOfURL("?tag=medieval")).toEqual({ q: "", tag: "medieval" });
  });

  test("an empty tag is no tag", () => {
    expect(queryOfURL("?q=roof&tag=")).toEqual({ q: "roof" });
  });

  test("urlOfQuery puts the tag after the other filters", () => {
    expect(urlOfQuery({ q: "roof", kind: "image", pack: "assets/sounds", tag: "medieval" })).toBe(
      "/?q=roof&kind=image&pack=assets%2Fsounds&tag=medieval",
    );
  });

  test("urlOfQuery leaves out an empty tag", () => {
    expect(urlOfQuery({ q: "roof", tag: "" })).toBe("/?q=roof");
  });

  const trips: [string, SearchQuery][] = [
    ["a tag alone", { q: "", tag: "medieval" }],
    ["words and a tag", { q: "roof", tag: "cozy" }],
    ["every filter", { q: "tree", kind: "image", pack: "assets/town pack.zip!/Extras (15ü).zip", tag: "ui" }],
  ];
  for (const [name, q] of trips) {
    test(`a search with a tag survives its url: ${name}`, () => {
      const url = new URL(urlOfQuery(q), "http://127.0.0.1:8095");
      expect(url.pathname).toBe("/");
      expect(queryOfURL(url.search)).toEqual(q);
    });
  }
});

describe("the tag chip", () => {
  function chips(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("tag-chip"));
  }

  test("a set tag is one pressed chip carrying it", () => {
    const got = chips(fake(renderTagChip("medieval", () => {})));
    expect(got).toHaveLength(1);
    expect(got[0].getAttribute("data-tag")).toBe("medieval");
    expect(got[0].getAttribute("aria-pressed")).toBe("true");
    expect(classes(got[0]).includes("chip")).toBe(true);
    expect((got[0].textContent ?? "").includes("medieval")).toBe(true);
  });

  test("no tag, no chip", () => {
    expect(chips(fake(renderTagChip(undefined, () => {})))).toHaveLength(0);
  });

  test("a click on the chip clears the tag", () => {
    let cleared = 0;
    const got = chips(fake(renderTagChip("medieval", () => cleared++)));
    fire(got[0], "click");
    expect(cleared).toBe(1);
  });

  test("a tag is text, never html", () => {
    const root = fake(renderTagChip(`<img src=x onerror="alert(1)">`, () => {}));
    expect(elements(root).some((e) => e.tagName === "img")).toBe(false);
  });
});
