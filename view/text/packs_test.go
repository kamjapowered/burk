package text

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"burk/domain/model"
)

// samplePacks has one pack of each kind, a key with spaces, and a zip nested
// in a zip.
var samplePacks = []model.Pack{
	{Key: "assets", Name: "assets", Kind: model.PackLoose, Path: "", Size: 31, Assets: 3},
	{Key: "assets/kenney-game-assets-all-in-1-3-7-0.zip", Name: "kenney-game-assets-all-in-1-3-7-0", Kind: model.PackZip, Path: "kenney-game-assets-all-in-1-3-7-0.zip", Size: 541203456, Assets: 93371},
	{Key: "assets/kenney-game-assets-all-in-1-3-7-0.zip!/2D assets/Foo.zip", Name: "Foo", Kind: model.PackZip, Path: "kenney-game-assets-all-in-1-3-7-0.zip!/2D assets/Foo.zip", Size: 2048, Assets: 12},
	{Key: "assets/kevin-macleod", Name: "kevin-macleod", Kind: model.PackFolder, Path: "kevin-macleod", Size: 8812, Assets: 2},
	{Key: "assets/kevin-macleod/2D assets/Foo Bar.zip", Name: "Foo Bar", Kind: model.PackZip, Path: "kevin-macleod/2D assets/Foo Bar.zip", Size: 1024, Assets: 0},
}

// TestPacks compares burk packs' output with the golden files in testdata/.
// they are changed only by a tester.
func TestPacks(t *testing.T) {
	cases := []struct {
		name   string
		render func(*bytes.Buffer, []model.Pack) error
		golden string
	}{
		{"plain_text_is_key_name_kind_size_assets_two_spaces_apart",
			func(b *bytes.Buffer, p []model.Pack) error { return Packs(b, p) }, "packs.txt"},
		{"json_is_one_document_with_key_name_kind_size_assets",
			func(b *bytes.Buffer, p []model.Pack) error { return PacksJSON(b, p) }, "packs.json"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var got bytes.Buffer
			if err := c.render(&got, samplePacks); err != nil {
				t.Fatalf("render: %v", err)
			}
			want, err := os.ReadFile(filepath.Join("testdata", c.golden))
			if err != nil {
				t.Fatal(err)
			}
			if got.String() != string(want) {
				t.Errorf("output differs from testdata/%s\ngot:\n%s\nwant:\n%s", c.golden, got.String(), want)
			}
		})
	}
}

func TestPacksJSONEmpty(t *testing.T) {
	t.Run("no_packs_is_an_empty_list_not_null", func(t *testing.T) {
		var got bytes.Buffer
		if err := PacksJSON(&got, nil); err != nil {
			t.Fatalf("PacksJSON: %v", err)
		}
		var doc struct {
			Packs []json.RawMessage `json:"packs"`
		}
		if err := json.Unmarshal(got.Bytes(), &doc); err != nil {
			t.Fatalf("PacksJSON(nil) printed %q: %v", got.String(), err)
		}
		if doc.Packs == nil {
			t.Errorf("PacksJSON(nil) printed %q, want \"packs\": []", got.String())
		}
	})
}
