package store_test

import (
	"path/filepath"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

func TestUnreadablePack(t *testing.T) {
	t.Run("an_unreadable_packs_error_and_stamp_survive_a_reopen", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		at := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
		p := model.Pack{Key: "assets/bad.zip", Name: "bad", Kind: model.PackZip, Path: "bad.zip", Size: 4, Error: "zip: not a valid zip file"}
		s := open(t, path)
		if err := s.ReplaceStamped(port.Stamped{Pack: p, ModTime: at}); err != nil {
			t.Fatal(err)
		}
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
		s = open(t, path)
		packs, err := s.Packs()
		if err != nil || len(packs) != 1 || packs[0] != p {
			t.Errorf("Packs() = %+v (%v), want %+v", packs, err, p)
		}
		stored, err := s.Stamps()
		if got := stored.Packs[p.Key]; err != nil || got.Size != 4 || !got.ModTime.Equal(at) {
			t.Errorf("Stamps() has %+v (%v), want size 4 at %v", got, err, at)
		}
	})
}
