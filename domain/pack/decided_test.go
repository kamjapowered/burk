package pack

import (
	"reflect"
	"testing"
	"testing/fstest"

	"burk/domain/model"
)

// TestFindDecided covers the cases the brief leaves open, as decided in m1's
// roadmap entry.
func TestFindDecided(t *testing.T) {
	cases := []struct {
		name string
		fsys fstest.MapFS
		want []model.Pack
	}{
		{"an_upper_case_zip_is_a_pack_named_without_its_extension",
			fstest.MapFS{"A.ZIP": bytesOf(4)},
			[]model.Pack{{Key: "assets/A.ZIP", Name: "A", Kind: model.PackZip, Path: "A.ZIP", Size: 4}}},
		{"a_mixed_case_zip_is_a_pack",
			fstest.MapFS{"kevin/b.Zip": bytesOf(5), "kevin/a.ogg": bytesOf(1)},
			[]model.Pack{
				{Key: "assets/kevin", Name: "kevin", Kind: model.PackFolder, Path: "kevin", Size: 1},
				{Key: "assets/kevin/b.Zip", Name: "b", Kind: model.PackZip, Path: "kevin/b.Zip", Size: 5},
			}},
		{"a_zip_with_dots_in_its_name_loses_only_zip",
			fstest.MapFS{"sfx.v2.zip": bytesOf(3)},
			[]model.Pack{{Key: "assets/sfx.v2.zip", Name: "sfx.v2", Kind: model.PackZip, Path: "sfx.v2.zip", Size: 3}}},
		{"a_top_level_folder_holding_only_zips_has_no_folder_pack",
			fstest.MapFS{"psx/a.zip": bytesOf(6), "psx/deep/b.zip": bytesOf(7)},
			[]model.Pack{
				{Key: "assets/psx/a.zip", Name: "a", Kind: model.PackZip, Path: "psx/a.zip", Size: 6},
				{Key: "assets/psx/deep/b.zip", Name: "b", Kind: model.PackZip, Path: "psx/deep/b.zip", Size: 7},
			}},
		{"hidden_files_and_folders_count_like_any_other",
			fstest.MapFS{".DS_Store": bytesOf(2), ".cache/x.png": bytesOf(3)},
			[]model.Pack{
				{Key: "assets", Name: "assets", Kind: model.PackLoose, Path: "", Size: 2},
				{Key: "assets/.cache", Name: ".cache", Kind: model.PackFolder, Path: ".cache", Size: 3},
			}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := Find(root, c.fsys)
			if err != nil {
				t.Fatalf("Find: %v", err)
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("Find =\n%s\nwant\n%s", show(got), show(c.want))
			}
		})
	}
}
