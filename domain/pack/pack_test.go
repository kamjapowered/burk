package pack

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"

	"burk/domain/model"
)

var root = model.Root{Name: "assets", Path: "/home/me/assets"}

// bytesOf returns a file of n bytes.
func bytesOf(n int) *fstest.MapFile {
	return &fstest.MapFile{Data: []byte(strings.Repeat("x", n))}
}

func TestFind(t *testing.T) {
	cases := []struct {
		name string
		fsys fstest.MapFS
		want []model.Pack
	}{
		{"every_zip_at_any_depth_is_a_pack",
			fstest.MapFS{
				"top.zip":                  bytesOf(10),
				"kevin/a.ogg":              bytesOf(1),
				"kevin/deep/deeper/in.zip": bytesOf(20),
			},
			[]model.Pack{
				{Key: "assets/kevin", Name: "kevin", Kind: model.PackFolder, Path: "kevin", Size: 1},
				{Key: "assets/kevin/deep/deeper/in.zip", Name: "in", Kind: model.PackZip, Path: "kevin/deep/deeper/in.zip", Size: 20},
				{Key: "assets/top.zip", Name: "top", Kind: model.PackZip, Path: "top.zip", Size: 10},
			}},
		{"every_top_level_folder_is_a_pack",
			fstest.MapFS{
				"kevin-macleod/a.ogg":       bytesOf(3),
				"kevin-macleod/sub/b.ogg":   bytesOf(4),
				"sorted-sfx/door/open.wav":  bytesOf(5),
				"sorted-sfx/door/close.wav": bytesOf(6),
			},
			[]model.Pack{
				{Key: "assets/kevin-macleod", Name: "kevin-macleod", Kind: model.PackFolder, Path: "kevin-macleod", Size: 7},
				{Key: "assets/sorted-sfx", Name: "sorted-sfx", Kind: model.PackFolder, Path: "sorted-sfx", Size: 11},
			}},
		{"a_top_level_folder_is_a_pack_minus_the_zips_inside_it",
			fstest.MapFS{
				"kevin/a.ogg":       bytesOf(3),
				"kevin/extra.zip":   bytesOf(100),
				"kevin/sub/b.zip":   bytesOf(200),
				"kevin/sub/c.ogg":   bytesOf(4),
				"kevin/sub/d/e.png": bytesOf(5),
			},
			[]model.Pack{
				{Key: "assets/kevin", Name: "kevin", Kind: model.PackFolder, Path: "kevin", Size: 12},
				{Key: "assets/kevin/extra.zip", Name: "extra", Kind: model.PackZip, Path: "kevin/extra.zip", Size: 100},
				{Key: "assets/kevin/sub/b.zip", Name: "b", Kind: model.PackZip, Path: "kevin/sub/b.zip", Size: 200},
			}},
		{"loose_files_at_the_top_form_a_pack_named_after_the_root",
			fstest.MapFS{
				"readme.txt": bytesOf(2),
				"logo.png":   bytesOf(3),
			},
			[]model.Pack{
				{Key: "assets", Name: "assets", Kind: model.PackLoose, Path: "", Size: 5},
			}},
		{"zips_at_the_top_are_not_loose_files",
			fstest.MapFS{
				"a.zip":    bytesOf(10),
				"logo.png": bytesOf(3),
			},
			[]model.Pack{
				{Key: "assets", Name: "assets", Kind: model.PackLoose, Path: "", Size: 3},
				{Key: "assets/a.zip", Name: "a", Kind: model.PackZip, Path: "a.zip", Size: 10},
			}},
		{"a_root_of_only_zips_has_no_loose_pack",
			fstest.MapFS{
				"a.zip": bytesOf(10),
				"b.zip": bytesOf(11),
			},
			[]model.Pack{
				{Key: "assets/a.zip", Name: "a", Kind: model.PackZip, Path: "a.zip", Size: 10},
				{Key: "assets/b.zip", Name: "b", Kind: model.PackZip, Path: "b.zip", Size: 11},
			}},
		{"an_empty_root_has_no_packs", fstest.MapFS{}, nil},
		{"the_three_rules_together_sorted_by_key",
			fstest.MapFS{
				"coupon-codes.txt":                          bytesOf(1),
				"kenney-game-assets-all-in-1-3-7-0.zip":     bytesOf(50),
				"kevin-macleod/track.ogg":                   bytesOf(8),
				"kevin-macleod/bonus/extra.zip":             bytesOf(9),
				"psx/psx-nature.zip":                        bytesOf(30),
				"psx/readme.md":                             bytesOf(2),
				"eastern-village/Content/Map.umap":          bytesOf(40),
				"eastern-village/Content/Textures/wall.png": bytesOf(41),
			},
			[]model.Pack{
				{Key: "assets", Name: "assets", Kind: model.PackLoose, Path: "", Size: 1},
				{Key: "assets/eastern-village", Name: "eastern-village", Kind: model.PackFolder, Path: "eastern-village", Size: 81},
				{Key: "assets/kenney-game-assets-all-in-1-3-7-0.zip", Name: "kenney-game-assets-all-in-1-3-7-0", Kind: model.PackZip, Path: "kenney-game-assets-all-in-1-3-7-0.zip", Size: 50},
				{Key: "assets/kevin-macleod", Name: "kevin-macleod", Kind: model.PackFolder, Path: "kevin-macleod", Size: 8},
				{Key: "assets/kevin-macleod/bonus/extra.zip", Name: "extra", Kind: model.PackZip, Path: "kevin-macleod/bonus/extra.zip", Size: 9},
				{Key: "assets/psx", Name: "psx", Kind: model.PackFolder, Path: "psx", Size: 2},
				{Key: "assets/psx/psx-nature.zip", Name: "psx-nature", Kind: model.PackZip, Path: "psx/psx-nature.zip", Size: 30},
			}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := Find(root, c.fsys)
			if err != nil {
				t.Fatalf("Find: %v", err)
			}
			if len(got) == 0 && len(c.want) == 0 {
				return
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("Find =\n%s\nwant\n%s", show(got), show(c.want))
			}
		})
	}
}

