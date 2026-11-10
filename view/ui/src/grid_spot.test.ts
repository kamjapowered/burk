// a tab keeps its spot while the query is the same (decisions/0021): the tabs of one
// query differ in their kind alone, and a tab holds the selected asset when
// it is all or of the asset's kind.
import { expect, test } from "bun:test";
import type { Asset } from "./api";
import { sameQuery, tabHolds } from "./grid_spot";

test("sameQuery: the tabs of one query differ in their kind alone", () => {
  const cases: [string, string, string, boolean][] = [
    ["all_and_a_kind", "/?q=cell", "/?q=cell&kind=audio", true],
    ["two_kinds", "/?q=cell&kind=audio", "/?q=cell&kind=image", true],
    ["the_same_page", "/?q=cell&kind=font", "/?q=cell&kind=font", true],
    ["the_params_in_another_order", "/?kind=audio&q=cell", "/?q=cell", true],
    ["no_words_either_way", "/", "/?q=&kind=image", true],
    ["a_pack_filter_and_its_tabs", "/?q=cell&pack=assets%2Fgrid.zip", "/?q=cell&kind=audio&pack=assets%2Fgrid.zip", true],
    ["a_tag_and_its_tabs", "/?q=&tag=ui&kind=image", "/?q=&tag=ui", true],
    ["a_pack_page_and_its_tabs", "/p/assets%2Fgrid.zip", "/p/assets%2Fgrid.zip?kind=audio", true],
    ["other_words", "/?q=cell", "/?q=wav", false],
    ["other_words_on_the_same_tab", "/?q=cell&kind=audio", "/?q=wav&kind=audio", false],
    ["a_pack_filter_set", "/?q=cell", "/?q=cell&pack=assets%2Fgrid.zip", false],
    ["another_pack_filter", "/?q=cell&pack=assets%2Fgrid.zip", "/?q=cell&pack=assets%2Fsounds", false],
    ["a_tag_set", "/?q=", "/?q=&tag=ui", false],
    ["another_pack_page", "/p/assets%2Fgrid.zip", "/p/assets%2Fsounds", false],
    ["the_search_and_a_pack_page", "/?q=", "/p/assets%2Fgrid.zip", false],
    ["the_search_and_an_asset", "/?q=cell", "/a/abc", false],
    ["the_search_and_the_export_screen", "/", "/export", false],
  ];
  for (const [name, a, b, want] of cases) {
    expect([name, sameQuery(a, b)]).toEqual([name, want]);
    expect([name, sameQuery(b, a)]).toEqual([name, want]);
  }
});

function asset(kind: string): Asset {
  return { id: `id-${kind}`, kind, pack: "assets/grid.zip", pack_name: "grid", path: `Cells/cell.${kind}`, size: 1 };
}

test("tabHolds: all holds every kind, a kind's tab its own", () => {
  const cases: [string, string | undefined, string, boolean][] = [
    ["all_holds_an_image", undefined, "image", true],
    ["all_holds_a_sound", undefined, "audio", true],
    ["all_holds_an_archive", undefined, "archive", true],
    ["the_audio_tab_holds_a_sound", "audio", "audio", true],
    ["the_image_tab_holds_an_image", "image", "image", true],
    ["the_audio_tab_lacks_an_image", "audio", "image", false],
    ["the_image_tab_lacks_a_sound", "image", "audio", false],
    ["the_font_tab_lacks_a_model", "font", "model", false],
  ];
  for (const [name, kind, of, want] of cases) expect([name, tabHolds(kind, asset(of))]).toEqual([name, want]);
});
