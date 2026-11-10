// the search's tag: in the url like kind and pack (&tag=), and its mark,
// against the fake document (testdata/fake_document.ts).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { SearchQuery } from "./api";
import { queryOfURL, renderTagMark, urlOfQuery } from "./bar";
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

describe("the tag mark", () => {
  function marks(root: FakeElement): FakeElement[] {
    return elements(root).filter((e) => e.tagName === "button" && classes(e).includes("tag-mark"));
  }

  test("a set tag is one framed mark carrying it", () => {
    const got = marks(fake(renderTagMark("medieval", () => {})));
    expect(got).toHaveLength(1);
    expect(got[0].getAttribute("data-tag")).toBe("medieval");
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
