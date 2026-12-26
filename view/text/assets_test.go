package text

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"burk/domain/model"
)

// sampleImage is an image in a zip, its crc32 and size in pixels known.
var sampleImage = model.Asset{
	ID: "k7q2m4xw9d", Locator: "assets/kenney-game-assets-all-in-1-3-7-0.zip!/2D assets/Tiles/door_open.png",
	Pack: "assets/kenney-game-assets-all-in-1-3-7-0.zip", Path: "2D assets/Tiles/door_open.png",
	Kind: model.KindImage, Size: 1234, CRC32: 0x0a1b2c3d, HasCRC32: true,
	Meta: model.Meta{Width: 64, Height: 64},
}

// sampleSound is a loose sound whose crc32 is not known yet.
var sampleSound = model.Asset{
	ID: "3f8hq1z0ab", Locator: "assets/kevin-macleod!/Footsteps/footstep_grass.ogg",
	Pack: "assets/kevin-macleod", Path: "Footsteps/footstep_grass.ogg",
	Kind: model.KindAudio, Size: 20480, Meta: model.Meta{Duration: 420 * time.Millisecond},
}

// sampleModel is a model in a zip nested in a zip, with no metadata.
var sampleModel = model.Asset{
	ID: "m2n4p6r8tv", Locator: "assets/kenney-game-assets-all-in-1-3-7-0.zip!/3D assets/Foo Bar.zip!/Models/door.glb",
	Pack: "assets/kenney-game-assets-all-in-1-3-7-0.zip!/3D assets/Foo Bar.zip", Path: "Models/door.glb",
	Kind: model.KindModel, Size: 5000, CRC32: 0xfeedbeef, HasCRC32: true,
}

// samplePage holds three hits of five: an image, a sound, a model. its
// counts leave out the kinds none matched.
var samplePage = model.Page{
	Total:  5,
	Counts: map[model.Kind]int{model.KindImage: 2, model.KindAudio: 1, model.KindModel: 2},
	Hits: []model.Hit{
		{Asset: sampleImage, PackName: "kenney-game-assets-all-in-1-3-7-0"},
		{Asset: sampleSound, PackName: "kevin-macleod"},
		{Asset: sampleModel, PackName: "Foo Bar"},
	},
}

// samplePackInfo is a zip with assets of every kind.
var samplePackInfo = model.PackInfo{
	Pack:   samplePacks[1],
	Assets: 93371,
	Kinds: map[model.Kind]int{
		model.KindImage: 64051, model.KindAudio: 1200, model.KindFont: 30,
		model.KindModel: 16522, model.KindArchive: 7, model.KindOther: 11561,
	},
}

// sampleTaggedImage is sampleImage with tags: its own and its pack's.
var sampleTaggedImage = model.AssetInfo{Asset: sampleImage, Tags: []string{"door", "medieval", "ui"}}

// sampleTaggedPack is samplePackInfo tagged by the owner, its licence not
// confirmed and without candidates.
var sampleTaggedPack = func() model.PackInfo {
	p := samplePackInfo
	p.Tags = []string{"cozy", "medieval"}
	return p
}()

// golden fails t when got differs from testdata/name. the golden files are
// changed only by a tester.
func golden(t *testing.T, name string, got []byte) {
	t.Helper()
	want, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Errorf("output differs from testdata/%s\ngot:\n%s\nwant:\n%s", name, got, want)
	}
}

