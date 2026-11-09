package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"

	"burk/adapter/conf"
	"burk/domain/model"
	httpview "burk/view/http"
)

// packOf fails unless w is a 200 json PackInfo, and returns it.
func packOf(t *testing.T, w *httptest.ResponseRecorder) httpview.PackInfo {
	t.Helper()
	if w.Code != http.StatusOK || mediaType(w) != "application/json" {
		t.Fatalf("status %d, %s: %s, want 200 json", w.Code, w.Header().Get("Content-Type"), w.Body)
	}
	var p httpview.PackInfo
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("not a PackInfo: %v: %s", err, w.Body)
	}
	return p
}

// readLicencesFile is the served licences.json, none when it is missing.
func readLicencesFile(t *testing.T, ps packServed) map[string]model.Licence {
	t.Helper()
	l, err := conf.ReadLicences(ps.licences)
	if err != nil {
		t.Fatalf("read %s: %v", ps.licences, err)
	}
	return l
}

// wantErrorNaming fails unless w is a json error with status whose message
// holds each of words.
func wantErrorNaming(t *testing.T, w *httptest.ResponseRecorder, status int, words ...string) {
	t.Helper()
	wantJSONError(t, w, status)
	for _, word := range words {
		if !strings.Contains(w.Body.String(), word) {
			t.Errorf("error %s, want it to name %s", w.Body, word)
		}
	}
}

