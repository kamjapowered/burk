package store_test

import (
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/model"
)

func TestMeta(t *testing.T) {
	t.Run("width_height_and_duration_are_kept_with_the_row", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		tile := asset(kenney, "Sprites/tile.png", model.KindImage, 900, 1)
		tile.Meta = model.Meta{Width: 64, Height: 32}
		step := asset(kenney, "Audio/step.ogg", model.KindAudio, 4000, 2)
		step.Meta = model.Meta{Duration: 2500 * time.Millisecond}
		long := asset(kenney, "Audio/theme.flac", model.KindAudio, 9000, 3)
		long.Meta = model.Meta{Duration: 3*time.Minute + 1234*time.Millisecond}
		want := []model.Asset{step, long, tile}
		if err := s.ReplacePack(kenney, want); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		got, err := s.Assets(kenney.Key)
		if err != nil {
			t.Fatalf("Assets: %v", err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("the index holds\n%+v\nwant\n%+v", got, want)
		}
	})
	t.Run("a_file_probe_cannot_read_keeps_its_row_without_metadata", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		broken := asset(kenney, "Sprites/broken.png", model.KindImage, 7, 1)
		notes := asset(kenney, "notes.txt", model.KindOther, 5, 2)
		if err := s.ReplacePack(kenney, []model.Asset{broken, notes}); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		got, err := s.Assets(kenney.Key)
		if err != nil {
			t.Fatalf("Assets: %v", err)
		}
		if want := []model.Asset{broken, notes}; !reflect.DeepEqual(got, want) {
			t.Errorf("the index holds\n%+v\nwant both rows, without metadata\n%+v", got, want)
		}
	})
	t.Run("the_schema_with_metadata_has_a_new_version", func(t *testing.T) {
		if store.Version <= 3 {
			t.Errorf("store.Version = %d, want it bumped past 3: schema.sql gains the metadata (decisions/0002)", store.Version)
		}
	})
}
