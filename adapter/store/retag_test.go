package store_test

import (
	"path/filepath"
	"testing"

	"burk/domain/model"
	"burk/domain/port"
)

func TestRetag(t *testing.T) {
	t.Run("retag_of_a_pack_removed_since_is_nothing_to_do", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "door.png", model.KindImage, 10, 1)}); err != nil {
			t.Fatal(err)
		}
		if err := s.RemovePacks([]string{kenney.Key}); err != nil {
			t.Fatal(err)
		}
		if err := s.Retag(port.PackTags{Key: kenney.Key, Fingerprint: "f", Pack: []string{"ui"}}); err != nil {
			t.Errorf("Retag of a pack removed since = %v, want nil", err)
		}
		if prints, err := s.TagFingerprints(); err != nil || len(prints) != 0 {
			t.Errorf("TagFingerprints after = %v, %v; want none", prints, err)
		}
	})
	t.Run("retag_writes_the_tags_into_the_search_terms", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "door.png", model.KindImage, 10, 1)}); err != nil {
			t.Fatal(err)
		}
		if err := s.Retag(port.PackTags{Key: kenney.Key, Fingerprint: "f", Pack: []string{"ui"}}); err != nil {
			t.Fatalf("Retag: %v", err)
		}
		if n := scalar[int](t, raw(t, path), `SELECT count(*) FROM assets_fts WHERE assets_fts MATCH 'tags : ui'`); n != 1 {
			t.Errorf("assets tagged ui = %d, want 1", n)
		}
	})
}
