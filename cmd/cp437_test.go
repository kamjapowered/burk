package cmd

import (
	"encoding/json"
	"fmt"
	"hash/crc32"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"

	"burk/adapter/store"
	"burk/testkit"
)

// writeCP437Root builds <home>/assets and returns it: one zip written by an
// old tool, its names without the utf-8 flag, every entry stored:
//
//	assets/old.zip                               M\x81ll/door_\x9c\xa4.png (cp437: Müll/door_£ñ.png)
//	                                             Grün/door.png (valid utf-8, flag clear)
//	assets/old.zip!/Roguelike Pack (15\x81).zip  door_a\xa4o.png (cp437: door_año.png)
func writeCP437Root(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	inner := testkit.ZipBytes(t, testkit.File{Path: "door_a\xa4o.png", Data: []byte(cpNestedData), Stored: true, NonUTF8: true})
	testkit.WriteZip(t, filepath.Join(root, "old.zip"),
		testkit.File{Path: "M\x81ll/door_\x9c\xa4.png", Data: []byte(cpMullData), Stored: true, NonUTF8: true},
		testkit.File{Path: "Grün/door.png", Data: []byte(cpGrunData), Stored: true, NonUTF8: true},
		testkit.File{Path: "Roguelike Pack (15\x81).zip", Data: inner, Stored: true, NonUTF8: true})
	return root
}

// the packs and assets of writeCP437Root, as they are named once decoded.
const (
	cpOldKey     = "assets/old.zip"
	cpNestedKey  = cpOldKey + "!/Roguelike Pack (15ü).zip"
	cpMullPath   = "Müll/door_£ñ.png"
	cpGrunPath   = "Grün/door.png"
	cpNestedPath = "door_año.png"
	cpMullData   = "png müll door"
	cpGrunData   = "png grün door"
	cpNestedData = "png año door"
)

var (
	cpMull   = idOf(cpOldKey, cpMullPath)
	cpGrun   = idOf(cpOldKey, cpGrunPath)
	cpNested = idOf(cpNestedKey, cpNestedPath)
)

// cpLocators are every asset of writeCP437Root, by decoded locator.
var cpLocators = []string{cpOldKey + "!/" + cpMullPath, cpOldKey + "!/" + cpGrunPath, cpNestedKey + "!/" + cpNestedPath}

// burkOK runs burk with args and fails t when it fails, or when it prints
// anything that is not valid utf-8. it returns stdout.
func burkOK(t *testing.T, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, args...)
	if err != nil {
		t.Fatalf("burk %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	if !utf8.ValidString(out) {
		t.Fatalf("burk %s printed %q, not valid utf-8", strings.Join(args, " "), out)
	}
	return out
}

// infoPath runs burk info id --json and returns the asset's pack and path.
func infoPath(t *testing.T, root, id string) (string, string) {
	t.Helper()
	out := burkOK(t, "info", id, "--json", "--root", root)
	var doc struct {
		Asset *struct {
			Pack string `json:"pack"`
			Path string `json:"path"`
		} `json:"asset"`
	}
	if err := json.Unmarshal([]byte(out), &doc); err != nil || doc.Asset == nil {
		t.Fatalf("burk info %s --json printed %q (%v), want an asset document", id, out, err)
	}
	return doc.Asset.Pack, doc.Asset.Path
}

