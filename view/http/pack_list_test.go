package http_test

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"
)

// listedPacks is GET /api/packs, by key, each pack as its raw json object.
func listedPacks(t *testing.T, ps packServed) map[string]map[string]any {
	t.Helper()
	w := ps.getOn(t, "/api/packs")
	if w.Code != http.StatusOK {
		t.Fatalf("GET /api/packs = %d %s, want 200", w.Code, w.Body)
	}
	var list []map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil {
		t.Fatalf("GET /api/packs: %v", err)
	}
	out := map[string]map[string]any{}
	for _, p := range list {
		out[p["key"].(string)] = p
	}
	return out
}

// TestPackList: /api/packs carries what a row of the packs view shows, so
// the view asks for no pack on its own to draw its list.
func TestPackList(t *testing.T) {
	keys := []string{townKey, extrasKey, rainKey}

	t.Run("each_pack_has_the_size_kinds_and_licence_its_own_route_answers", func(t *testing.T) {
		ps := newPackServed(t)
		list := listedPacks(t, ps)
		for _, key := range keys {
			var one map[string]any
			if err := json.Unmarshal(ps.getOn(t, packURL(key)).Body.Bytes(), &one); err != nil {
				t.Fatalf("GET %s: %v", packURL(key), err)
			}
			for _, field := range []string{"size", "kinds", "licence"} {
				got, ok := list[key][field]
				if !ok {
					t.Errorf("%s: /api/packs has no %q", key, field)
					continue
				}
				if !reflect.DeepEqual(got, one[field]) {
					t.Errorf("%s: %s = %v, want %v as GET %s answers", key, field, got, one[field], packURL(key))
				}
			}
		}
	})

	t.Run("a_confirmed_licence_is_in_the_list", func(t *testing.T) {
		ps := newPackServed(t)
		if w := ps.putOn(t, packURL(townKey, "licence"), `{"file":"Licence.md","label":"CC0"}`, "application/json"); w.Code != http.StatusOK {
			t.Fatalf("PUT licence = %d %s, want 200", w.Code, w.Body)
		}
		got := listedPacks(t, ps)[townKey]["licence"]
		want := map[string]any{"file": "Licence.md", "label": "CC0"}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("licence = %v, want %v", got, want)
		}
	})

	t.Run("samples_are_up_to_4_of_the_packs_own_assets_images_first", func(t *testing.T) {
		ps := newPackServed(t)
		list := listedPacks(t, ps)
		want := map[string][]string{
			townKey:   {idOf(townKey, "Tiles/cobble.png"), idOf(townKey, "Tiles/roof.png")},
			extrasKey: {idOf(extrasKey, "Tiles/well.png")},
			rainKey:   {idOf(rainKey, "roof_rain.wav")},
		}
		for key, images := range want {
			samples, _ := list[key]["samples"].([]any)
			assets := int(list[key]["assets"].(float64))
			if len(samples) != min(4, assets) {
				t.Errorf("%s: samples = %v, want %d of its %d assets", key, list[key]["samples"], min(4, assets), assets)
				continue
			}
			var first []string
			for i, s := range samples {
				m, _ := s.(map[string]any)
				id, _ := m["id"].(string)
				kind, _ := m["kind"].(string)
				if id == "" || kind == "" {
					t.Errorf("%s: sample %v, want an id and a kind", key, s)
				}
				if i < len(images) {
					first = append(first, id)
				}
			}
			if !reflect.DeepEqual(first, images) {
				t.Errorf("%s: the first samples are %v, want %v, by path", key, first, images)
			}
		}
	})
}