// TestPackRoute is GET /api/packs/{key}: burk info of a pack, as json, the
// key one path segment, escaped (%2F for its /).
func TestPackRoute(t *testing.T) {
	ps := newPackServed(t)

	t.Run("a_pack_by_its_escaped_key_is_burk_info's_facts", func(t *testing.T) {
		p := packOf(t, ps.getOn(t, packURL(townKey)))
		if p.Key != townKey || p.Name != "town pack" || p.Kind != "zip" || p.Size <= 0 {
			t.Errorf("pack %+v, want %s, town pack, zip, its size", p, townKey)
		}
		if p.Assets != 4 || !reflect.DeepEqual(p.Kinds, map[string]int{"image": 2, "other": 2}) {
			t.Errorf("assets %d, kinds %v, want 4: image 2, other 2 (its own, not the nested zip's)", p.Assets, p.Kinds)
		}
	})

	t.Run("an_unconfirmed_pack_has_a_null_licence_and_its_candidates_ranked", func(t *testing.T) {
		w := ps.getOn(t, packURL(townKey))
		p := packOf(t, w)
		if p.Licence != nil || !strings.Contains(w.Body.String(), `"licence":null`) {
			t.Errorf("licence %+v in %s, want null", p.Licence, w.Body)
		}
		if p.Candidates == nil || !reflect.DeepEqual(*p.Candidates, []string{"Licence.md", "Docs/credits.txt"}) {
			t.Errorf("candidates %v, want [Licence.md Docs/credits.txt], the shallowest first", p.Candidates)
		}
	})

	t.Run("each_candidate_carries_its_asset_id_for_raw", func(t *testing.T) {
		p := packOf(t, ps.getOn(t, packURL(townKey)))
		want := map[string]string{
			"Licence.md":       idOf(townKey, "Licence.md"),
			"Docs/credits.txt": idOf(townKey, "Docs/credits.txt"),
		}
		if !reflect.DeepEqual(p.IDs, want) {
			t.Errorf("ids %v, want %v", p.IDs, want)
		}
		if w := ps.getOn(t, "/raw/"+p.IDs["Licence.md"]); w.Code != http.StatusOK || w.Body.String() != "# licence" {
			t.Errorf("/raw of the candidate's id: status %d, %q, want 200 and its bytes", w.Code, w.Body)
		}
	})

	t.Run("no_tags_is_an_empty_list_not_null", func(t *testing.T) {
		w := ps.getOn(t, packURL(townKey))
		if !strings.Contains(w.Body.String(), `"tags":[]`) || !strings.Contains(w.Body.String(), `"kinds":{`) {
			t.Errorf("%s, want tags [] and kinds an object, as burk info --json", w.Body)
		}
	})

	t.Run("a_nested_key_with_spaces_and_a_cp437_character_travels_escaped", func(t *testing.T) {
		p := packOf(t, ps.getOn(t, packURL(extrasKey)))
		if p.Key != extrasKey || p.Name != "Extras (15ü)" || p.Assets != 2 {
			t.Errorf("pack %+v, want %s, Extras (15ü), 2 assets", p, extrasKey)
		}
		if p.Candidates == nil || !reflect.DeepEqual(*p.Candidates, []string{"CREDITS.txt"}) {
			t.Errorf("candidates %v, want [CREDITS.txt]", p.Candidates)
		}
		if got := p.IDs["CREDITS.txt"]; got != idOf(extrasKey, "CREDITS.txt") {
			t.Errorf("ids[CREDITS.txt] %q, want the nested asset's %q", got, idOf(extrasKey, "CREDITS.txt"))
		}
	})

	t.Run("the_key_as_the_browser's_encodeURIComponent_spells_it", func(t *testing.T) {
		// encodeURIComponent leaves ! ( ) as they are, where url.PathEscape escapes them.
		target := "/api/packs/assets%2Ftown%20pack.zip!%2FExtras%20(15%C3%BC).zip"
		if p := packOf(t, ps.getOn(t, target)); p.Key != extrasKey {
			t.Errorf("GET %s: key %q, want %q", target, p.Key, extrasKey)
		}
	})

	t.Run("a_folder_pack", func(t *testing.T) {
		p := packOf(t, ps.getOn(t, packURL(rainKey)))
		if p.Key != rainKey || p.Kind != "folder" || p.Assets != 1 {
			t.Errorf("pack %+v, want the folder %s with 1 asset", p, rainKey)
		}
		if p.Candidates == nil || len(*p.Candidates) != 0 || !strings.Contains(ps.getOn(t, packURL(rainKey)).Body.String(), `"candidates":[]`) {
			t.Errorf("candidates %v, want [] while not confirmed, as burk info --json", p.Candidates)
		}
	})

	t.Run("an_unescaped_key_is_no_pack_route", func(t *testing.T) {
		wantJSONError(t, ps.getOn(t, "/api/packs/assets/town%20pack.zip"), http.StatusNotFound)
	})

	t.Run("an_unknown_pack_is_a_404_naming_it", func(t *testing.T) {
		wantErrorNaming(t, ps.getOn(t, packURL("assets/nope.zip")), http.StatusNotFound, "assets/nope.zip")
	})

	t.Run("an_asset's_id_is_not_a_pack", func(t *testing.T) {
		wantJSONError(t, ps.getOn(t, packURL(idOf(townKey, "Tiles/roof.png"))), http.StatusNotFound)
	})

	t.Run("the_pack_page_of_an_escaped_key_is_index_html", func(t *testing.T) {
		w := ps.getOn(t, "/p/assets%2Ftown%20pack.zip!%2FExtras%20(15%C3%BC).zip")
		if w.Code != http.StatusOK || w.Body.String() != indexMarker {
			t.Errorf("GET /p/<key>: status %d, %q, want index.html", w.Code, w.Body)
		}
	})
}

