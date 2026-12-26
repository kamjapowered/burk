// sidebar tags (tags.ts, inspector.ts): owner tags, pack-inherited tags, and
// read-only derived tags deduplicated against owner tags.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Asset } from "./api";
import { tagsOf } from "./inspector";
import { renderTags } from "./tags";
import { classes, elements, fake, fakeDocument, fire, type FakeElement } from "../testdata/fake_document";

beforeEach(() => {
  Reflect.set(globalThis, "document", fakeDocument);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "document");
});

function tagMarks(root: FakeElement): FakeElement[] {
  return elements(root).filter((e) => e.tagName === "span" && classes(e).includes("tag"));
}

describe("tagsOf", () => {
  test("deduplicates derived_tags against owner tags while keeping pack_tags metadata", () => {
    const a: Asset = {
      id: "a1",
      kind: "audio",
      pack: "assets/sfx.zip",
      path: "Audio/footstep.wav",
      size: 100,
      tags: ["cozy", "sfx", "horror"],
      pack_tags: [{ tag: "horror", pack: "assets/sfx.zip" }],
      derived_tags: ["audio", "sfx"],
    };
    expect(tagsOf(a)).toEqual([
      { word: "cozy", from: undefined },
      { word: "sfx", from: undefined },
      { word: "horror", from: "assets/sfx.zip" },
      { word: "audio", derived: true },
    ]);
  });
});

describe("renderTags", () => {
  test("renders derived tags as read-only clickable marks without a remove button", () => {
    const followed: string[] = [];
    const root = fake(
      renderTags(
        [
          { word: "cozy" },
          { word: "image" },
          { word: "horror", from: "assets/sfx.zip" },
          { word: "audio", derived: true },
          { word: "sfx", derived: true },
        ],
        {
          edit: async () => [],
          failed: () => {},
          follow: (p) => followed.push(p),
        },
      ),
    );
    const marks = tagMarks(root);
    expect(marks.map((m) => m.getAttribute("data-tag"))).toEqual(["cozy", "image", "horror", "audio", "sfx"]);
    expect(marks.map((m) => m.getAttribute("data-derived"))).toEqual([null, null, null, "true", "true"]);
    expect(marks[3].getAttribute("title")).toBe("derived tag");
    expect(marks[4].getAttribute("title")).toBe("derived tag");
    expect(classes(marks[3]).includes("tag-derived")).toBe(true);
    // only own tags ("cozy", "image") have a remove button; pack-inherited and derived do not.
    const removes = (m: FakeElement) => elements(m).filter((e) => e.tagName === "button" && classes(e).includes("tag-remove"));
    expect(removes(marks[0])).toHaveLength(1);
    expect(removes(marks[1])).toHaveLength(1);
    expect(removes(marks[2])).toHaveLength(0);
    expect(removes(marks[3])).toHaveLength(0);
    expect(removes(marks[4])).toHaveLength(0);
    // kind-name tags (owner or derived) link to ?kind=<kind>; other tags link to ?tag=<word>.
    const linkOf = (m: FakeElement) => elements(m).find((e) => e.tagName === "a")!;
    expect(linkOf(marks[0]).getAttribute("href")).toBe("/?q=&tag=cozy");
    expect(linkOf(marks[1]).getAttribute("href")).toBe("/?q=&kind=image");
    expect(linkOf(marks[3]).getAttribute("href")).toBe("/?q=&kind=audio");
    expect(linkOf(marks[4]).getAttribute("href")).toBe("/?q=&tag=sfx");
    expect(followed).toEqual([]);
  });

  test("editing owner tags preserves derived tags in the rendered list", async () => {
    const edited: [string[], boolean][] = [];
    const root = fake(
      renderTags(
        [
          { word: "cozy" },
          { word: "audio", derived: true },
          { word: "sfx", derived: true },
        ],
        {
          edit: async (words, remove) => {
            edited.push([words, remove]);
            return [
              { word: "audio", derived: true },
              { word: "sfx", derived: true },
            ];
          },
          failed: () => {},
          follow: () => {},
        },
      ),
    );
    const removeBtn = elements(root).find((e) => e.tagName === "button" && classes(e).includes("tag-remove"))!;
    fire(removeBtn, "click");
    await Promise.resolve();
    expect(edited).toEqual([[["cozy"], true]]);
    const after = tagMarks(root);
    expect(after.map((m) => m.getAttribute("data-tag"))).toEqual(["audio", "sfx"]);
    expect(after.map((m) => m.getAttribute("data-derived"))).toEqual(["true", "true"]);
  });
});
