package store_test

import (
	"path/filepath"
	"strings"
	"testing"

	"burk/domain/model"
)

// matches counts the assets_fts rows matching term.
func matches(t *testing.T, path, term string) int {
	t.Helper()
	return scalar[int](t, raw(t, path), `SELECT count(*) FROM assets_fts WHERE assets_fts MATCH '`+term+`'`)
}

func TestSearchTerms(t *testing.T) {
	t.Run("replacing_a_pack_replaces_its_search_terms", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "Audio/footstep_grass.ogg", model.KindAudio, 1, 1)}); err != nil {
			t.Fatalf("first ReplacePack: %v", err)
		}
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "Sprites/door_open.png", model.KindImage, 1, 1)}); err != nil {
			t.Fatalf("second ReplacePack: %v", err)
		}
		if n := matches(t, path, "footstep"); n != 0 {
			t.Errorf("footstep matches %d rows after the pack was replaced, want 0", n)
		}
		if n := matches(t, path, "door"); n != 1 {
			t.Errorf("door matches %d rows, want 1", n)
		}
	})
	// kenney's rows are written, then removed, so tree's rowid follows a gap:
	// a VACUUM that renumbers would move tree off its search row.
	t.Run("search_rows_still_point_at_their_assets_after_a_vacuum", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		other := model.Pack{Key: "assets/other.zip", Name: "other", Kind: model.PackZip, Path: "other.zip", Size: 1}
		gone := asset(kenney, "Audio/footstep_grass.ogg", model.KindAudio, 1, 1)
		tree := asset(other, "Sprites/tree.png", model.KindImage, 1, 1)
		for _, w := range []struct {
			p model.Pack
			a []model.Asset
		}{{kenney, []model.Asset{gone}}, {other, []model.Asset{tree}}, {kenney, nil}} {
			if err := s.ReplacePack(w.p, w.a); err != nil {
				t.Fatalf("ReplacePack(%s): %v", w.p.Key, err)
			}
		}
		db := raw(t, path)
		if _, err := db.Exec(`VACUUM`); err != nil {
			t.Fatalf("VACUUM: %v", err)
		}
		got := scalar[string](t, db, `SELECT a.locator FROM assets_fts f JOIN assets a ON a.seq = f.rowid WHERE assets_fts MATCH 'tree'`)
		if got != tree.Locator {
			t.Errorf("tree's search row points at %s after a VACUUM, want %s", got, tree.Locator)
		}
	})
}

func TestPathTwice(t *testing.T) {
	t.Run("a_pack_listing_a_path_twice_fails_saying_so", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		a := asset(kenney, "a.png", model.KindImage, 1, 1)
		err := s.ReplacePack(kenney, []model.Asset{a, a})
		if err == nil {
			t.Fatal("ReplacePack with a path twice succeeded, want an error")
		}
		if !strings.Contains(err.Error(), "twice") || !strings.Contains(err.Error(), a.Locator) || strings.Contains(err.Error(), "decisions/0003") {
			t.Errorf("the error %q should say %s is listed twice, not call it an id collision", err, a.Locator)
		}
	})
}