func TestCP437(t *testing.T) {
	t.Run("the_index_version_is_bumped_past_4_so_a_cached_index_of_raw_names_is_rebuilt", func(t *testing.T) {
		if store.Version <= 4 {
			t.Errorf("store.Version = %d, want it bumped past 4: an index built before holds raw cp437 names (decisions/0002)", store.Version)
		}
	})
	t.Run("a_cp437_asset_name_is_decoded_and_its_id_is_that_of_the_decoded_locator", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		pack, path := infoPath(t, root, cpMull)
		if pack != cpOldKey || path != cpMullPath {
			t.Errorf("burk info %s --json held %s!/%s, want %s!/%s", cpMull, pack, path, cpOldKey, cpMullPath)
		}
	})
	t.Run("a_valid_utf_8_name_without_the_utf_8_flag_is_left_alone", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		if _, path := infoPath(t, root, cpGrun); path != cpGrunPath {
			t.Errorf("burk info %s --json held the path %q, want %q", cpGrun, path, cpGrunPath)
		}
	})
	t.Run("an_asset_of_a_cp437_named_nested_zip_has_a_utf_8_key_and_path", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		pack, path := infoPath(t, root, cpNested)
		if pack != cpNestedKey || path != cpNestedPath {
			t.Errorf("burk info %s --json held %s!/%s, want %s!/%s", cpNested, pack, path, cpNestedKey, cpNestedPath)
		}
	})
	t.Run("search_json_is_valid_utf_8_with_decoded_ids_packs_and_paths", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		out := burkOK(t, "search", "door", "--json", "--root", root)
		var doc searchJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk search door --json printed %q, not json: %v", out, err)
		}
		var got, ids []string
		for _, h := range doc.Hits {
			got = append(got, h.Pack+"!/"+h.Path)
			ids = append(ids, h.ID)
		}
		slices.Sort(got)
		slices.Sort(ids)
		want := slices.Sorted(slices.Values(cpLocators))
		if !slices.Equal(got, want) || !slices.Equal(ids, idsOf(cpLocators...)) {
			t.Errorf("burk search door --json held\n%q, ids %q\nwant\n%q, ids %q", got, ids, want, idsOf(cpLocators...))
		}
	})
	t.Run("search_plain_output_is_valid_utf_8_with_decoded_pack_names_and_paths", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		out := burkOK(t, "search", "door", "--root", root)
		if got := hitIDs(out); !slices.Equal(got, idsOf(cpLocators...)) {
			t.Errorf("burk search door printed\n%s\nwant the ids %q", out, idsOf(cpLocators...))
		}
		for _, s := range []string{"  old  " + cpMullPath, "  old  " + cpGrunPath, "  Roguelike Pack (15ü)  " + cpNestedPath} {
			if !strings.Contains(out, s) {
				t.Errorf("burk search door printed\n%s\nwant it to show %q", out, s)
			}
		}
	})
	t.Run("packs_json_lists_the_cp437_named_nested_zip_under_its_utf_8_key", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		out := burkOK(t, "packs", "--json", "--root", root)
		if !strings.Contains(out, `"`+cpNestedKey+`"`) {
			t.Errorf("burk packs --json printed\n%s\nwant the key %q", out, cpNestedKey)
		}
	})
	t.Run("the_nested_key_from_packs_json_round_trips_into_info", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		out := burkOK(t, "packs", "--json", "--root", root)
		var packs struct {
			Packs []struct {
				Key string `json:"key"`
			} `json:"packs"`
		}
		if err := json.Unmarshal([]byte(out), &packs); err != nil {
			t.Fatalf("burk packs --json printed %q, not json: %v", out, err)
		}
		var key string
		for _, p := range packs.Packs {
			if strings.HasPrefix(p.Key, cpOldKey+"!/") {
				key = p.Key
			}
		}
		if key == "" {
			t.Fatalf("burk packs --json printed\n%s\nwant a nested pack in %s", out, cpOldKey)
		}
		info := burkOK(t, "info", key, "--json", "--root", root)
		var doc struct {
			Pack *struct {
				Key    string `json:"key"`
				Assets int    `json:"assets"`
			} `json:"pack"`
		}
		if err := json.Unmarshal([]byte(info), &doc); err != nil || doc.Pack == nil {
			t.Fatalf("burk info %q --json printed %q (%v), want a pack document", key, info, err)
		}
		if doc.Pack.Key != key || doc.Pack.Assets != 1 {
			t.Errorf("burk info %q --json held the key %q with %d assets, want the same key with 1", key, doc.Pack.Key, doc.Pack.Assets)
		}
	})
	t.Run("pack_of_the_decoded_nested_key_narrows_search_to_it", func(t *testing.T) {
		root := writeCP437Root(t, isolate(t))
		out := burkOK(t, "search", "door", "--pack", cpNestedKey, "--root", root)
		if got, want := hitIDs(out), []string{cpNested}; !slices.Equal(got, want) {
			t.Errorf("burk search door --pack %q printed\n%s\nwant the id %s", cpNestedKey, out, cpNested)
		}
	})
	t.Run("export_copies_cp437_named_assets_with_their_bytes_and_crc32", func(t *testing.T) {
		home := isolate(t)
		writeCP437Root(t, home)
		writeConfig(t, home, `{"roots": ["~/assets"], "games": "~/games"}`)
		if err := os.MkdirAll(filepath.Join(home, "games", "demo"), 0o755); err != nil {
			t.Fatal(err)
		}
		burkOK(t, "export", "demo", cpMull, cpNested)
		assets := gameAssets(home)
		for file, want := range map[string]string{"images/door_£ñ.png": cpMullData, "images/door_año.png": cpNestedData} {
			if got := readFile(t, filepath.Join(assets, filepath.FromSlash(file))); got != want {
				t.Errorf("games/demo/assets/%s holds %q, want %q", file, got, want)
			}
		}
		var m struct {
			Files []struct {
				File  string `json:"file"`
				Pack  string `json:"pack"`
				Path  string `json:"path"`
				CRC32 string `json:"crc32"`
			} `json:"files"`
		}
		manifest := readFile(t, filepath.Join(assets, "burk.json"))
		if err := json.Unmarshal([]byte(manifest), &m); err != nil {
			t.Fatalf("burk.json is %q, not json: %v", manifest, err)
		}
		var got []string
		for _, f := range m.Files {
			got = append(got, f.File+" "+f.Pack+"!/"+f.Path+" "+f.CRC32)
		}
		want := []string{
			fmt.Sprintf("images/door_año.png %s!/%s %08x", cpNestedKey, cpNestedPath, crc32.ChecksumIEEE([]byte(cpNestedData))),
			fmt.Sprintf("images/door_£ñ.png %s!/%s %08x", cpOldKey, cpMullPath, crc32.ChecksumIEEE([]byte(cpMullData))),
		}
		if !slices.Equal(got, want) {
			t.Errorf("burk.json lists\n%q\nwant\n%q", got, want)
		}
	})
}