// TestSearchAndInfo compares burk search's and burk info's output with the
// golden files in testdata/, in plain text and in json.
func TestSearchAndInfo(t *testing.T) {
	cases := []struct {
		name   string
		render func(*bytes.Buffer) error
		golden string
	}{
		{"search_prints_one_line_per_hit_id_kind_meta_pack_name_path_then_how_many_more",
			func(b *bytes.Buffer) error { return Search(b, samplePage) }, "search.txt"},
		{"search_json_is_one_document_with_the_total_the_counts_of_every_tab_and_the_hits",
			func(b *bytes.Buffer) error { return SearchJSON(b, samplePage) }, "search.json"},
		{"info_of_an_image_prints_one_fact_per_line_crc32_and_size_in_pixels_included",
			func(b *bytes.Buffer) error { return Asset(b, model.AssetInfo{Asset: sampleImage}) }, "info_image.txt"},
		{"info_of_a_sound_prints_its_length_and_no_unknown_crc32",
			func(b *bytes.Buffer) error { return Asset(b, model.AssetInfo{Asset: sampleSound}) }, "info_sound.txt"},
		{"info_json_of_an_image_is_one_asset_document",
			func(b *bytes.Buffer) error { return AssetJSON(b, model.AssetInfo{Asset: sampleImage}) }, "info_image.json"},
		{"info_json_of_a_sound_leaves_out_what_is_unknown",
			func(b *bytes.Buffer) error { return AssetJSON(b, model.AssetInfo{Asset: sampleSound}) }, "info_sound.json"},
		{"info_of_a_pack_prints_key_name_kind_size_and_its_assets_by_kind",
			func(b *bytes.Buffer) error { return PackInfo(b, samplePackInfo) }, "info_pack.txt"},
		{"info_json_of_a_pack_is_one_pack_document_with_its_counts_by_kind",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, samplePackInfo) }, "info_pack.json"},
		{"info_of_a_tagged_image_ends_with_its_tags_on_one_line",
			func(b *bytes.Buffer) error { return Asset(b, sampleTaggedImage) }, "info_image_tags.txt"},
		{"info_json_of_a_tagged_image_holds_its_tags",
			func(b *bytes.Buffer) error { return AssetJSON(b, sampleTaggedImage) }, "info_image_tags.json"},
		{"info_of_a_tagged_pack_prints_its_tags_after_its_assets",
			func(b *bytes.Buffer) error { return PackInfo(b, sampleTaggedPack) }, "info_pack_tags.txt"},
		{"info_json_of_a_tagged_pack_holds_its_tags_before_its_licence",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, sampleTaggedPack) }, "info_pack_tags.json"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var got bytes.Buffer
			if err := c.render(&got); err != nil {
				t.Fatalf("render: %v", err)
			}
			golden(t, c.golden, got.Bytes())
		})
	}
}

func TestSearchEmpty(t *testing.T) {
	t.Run("no_hits_prints_nothing", func(t *testing.T) {
		var got bytes.Buffer
		if err := Search(&got, model.Page{}); err != nil {
			t.Fatalf("Search: %v", err)
		}
		if got.Len() != 0 {
			t.Errorf("Search of no hits printed %q, want nothing", got.String())
		}
	})
	t.Run("a_page_holding_every_hit_says_no_more", func(t *testing.T) {
		var got bytes.Buffer
		p := model.Page{Total: 1, Hits: samplePage.Hits[:1]}
		if err := Search(&got, p); err != nil {
			t.Fatalf("Search: %v", err)
		}
		if n := bytes.Count(got.Bytes(), []byte("\n")); n != 1 {
			t.Errorf("Search of its only hit printed\n%s\nwant one line", got.String())
		}
	})
	t.Run("no_hits_in_json_is_a_total_of_0_and_an_empty_list_not_null", func(t *testing.T) {
		var got bytes.Buffer
		if err := SearchJSON(&got, model.Page{}); err != nil {
			t.Fatalf("SearchJSON: %v", err)
		}
		var doc struct {
			Total *int              `json:"total"`
			Hits  []json.RawMessage `json:"hits"`
		}
		if err := json.Unmarshal(got.Bytes(), &doc); err != nil {
			t.Fatalf("SearchJSON of no hits printed %q: %v", got.String(), err)
		}
		if doc.Total == nil || *doc.Total != 0 || doc.Hits == nil {
			t.Errorf("SearchJSON of no hits printed %q, want \"total\": 0 and \"hits\": []", got.String())
		}
	})
	t.Run("no_hits_in_json_counts_every_tab_0_not_null", func(t *testing.T) {
		var got bytes.Buffer
		if err := SearchJSON(&got, model.Page{}); err != nil {
			t.Fatalf("SearchJSON: %v", err)
		}
		var doc struct {
			Counts map[string]*int `json:"counts"`
		}
		if err := json.Unmarshal(got.Bytes(), &doc); err != nil {
			t.Fatalf("SearchJSON of no hits printed %q: %v", got.String(), err)
		}
		if len(doc.Counts) != 7 {
			t.Errorf("SearchJSON of no hits printed %q, want \"counts\" holding seven tab tags", got.String())
		}
		for _, k := range []model.Kind{"image", "audio", "video", "model", "animation", "font", "other"} {
			if n := doc.Counts[string(k)]; n == nil || *n != 0 {
				t.Errorf("SearchJSON of no hits printed %q, want \"counts\" with %q: 0", got.String(), k)
			}
		}
	})
	t.Run("a_pack_with_no_assets_prints_assets_0", func(t *testing.T) {
		var got bytes.Buffer
		if err := PackInfo(&got, model.PackInfo{Pack: samplePacks[0]}); err != nil {
			t.Fatalf("PackInfo: %v", err)
		}
		want := "key  assets\nname  assets\nkind  loose\nsize  31\nassets  0\nlicence  not confirmed\n"
		if got.String() != want {
			t.Errorf("PackInfo of an empty pack printed\n%s\nwant\n%s", got.String(), want)
		}
	})
}