// TestPutLicence is PUT /api/packs/{key}/licence: burk licence in the
// browser, through the same service, into the same licences.json, answered
// with the pack after it.
func TestPutLicence(t *testing.T) {
	t.Run("a_file_confirms_it_and_answers_the_pack_with_its_licence", func(t *testing.T) {
		ps := newPackServed(t)
		w := ps.putOn(t, packURL(townKey, "licence"), `{"file":"Licence.md","label":"CC0"}`)
		p := packOf(t, w)
		if p.Licence == nil || *p.Licence != (httpview.Licence{File: "Licence.md", Label: "CC0"}) {
			t.Errorf("licence %+v, want Licence.md, CC0", p.Licence)
		}
		if p.Candidates != nil || strings.Contains(w.Body.String(), `"candidates"`) {
			t.Errorf("candidates %v in %s, want none once confirmed, as burk info --json", p.Candidates, w.Body)
		}
		if got := p.IDs["Licence.md"]; got != idOf(townKey, "Licence.md") {
			t.Errorf("ids[Licence.md] %q, want %q: the page links it through /raw", got, idOf(townKey, "Licence.md"))
		}
		if got := readLicencesFile(t, ps); !reflect.DeepEqual(got, map[string]model.Licence{townKey: {File: "Licence.md", Label: "CC0"}}) {
			t.Errorf("licences.json holds %+v, want %s: Licence.md, CC0", got, townKey)
		}
		if again := packOf(t, ps.getOn(t, packURL(townKey))); again.Licence == nil || again.Licence.File != "Licence.md" {
			t.Errorf("GET after the confirmation: licence %+v, want Licence.md", again.Licence)
		}
	})

	t.Run("none_with_a_label_confirms_it_has_none", func(t *testing.T) {
		ps := newPackServed(t)
		w := ps.putOn(t, packURL(extrasKey, "licence"), `{"none":true,"label":"itch.io personal + commercial"}`)
		p := packOf(t, w)
		if p.Licence == nil || *p.Licence != (httpview.Licence{None: true, Label: "itch.io personal + commercial"}) {
			t.Errorf("licence %+v, want none, its label", p.Licence)
		}
		if !strings.Contains(w.Body.String(), `"none":true`) {
			t.Errorf("%s, want licence none true", w.Body)
		}
		want := map[string]model.Licence{extrasKey: {Label: "itch.io personal + commercial"}}
		if got := readLicencesFile(t, ps); !reflect.DeepEqual(got, want) {
			t.Errorf("licences.json holds %+v, want %+v, keyed by the nested key", got, want)
		}
	})

	t.Run("none_without_a_label", func(t *testing.T) {
		ps := newPackServed(t)
		p := packOf(t, ps.putOn(t, packURL(rainKey, "licence"), `{"none":true}`))
		if p.Licence == nil || *p.Licence != (httpview.Licence{None: true}) {
			t.Errorf("licence %+v, want none", p.Licence)
		}
	})

	t.Run("confirming_again_replaces_it_and_keeps_the_other_packs", func(t *testing.T) {
		ps := newPackServed(t)
		packOf(t, ps.putOn(t, packURL(townKey, "licence"), `{"file":"Licence.md"}`))
		packOf(t, ps.putOn(t, packURL(rainKey, "licence"), `{"none":true}`))
		packOf(t, ps.putOn(t, packURL(townKey, "licence"), `{"file":"Docs/credits.txt"}`))
		want := map[string]model.Licence{townKey: {File: "Docs/credits.txt"}, rainKey: {}}
		if got := readLicencesFile(t, ps); !reflect.DeepEqual(got, want) {
			t.Errorf("licences.json holds %+v, want %+v", got, want)
		}
	})

	t.Run("a_file_not_in_the_pack_is_a_400_naming_it_and_writes_nothing", func(t *testing.T) {
		ps := newPackServed(t)
		wantErrorNaming(t, ps.putOn(t, packURL(townKey, "licence"), `{"file":"LICENSE.txt"}`), http.StatusBadRequest, "LICENSE.txt")
		// a file of the nested zip is the nested pack's, not the outer one's.
		wantErrorNaming(t, ps.putOn(t, packURL(townKey, "licence"), `{"file":"CREDITS.txt"}`), http.StatusBadRequest, "CREDITS.txt")
		if got := readLicencesFile(t, ps); len(got) != 0 {
			t.Errorf("licences.json holds %+v, want nothing written", got)
		}
	})

	bad := []struct{ name, body string }{
		{"a_file_and_none_together", `{"file":"Licence.md","none":true}`},
		{"neither_a_file_nor_none", `{"label":"CC0"}`},
		{"an_empty_body", ``},
		{"not_json", `file=Licence.md`},
		{"an_unknown_field", `{"path":"Licence.md"}`},
	}
	for _, c := range bad {
		t.Run("a_bad_request_is_a_400_and_writes_nothing/"+c.name, func(t *testing.T) {
			ps := newPackServed(t)
			wantJSONError(t, ps.putOn(t, packURL(townKey, "licence"), c.body), http.StatusBadRequest)
			if got := readLicencesFile(t, ps); len(got) != 0 {
				t.Errorf("licences.json holds %+v, want nothing written", got)
			}
		})
	}

	t.Run("an_unknown_pack_is_a_404", func(t *testing.T) {
		ps := newPackServed(t)
		wantErrorNaming(t, ps.putOn(t, packURL("assets/nope.zip", "licence"), `{"none":true}`), http.StatusNotFound, "assets/nope.zip")
	})

	t.Run("only_json_is_accepted", func(t *testing.T) {
		ps := newPackServed(t)
		for _, ct := range []string{"text/plain", "application/x-www-form-urlencoded", "multipart/form-data"} {
			wantJSONError(t, ps.putOn(t, packURL(townKey, "licence"), `{"none":true}`, ct), http.StatusUnsupportedMediaType)
		}
		if got := readLicencesFile(t, ps); len(got) != 0 {
			t.Errorf("licences.json holds %+v, want nothing written", got)
		}
	})

	t.Run("only_put", func(t *testing.T) {
		ps := newPackServed(t)
		w := do(t, ps.h, http.MethodPost, packURL(townKey, "licence"), "Content-Type", "application/json")
		if w.Code == http.StatusOK {
			t.Errorf("POST %s: 200, want it refused", packURL(townKey, "licence"))
		}
	})
}

