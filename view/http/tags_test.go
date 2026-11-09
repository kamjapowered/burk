package http_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"burk/adapter/conf"
	httpview "burk/view/http"
)

// put sends PUT target with body as json, from the browser on this machine;
// ct overrides the Content-Type when given.
func put(t *testing.T, h http.Handler, target, body string, ct ...string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(http.MethodPut, target, strings.NewReader(body))
	r.Host = "127.0.0.1:8095"
	r.Header.Set("Content-Type", "application/json")
	if len(ct) > 0 {
		r.Header.Set("Content-Type", ct[0])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// editTags sends a TagEdit and returns the answer.
func editTags(t *testing.T, s served, edit httpview.TagEdit) *httptest.ResponseRecorder {
	t.Helper()
	b, err := json.Marshal(edit)
	if err != nil {
		t.Fatal(err)
	}
	return put(t, s.h, "/api/tags", string(b))
}

// answeredAsset fails unless w is a 200 Asset, and returns it.
func answeredAsset(t *testing.T, w *httptest.ResponseRecorder) httpview.Asset {
	t.Helper()
	if w.Code != http.StatusOK || mediaType(w) != "application/json" {
		t.Fatalf("status %d, %s: %s, want 200 json", w.Code, w.Header().Get("Content-Type"), w.Body)
	}
	var a httpview.Asset
	if err := json.Unmarshal(w.Body.Bytes(), &a); err != nil {
		t.Fatalf("not an Asset: %v: %s", err, w.Body)
	}
	return a
}

// readTagsFile is the served tags.json, none when it is missing.
func readTagsFile(t *testing.T, s served) map[string][]string {
	t.Helper()
	tags, err := conf.ReadTags(s.tags)
	if err != nil {
		t.Fatalf("read %s: %v", s.tags, err)
	}
	return tags
}

// TestPutTags is decisions/0011 in the browser: PUT /api/tags edits an
// asset's tags through the same service as burk tag, in the same tags.json,
// and answers the asset as /api/assets/{id} does after the edit.
func TestPutTags(t *testing.T) {
	door := idOf(kenneyKey, "Sprites/door_open.png")
	doorLocator := kenneyKey + "!/Sprites/door_open.png"

	t.Run("adds_the_words_and_answers_the_asset_with_its_tags", func(t *testing.T) {
		s := newServed(t, nil)
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui", "Cozy"}}))
		if a.ID != door || a.Kind != "image" || a.Path != "Sprites/door_open.png" || a.Pack != kenneyKey {
			t.Errorf("answered %+v, want the asset %s", a, door)
		}
		if want := []string{"cozy", "ui"}; !reflect.DeepEqual(a.Tags, want) {
			t.Errorf("answered tags %q, want %q: lower-cased and sorted, as burk tag writes them", a.Tags, want)
		}
		if got := answeredAsset(t, get(t, s.h, "/api/assets/"+door)).Tags; !reflect.DeepEqual(got, []string{"cozy", "ui"}) {
			t.Errorf("/api/assets after the edit: tags %q, want [cozy ui]", got)
		}
	})

	t.Run("writes_tags.json_keyed_by_the_asset's_locator", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}}))
		want := map[string][]string{doorLocator: {"ui"}}
		if got := readTagsFile(t, s); !reflect.DeepEqual(got, want) {
			t.Errorf("tags.json %v, want %v", got, want)
		}
	})

	t.Run("removes_the_words_with_remove", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"cozy", "ui"}}))
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}, Remove: true}))
		if !reflect.DeepEqual(a.Tags, []string{"cozy"}) {
			t.Errorf("after removing ui: tags %q, want [cozy]", a.Tags)
		}
		if got := readTagsFile(t, s)[doorLocator]; !reflect.DeepEqual(got, []string{"cozy"}) {
			t.Errorf("tags.json holds %q for the door, want [cozy]", got)
		}
	})

	t.Run("removing_the_last_word_leaves_the_asset_untagged", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}}))
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}, Remove: true}))
		if len(a.Tags) != 0 {
			t.Errorf("tags %q, want none", a.Tags)
		}
		if got, ok := readTagsFile(t, s)[doorLocator]; ok {
			t.Errorf("tags.json still holds %q for the door, want its key gone", got)
		}
	})

	t.Run("the_answer_holds_the_tags_of_the_pack_around_the_asset_too", func(t *testing.T) {
		s := newServed(t, nil)
		if err := conf.WriteTags(s.tags, map[string][]string{kenneyKey: {"medieval"}}); err != nil {
			t.Fatal(err)
		}
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}}))
		if !reflect.DeepEqual(a.Tags, []string{"medieval", "ui"}) {
			t.Errorf("tags %q, want [medieval ui]: the asset's own and its pack's, as burk info shows them", a.Tags)
		}
	})

	t.Run("a_tagged_asset_is_found_by_its_tag", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"cozy"}}))
		w := get(t, s.h, "/api/search?q=cozy")
		var page httpview.SearchResult
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &page) != nil {
			t.Fatalf("q=cozy: status %d: %s", w.Code, w.Body)
		}
		if page.Total != 1 || len(page.Hits) != 1 || page.Hits[0].ID != door {
			t.Errorf("q=cozy found %+v, want only the door: the index's search terms follow the edit, as with burk tag", page.Hits)
		}
	})

	errs := []struct {
		name   string
		before map[string][]string // tags.json before the edit
		body   string
		status int
		naming string // what the error's message must hold
	}{
		{"a_word_that_is_not_one_word_is_a_400_naming_it", nil,
			`{"id":"` + door + `","words":["ui","two-words"]}`, http.StatusBadRequest, "two-words"},
		{"an_empty_word_is_a_400", nil,
			`{"id":"` + door + `","words":[""]}`, http.StatusBadRequest, "empty"},
		{"no_words_is_a_400", nil,
			`{"id":"` + door + `","words":[]}`, http.StatusBadRequest, "word"},
		{"no_id_is_a_400", nil,
			`{"words":["ui"]}`, http.StatusBadRequest, "id"},
		{"a_body_that_is_not_json_is_a_400", nil,
			`ui cozy`, http.StatusBadRequest, "json"},
		{"an_unknown_id_is_a_404_naming_it", nil,
			`{"id":"zzzzzzzzzz","words":["ui"]}`, http.StatusNotFound, "zzzzzzzzzz"},
		{"a_pack_key_is_not_an_asset's_id", nil,
			`{"id":"` + soundsKey + `","words":["ui"]}`, http.StatusNotFound, soundsKey},
		{"removing_a_word_the_asset_lacks_is_a_400_naming_it", map[string][]string{doorLocator: {"ui"}},
			`{"id":"` + door + `","words":["ghost"],"remove":true}`, http.StatusBadRequest, "ghost"},
		{"removing_a_tag_of_the_pack_from_the_asset_is_a_400_naming_the_pack", map[string][]string{kenneyKey: {"medieval"}},
			`{"id":"` + door + `","words":["medieval"],"remove":true}`, http.StatusBadRequest, kenneyKey},
	}
	for _, c := range errs {
		t.Run(c.name, func(t *testing.T) {
			s := newServed(t, nil)
			if c.before != nil {
				if err := conf.WriteTags(s.tags, c.before); err != nil {
					t.Fatal(err)
				}
			}
			w := put(t, s.h, "/api/tags", c.body)
			wantJSONError(t, w, c.status)
			var body httpview.ErrorBody
			json.Unmarshal(w.Body.Bytes(), &body)
			if !strings.Contains(body.Error, c.naming) {
				t.Errorf("error %q, want it to name %q", body.Error, c.naming)
			}
			want := c.before
			if want == nil {
				want = map[string][]string{}
			}
			if got := readTagsFile(t, s); !reflect.DeepEqual(got, want) {
				t.Errorf("tags.json %v after a refused edit, want it as it was, %v", got, want)
			}
		})
	}

	types := []struct{ name, ct string }{
		{"text_plain", "text/plain"},
		{"a_form", "application/x-www-form-urlencoded"},
		{"no_content_type", ""},
	}
	for _, c := range types {
		t.Run("only_json_is_accepted_not_"+c.name, func(t *testing.T) {
			s := newServed(t, nil)
			w := put(t, s.h, "/api/tags", `{"id":"`+door+`","words":["ui"]}`, c.ct)
			wantJSONError(t, w, http.StatusUnsupportedMediaType)
			if got := readTagsFile(t, s); len(got) != 0 {
				t.Errorf("tags.json %v, want nothing written (decisions/0007)", got)
			}
		})
	}
}