// TestKeysAndNames: a key is the root's name and the pack's path; a name is
// the basename without .zip, and the loose pack takes the root's name.
func TestKeysAndNames(t *testing.T) {
	cases := []struct {
		name     string
		file     string // the one file in the root
		kind     model.PackKind
		wantKey  string
		wantName string
	}{
		{"a_zip_key_is_the_root_and_its_path",
			"kenney-game-assets-all-in-1-3-7-0.zip", model.PackZip,
			"assets/kenney-game-assets-all-in-1-3-7-0.zip", "kenney-game-assets-all-in-1-3-7-0"},
		{"a_folder_key_is_the_root_and_its_folder",
			"kevin-macleod/track.ogg", model.PackFolder,
			"assets/kevin-macleod", "kevin-macleod"},
		{"a_zip_in_a_folder_keeps_its_whole_path",
			"kevin-macleod/bonus/extra.zip", model.PackZip,
			"assets/kevin-macleod/bonus/extra.zip", "extra"},
		{"spaces_are_kept_in_keys_and_names",
			"2D assets/Foo Bar.zip", model.PackZip,
			"assets/2D assets/Foo Bar.zip", "Foo Bar"},
		{"only_zip_is_stripped_from_a_name",
			"sfx.v2/hit.wav", model.PackFolder,
			"assets/sfx.v2", "sfx.v2"},
		{"the_loose_pack_key_and_name_are_the_root_name",
			"License.txt", model.PackLoose,
			"assets", "assets"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := Find(root, fstest.MapFS{c.file: bytesOf(1)})
			if err != nil {
				t.Fatalf("Find: %v", err)
			}
			var found bool
			for _, p := range got {
				if p.Kind != c.kind {
					continue
				}
				found = true
				if p.Key != c.wantKey || p.Name != c.wantName {
					t.Errorf("%s pack of %q: key %q name %q, want key %q name %q",
						c.kind, c.file, p.Key, p.Name, c.wantKey, c.wantName)
				}
			}
			if !found {
				t.Errorf("Find over %q = %s, want a %s pack", c.file, show(got), c.kind)
			}
		})
	}
}

func show(packs []model.Pack) string {
	if len(packs) == 0 {
		return "  (none)\n"
	}
	var b strings.Builder
	for _, p := range packs {
		fmt.Fprintf(&b, "  %q %q %s %q %d\n", p.Key, p.Name, p.Kind, p.Path, p.Size)
	}
	return b.String()
}
