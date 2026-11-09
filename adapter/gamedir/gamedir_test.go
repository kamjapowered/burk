package gamedir

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"burk/domain/model"
)

func TestWrite(t *testing.T) {
	t.Run("a_write_check_refuses_leaves_the_file_as_it_was_and_no_temp_file", func(t *testing.T) {
		g := Game(t.TempDir())
		p := filepath.Join(string(g), "images", "door.png")
		if err := g.Write("images/door.png", strings.NewReader("old"), func(model.FileSum) error { return nil }); err != nil {
			t.Fatal(err)
		}
		err := g.Write("images/door.png", strings.NewReader("new bytes"), func(model.FileSum) error { return errors.New("bad sum") })
		if err == nil {
			t.Fatal("Write with a refusing check succeeded, want its error")
		}
		if data, _ := os.ReadFile(p); string(data) != "old" {
			t.Errorf("images/door.png holds %q, want %q", data, "old")
		}
		if entries, _ := os.ReadDir(filepath.Dir(p)); len(entries) != 1 {
			t.Errorf("images/ holds %d files, want only door.png", len(entries))
		}
	})
	t.Run("check_sees_the_size_and_crc32_written", func(t *testing.T) {
		g := Game(t.TempDir())
		var got model.FileSum
		if err := g.Write("a.ogg", bytes.NewReader([]byte("ogg click")), func(s model.FileSum) error { got = s; return nil }); err != nil {
			t.Fatal(err)
		}
		if want := (model.FileSum{Size: 9, CRC32: 0x8a94b119}); got != want {
			t.Errorf("check saw %+v, want %+v", got, want)
		}
	})
}

func TestManifest(t *testing.T) {
	t.Run("a_written_manifest_reads_back_the_same", func(t *testing.T) {
		g := Game(t.TempDir())
		m := model.Manifest{Files: []model.ManifestFile{
			{File: "audio/a.ogg", Pack: "assets/k.zip", Path: "a.ogg", CRC32: 0x0000beef, Size: 3},
			{File: "images/b.png", Pack: "assets/s", Path: "b.png", CRC32: 1, Size: 4,
				Licence: &model.Licence{Label: "CC0"}},
		}}
		if err := g.WriteManifest(m); err != nil {
			t.Fatal(err)
		}
		got, ok, err := g.Manifest()
		if err != nil || !ok || !reflect.DeepEqual(got, m) {
			t.Errorf("Manifest() = %+v, %v, %v, want %+v", got, ok, err, m)
		}
	})
	t.Run("no_burk_json_is_no_manifest", func(t *testing.T) {
		if _, ok, err := Game(t.TempDir()).Manifest(); ok || err != nil {
			t.Errorf("Manifest() of an empty folder = %v, %v, want false, nil", ok, err)
		}
	})
	t.Run("an_unknown_field_in_burk_json_is_an_error", func(t *testing.T) {
		g := Game(t.TempDir())
		if err := os.WriteFile(filepath.Join(string(g), "burk.json"), []byte(`{"files": [], "extra": 1}`), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, _, err := g.Manifest(); err == nil {
			t.Error("Manifest() read an unknown field, want an error")
		}
	})
	t.Run("a_game_that_does_not_exist_is_refused", func(t *testing.T) {
		if _, err := Games(t.TempDir()).Open("nope"); err == nil || !strings.Contains(err.Error(), "nope") {
			t.Errorf("Open(nope) = %v, want an error naming it", err)
		}
	})
}
