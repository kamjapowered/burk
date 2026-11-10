// the page title each screen sets (title.ts): the words, else the tag, else
// every asset; the asset's file, the pack's name, export; burk until known.
import { describe, expect, test } from "bun:test";
import type { Asset, Pack } from "./api";
import { routeTitle, searchTitle } from "./title";

const packs: Pack[] = [{ key: "assets/pickup.zip", name: "pickup", assets: 3 }];
const gem: Asset = { id: "g1", kind: "image", pack: "assets/pickup.zip", path: "Sprites/gem.png", size: 1 };

describe("searchTitle", () => {
  const cases: [string, string, string][] = [
    ["no words, no tag", "", "every asset · burk"],
    ["the words", "?q=pickup", "pickup · burk"],
    ["the words trimmed", "?q=%20pickup%20", "pickup · burk"],
    ["a tag alone", "?tag=ui", "tag ui · burk"],
    ["the words over a tag", "?q=pickup&tag=ui", "pickup · burk"],
    ["a pack and a kind change nothing", "?pack=assets%2Fpickup.zip&kind=image", "every asset · burk"],
  ];
  for (const [name, search, want] of cases) test(name, () => expect(searchTitle(search)).toBe(want));
});

describe("routeTitle", () => {
  const cases: [string, string, Asset | null, string][] = [
    ["an asset the grid holds selected", "/a/g1", gem, "gem.png · burk"],
    ["an asset not held yet", "/a/g2", gem, "burk"],
    ["a pack listed", "/p/assets%2Fpickup.zip", null, "pickup · burk"],
    ["a pack not listed yet", "/p/assets%2Fother.zip", null, "burk"],
    ["the export screen", "/export", null, "export · burk"],
    ["the search", "/", null, "every asset · burk"],
  ];
  for (const [name, path, held, want] of cases) test(name, () => expect(routeTitle(path, "", packs, held)).toBe(want));
});