// TestPutPackTags is decisions/0011 on the pack page: PUT
// /api/packs/{key}/tags edits a pack's own tags through the same service as
// burk tag <pack>, in the same tags.json, answered with the pack after it.
// PUT /api/tags stays an asset's.
func TestPutPackTags(t *testing.T) {
	roof := idOf(townKey, "Tiles/roof.png")
	well := idOf(extrasKey, "Tiles/well.png")

	t.Run("adds_the_words_and_answers_the_pack_with_its_tags", func(t *testing.T) {
		ps := newPackServed(t)
		p := packOf(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["Medieval","cozy"]}`))
		if p.Key != townKey || !reflect.DeepEqual(p.Tags, []string{"cozy", "medieval"}) {
			t.Errorf("answered %s with tags %q, want %s with [cozy medieval]", p.Key, p.Tags, townKey)
		}
		tags, err := conf.ReadTags(ps.tags)
		if err != nil {
			t.Fatal(err)
		}
		if want := map[string][]string{townKey: {"cozy", "medieval"}}; !reflect.DeepEqual(tags, want) {
			t.Errorf("tags.json holds %v, want %v: keyed by the pack key", tags, want)
		}
		if again := packOf(t, ps.getOn(t, packURL(townKey))); !reflect.DeepEqual(again.Tags, []string{"cozy", "medieval"}) {
			t.Errorf("GET after the edit: tags %q, want [cozy medieval]", again.Tags)
		}
	})

	t.Run("its_assets_and_its_nested_zips'_have_them_as_pack_tags", func(t *testing.T) {
		ps := newPackServed(t)
		packOf(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["medieval"]}`))
		for _, id := range []string{roof, well} {
			a := answeredAsset(t, ps.getOn(t, "/api/assets/"+id))
			if want := []httpview.PackTag{{Tag: "medieval", Pack: townKey}}; !reflect.DeepEqual(a.PackTags, want) {
				t.Errorf("asset %s: pack_tags %+v, want %+v", a.Path, a.PackTags, want)
			}
		}
	})

	t.Run("a_nested_pack_by_its_escaped_key", func(t *testing.T) {
		ps := newPackServed(t)
		p := packOf(t, ps.putOn(t, packURL(extrasKey, "tags"), `{"words":["water"]}`))
		if p.Key != extrasKey || !reflect.DeepEqual(p.Tags, []string{"water"}) {
			t.Errorf("answered %s with %q, want %s with [water]", p.Key, p.Tags, extrasKey)
		}
		if outer := packOf(t, ps.getOn(t, packURL(townKey))); len(outer.Tags) != 0 {
			t.Errorf("the outer pack's tags %q, want none: the word is the nested pack's", outer.Tags)
		}
	})

	t.Run("remove_removes_the_words", func(t *testing.T) {
		ps := newPackServed(t)
		packOf(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["medieval","cozy"]}`))
		p := packOf(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["cozy"],"remove":true}`))
		if !reflect.DeepEqual(p.Tags, []string{"medieval"}) {
			t.Errorf("tags %q after removing cozy, want [medieval]", p.Tags)
		}
		packOf(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["medieval"],"remove":true}`))
		tags, err := conf.ReadTags(ps.tags)
		if err != nil {
			t.Fatal(err)
		}
		if len(tags) != 0 {
			t.Errorf("tags.json holds %v, want no key with no words", tags)
		}
	})

	t.Run("a_bad_word_is_a_400_naming_it", func(t *testing.T) {
		ps := newPackServed(t)
		wantErrorNaming(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["two-words"]}`), http.StatusBadRequest, "two-words")
	})

	t.Run("removing_a_word_it_does_not_hold_is_a_400_naming_it", func(t *testing.T) {
		ps := newPackServed(t)
		wantErrorNaming(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["cozy"],"remove":true}`), http.StatusBadRequest, "cozy")
	})

	for _, body := range []string{`{"words":[]}`, `{}`, ``, `words=ui`} {
		t.Run("a_bad_request_is_a_400/"+body, func(t *testing.T) {
			ps := newPackServed(t)
			wantJSONError(t, ps.putOn(t, packURL(townKey, "tags"), body), http.StatusBadRequest)
		})
	}

	t.Run("an_unknown_pack_is_a_404", func(t *testing.T) {
		ps := newPackServed(t)
		wantJSONError(t, ps.putOn(t, packURL("assets/nope.zip", "tags"), `{"words":["ui"]}`), http.StatusNotFound)
	})

	t.Run("an_asset's_id_is_not_a_pack", func(t *testing.T) {
		ps := newPackServed(t)
		wantJSONError(t, ps.putOn(t, packURL(roof, "tags"), `{"words":["ui"]}`), http.StatusNotFound)
		if tags, _ := conf.ReadTags(ps.tags); len(tags) != 0 {
			t.Errorf("tags.json holds %v, want nothing written", tags)
		}
	})

	t.Run("only_json_is_accepted", func(t *testing.T) {
		ps := newPackServed(t)
		wantJSONError(t, ps.putOn(t, packURL(townKey, "tags"), `{"words":["ui"]}`, "text/plain"), http.StatusUnsupportedMediaType)
	})
}

// TestSearchTagAndPack is the search the pack page and the tag chip ask:
// tag= filters like burk search --tag, and a tag or a pack alone, with no
// word, is a search.
func TestSearchTagAndPack(t *testing.T) {
	ps := newPackServed(t)
	roof := idOf(townKey, "Tiles/roof.png")
	roofRain := idOf(rainKey, "roof_rain.wav")
	town := []string{
		idOf(townKey, "Licence.md"), idOf(townKey, "Docs/credits.txt"), idOf(townKey, "Tiles/cobble.png"), roof,
		idOf(extrasKey, "Tiles/well.png"), idOf(extrasKey, "CREDITS.txt"),
	}
	slices.Sort(town)
	// written as burk tag writes it: each search refreshes, so it applies.
	if err := conf.WriteTags(ps.tags, map[string][]string{townKey: {"medieval"}}); err != nil {
		t.Fatal(err)
	}

	t.Run("without_a_tag_q_finds_every_pack's", func(t *testing.T) {
		if got := hitIDs(searchOf(t, ps.getOn(t, "/api/search?q=roof"))); !slices.Equal(got, sortedIDs(roof, roofRain)) {
			t.Errorf("q=roof: %q, want the town's roof and the sounds' roof_rain", got)
		}
	})

	t.Run("tag_filters_like_burk_search_--tag", func(t *testing.T) {
		page := searchOf(t, ps.getOn(t, "/api/search?q=roof&tag=medieval"))
		if got := hitIDs(page); !slices.Equal(got, []string{roof}) || page.Total != 1 {
			t.Errorf("q=roof&tag=medieval: total %d, %q, want only the town's roof", page.Total, got)
		}
	})

	t.Run("a_tag_alone_is_a_search_of_every_asset_it_applies_to", func(t *testing.T) {
		for _, target := range []string{"/api/search?tag=medieval&limit=100", "/api/search?q=&tag=medieval&limit=100"} {
			page := searchOf(t, ps.getOn(t, target))
			if got := hitIDs(page); !slices.Equal(got, town) || page.Total != len(town) {
				t.Errorf("%s: total %d, %q, want the town pack's %d, its nested zip's included", target, page.Total, got, len(town))
			}
		}
	})

	t.Run("a_pack_alone_is_a_search_of_its_assets_and_its_nested_zips'", func(t *testing.T) {
		for _, target := range []string{"/api/search?pack=assets%2Ftown%20pack.zip&limit=100", "/api/search?q=&pack=assets%2Ftown%20pack.zip&limit=100"} {
			page := searchOf(t, ps.getOn(t, target))
			if got := hitIDs(page); !slices.Equal(got, town) || page.Total != len(town) {
				t.Errorf("%s: total %d, %q, want the town pack's %d, its nested zip's included (m7.2)", target, page.Total, got, len(town))
			}
		}
	})

	t.Run("a_pack_alone_pages_by_next_like_any_search", func(t *testing.T) {
		var got []string
		after := ""
		for range len(town) + 1 {
			target := "/api/search?pack=assets%2Ftown%20pack.zip&limit=2"
			if after != "" {
				target += "&after=" + after
			}
			page := searchOf(t, ps.getOn(t, target))
			if page.Total != len(town) || len(page.Hits) > 2 {
				t.Fatalf("%s: total %d, %d hits, want total %d and at most 2", target, page.Total, len(page.Hits), len(town))
			}
			for _, h := range page.Hits {
				got = append(got, h.ID)
			}
			if after = page.Next; after == "" {
				break
			}
		}
		slices.Sort(got)
		if !slices.Equal(got, town) {
			t.Errorf("the pages held %q, want each of the town pack's assets once: %q", got, town)
		}
	})

	t.Run("a_nested_pack_alone_is_its_own_assets", func(t *testing.T) {
		page := searchOf(t, ps.getOn(t, "/api/search?pack="+url.QueryEscape(extrasKey)))
		if got := hitIDs(page); !slices.Equal(got, sortedIDs(idOf(extrasKey, "Tiles/well.png"), idOf(extrasKey, "CREDITS.txt"))) {
			t.Errorf("pack=%s: %q, want its 2 assets", extrasKey, got)
		}
	})

	t.Run("a_pack_and_a_tag_together", func(t *testing.T) {
		page := searchOf(t, ps.getOn(t, "/api/search?pack=sounds&tag=medieval"))
		if page.Total != 0 || len(page.Hits) != 0 {
			t.Errorf("pack=sounds&tag=medieval: %+v, want nothing: the sounds are not tagged", page)
		}
	})

	t.Run("a_bad_tag_is_a_400_naming_it", func(t *testing.T) {
		wantErrorNaming(t, ps.getOn(t, "/api/search?q=roof&tag=two-words"), http.StatusBadRequest, "two-words")
	})

	t.Run("no_word_no_tag_and_no_pack_is_still_a_400", func(t *testing.T) {
		for _, target := range []string{"/api/search", "/api/search?q=&tag=&pack="} {
			wantJSONError(t, ps.getOn(t, target), http.StatusBadRequest)
		}
	})

	t.Run("an_unknown_pack_alone_is_a_400", func(t *testing.T) {
		wantJSONError(t, ps.getOn(t, "/api/search?pack=nope"), http.StatusBadRequest)
	})
}
