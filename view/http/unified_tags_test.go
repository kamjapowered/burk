package http_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"testing"

	"burk/adapter/conf"
	httpview "burk/view/http"
)

func TestUnifiedTags(t *testing.T) {
	door := idOf(kenneyKey, "Sprites/door_open.png")
	doorSound := idOf(kenneyKey, "Audio/door_open.ogg")
	rain := idOf(kenneyKey, "Audio/rain.wav")
	blip := idOf(extraKey, "blip.wav")
	thunder := idOf(soundsKey, "thunder.wav")

	searchResult := func(t *testing.T, s served, url string) httpview.SearchResult {
		t.Helper()
		w := get(t, s.h, url)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s: status %d: %s", url, w.Code, w.Body)
		}
		var out httpview.SearchResult
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("GET %s: unmarshal: %v: %s", url, err, w.Body)
		}
		return out
	}

	t.Run("search_accepts_repeatable_tag_params_with_and_semantics", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"medieval"}}))
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: doorSound, Words: []string{"medieval"}}))

		res := searchResult(t, s, "/api/search?tag=audio&tag=sfx&tag=medieval")
		if res.Total != 1 || len(res.Hits) != 1 || res.Hits[0].ID != doorSound {
			t.Errorf("GET /api/search?tag=audio&tag=sfx&tag=medieval = %+v, want only door_open.ogg", res.Hits)
		}
		resImg := searchResult(t, s, "/api/search?tag=image&tag=medieval")
		if resImg.Total != 1 || len(resImg.Hits) != 1 || resImg.Hits[0].ID != door {
			t.Errorf("GET /api/search?tag=image&tag=medieval = %+v, want only door_open.png", resImg.Hits)
		}
	})

	t.Run("search_kind_sugar_matches_image_tagged_audio_and_updates_counts", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"audio"}}))

		res := searchResult(t, s, "/api/search?kind=audio")
		var got []string
		for _, h := range res.Hits {
			got = append(got, h.ID)
		}
		slices.Sort(got)
		want := []string{door, doorSound, rain, blip, thunder}
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("GET /api/search?kind=audio hits = %q, want %q", got, want)
		}
		if res.Total != 5 {
			t.Errorf("GET /api/search?kind=audio total = %d, want 5", res.Total)
		}
		if res.Counts["audio"] != 5 {
			t.Errorf("GET /api/search?kind=audio counts.audio = %d, want 5", res.Counts["audio"])
		}
		if res.Counts["image"] != 3 {
			t.Errorf("GET /api/search?kind=audio counts.image = %d, want 3", res.Counts["image"])
		}
	})

	t.Run("search_returns_tag_counts_for_non_kind_tags", func(t *testing.T) {
		s := newServed(t, nil)
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"medieval"}}))

		res := searchResult(t, s, "/api/search")
		if res.TagCounts["medieval"] != 1 {
			t.Errorf("tag_counts[medieval] = %d, want 1 (full: %v)", res.TagCounts["medieval"], res.TagCounts)
		}
		if res.TagCounts["sfx"] != 4 {
			t.Errorf("tag_counts[sfx] = %d, want 4 (full: %v)", res.TagCounts["sfx"], res.TagCounts)
		}
		for _, k := range []string{"image", "audio", "video", "model", "animation", "font", "other"} {
			if n, ok := res.TagCounts[k]; ok {
				t.Errorf("tag_counts included kind tag %q = %d", k, n)
			}
		}
	})

	t.Run("asset_endpoint_returns_derived_tags_while_keeping_tags_and_pack_tags_as_owner_tags", func(t *testing.T) {
		s := newServed(t, nil)
		if err := conf.WriteTags(s.tags, map[string][]string{kenneyKey: {"medieval"}}); err != nil {
			t.Fatal(err)
		}
		answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"cozy"}}))

		a := answeredAsset(t, get(t, s.h, "/api/assets/"+door))
		if !reflect.DeepEqual(a.Tags, []string{"cozy", "medieval"}) {
			t.Errorf("asset tags = %q, want [cozy medieval]", a.Tags)
		}
		if want := []httpview.PackTag{{Tag: "medieval", Pack: kenneyKey}}; !reflect.DeepEqual(a.PackTags, want) {
			t.Errorf("asset pack_tags = %+v, want %+v", a.PackTags, want)
		}
		if !reflect.DeepEqual(a.DerivedTags, []string{"image"}) {
			t.Errorf("asset derived_tags = %q, want [image]", a.DerivedTags)
		}

		r := answeredAsset(t, get(t, s.h, "/api/assets/"+rain))
		if !reflect.DeepEqual(r.Tags, []string{"medieval"}) {
			t.Errorf("rain tags = %q, want [medieval]", r.Tags)
		}
		if !reflect.DeepEqual(r.DerivedTags, []string{"audio", "sfx"}) {
			t.Errorf("rain derived_tags = %q, want [audio sfx]", r.DerivedTags)
		}
	})
}
