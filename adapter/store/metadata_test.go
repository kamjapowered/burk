package store_test

import (
	"maps"
	"path/filepath"
	"testing"

	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
)

// tagged is a sound of kenney with a filename that says nothing, holding md.
func tagged(p string, md map[string]string) model.Asset {
	a := asset(kenney, p, model.KindAudio, 100, 1)
	a.Metadata = md
	return a
}

// wantFound fails t unless a search for word finds exactly the assets with
// the ids.
func wantFound(t *testing.T, s *store.Store, word string, ids ...string) {
	t.Helper()
	page, err := s.Search(model.Query{Terms: []model.Term{{Word: word}}, Limit: 10})
	if err != nil {
		t.Fatalf("Search(%s): %v", word, err)
	}
	var got []string
	for _, h := range page.Hits {
		got = append(got, h.ID)
	}
	if len(got) != len(ids) || (len(ids) == 1 && got[0] != ids[0]) {
		t.Errorf("Search(%s) found %v, want %v", word, got, ids)
	}
}

func replace(t *testing.T, s *store.Store, assets ...model.Asset) {
	t.Helper()
	if err := s.ReplacePack(kenney, assets); err != nil {
		t.Fatalf("ReplacePack: %v", err)
	}
}

func TestStoredMetadata(t *testing.T) {
	t.Run("the_schema_with_embedded_metadata_has_a_version_past_9", func(t *testing.T) {
		if store.Version <= 9 {
			t.Errorf("store.Version = %d, want it past 9: assets gains a metadata column", store.Version)
		}
	})
	t.Run("an_assets_metadata_comes_back_as_it_was_and_empty_when_it_has_none", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		md := map[string]string{"title": `Door "Slam"`, "description": "line one\nline two, café", "category": "DOORS"}
		with, without := tagged("SFX_04.wav", md), tagged("SFX_05.wav", nil)
		replace(t, s, with, without)
		for _, c := range []struct {
			id   string
			want map[string]string
		}{{with.ID, md}, {without.ID, nil}} {
			got, ok, err := s.Asset(c.id)
			if err != nil || !ok {
				t.Fatalf("Asset(%s) = %v, %v", c.id, ok, err)
			}
			if !maps.Equal(got.Metadata, c.want) {
				t.Errorf("Asset(%s).Metadata = %q, want %q", c.id, got.Metadata, c.want)
			}
		}
	})
}

func TestMetadataSearch(t *testing.T) {
	for _, key := range []string{"description", "category", "notes", "comment"} {
		t.Run("a_generic_filename_is_found_by_a_word_of_its_"+key, func(t *testing.T) {
			s := open(t, filepath.Join(t.TempDir(), "index.db"))
			a := tagged("SFX_04.wav", map[string]string{key: "rusty portcullis"})
			replace(t, s, a, tagged("SFX_05.wav", nil))
			wantFound(t, s, "portcullis", a.ID)
		})
	}
	t.Run("replacing_a_pack_drops_its_old_metadata_terms_and_finds_the_new", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		a := tagged("SFX_04.wav", map[string]string{"comment": "portcullis"})
		replace(t, s, a)
		wantFound(t, s, "portcullis", a.ID)
		a.Metadata = map[string]string{"comment": "drawbridge"}
		replace(t, s, a)
		wantFound(t, s, "portcullis")
		wantFound(t, s, "drawbridge", a.ID)
		a.Metadata = nil
		replace(t, s, a)
		wantFound(t, s, "drawbridge")
	})
	t.Run("retagging_a_pack_keeps_its_assets_metadata_terms", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		a := tagged("SFX_04.wav", map[string]string{"description": "portcullis"})
		replace(t, s, a)
		if err := s.Retag(port.PackTags{Key: kenney.Key, Fingerprint: "f", Pack: []string{"medieval"}}); err != nil {
			t.Fatalf("Retag: %v", err)
		}
		wantFound(t, s, "medieval", a.ID)
		wantFound(t, s, "portcullis", a.ID)
	})
}
