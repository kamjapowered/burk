package pack

import (
	"io/fs"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
)

// filesOf returns the paths of the files fsys holds, as the index lists a
// pack's files: slash-separated, inside the pack, folders left out.
func filesOf(t *testing.T, fsys fstest.MapFS) []string {
	t.Helper()
	var paths []string
	err := fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		paths = append(paths, p)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return paths
}

// tree is a pack holding a file at each of paths.
func tree(paths ...string) fstest.MapFS {
	fsys := fstest.MapFS{}
	for _, p := range paths {
		fsys[p] = &fstest.MapFile{Data: []byte("text")}
	}
	return fsys
}

func TestLicenceCandidates(t *testing.T) {
	cases := []struct {
		name string
		pack fstest.MapFS
		want []string
	}{
		{"license_and_licence_are_candidates_in_any_case",
			tree("a/License.txt", "b/LICENCE.txt", "c/licence.txt", "d/license.md", "e/door.png"),
			[]string{"a/License.txt", "b/LICENCE.txt", "c/licence.txt", "d/license.md"}},
		{"copying_terms_credits_and_readme_are_candidates",
			tree("COPYING.txt", "Terms of Use.html", "credits.md", "README.pdf"),
			[]string{"COPYING.txt", "Terms of Use.html", "credits.md", "README.pdf"}},
		{"a_name_holding_the_word_is_a_candidate",
			tree("readme_first.txt", "license_agreement.pdf", "Licence - CC0.txt"),
			[]string{"Licence - CC0.txt", "license_agreement.pdf", "readme_first.txt"}},
		{"the_shallowest_depth_comes_first",
			tree("Docs/Legal/License.txt", "Docs/License.txt", "License.txt"),
			[]string{"License.txt", "Docs/License.txt", "Docs/Legal/License.txt"}},
		{"depth_comes_before_the_name",
			tree("Docs/License.txt", "readme.txt"),
			[]string{"readme.txt", "Docs/License.txt"}},
		{"at_one_depth_licence_then_copying_terms_credits_readme",
			tree("readme.txt", "credits.txt", "terms.txt", "copying.txt", "license.txt"),
			[]string{"license.txt", "copying.txt", "terms.txt", "credits.txt", "readme.txt"}},
		{"at_one_depth_and_name_txt_then_md_pdf_html",
			tree("License.html", "License.pdf", "License.md", "License.txt"),
			[]string{"License.txt", "License.md", "License.pdf", "License.html"}},
		{"extensions_match_in_any_case",
			tree("LICENSE.PDF", "Readme.MD", "Credits.Html"),
			[]string{"LICENSE.PDF", "Credits.Html", "Readme.MD"}},
		{"ties_are_broken_by_path",
			tree("b/readme.md", "a/readme.md"),
			[]string{"a/readme.md", "b/readme.md"}},
		{"other_extensions_are_not_candidates",
			tree("license.png", "License.docx", "readme.rtf", "credits.ogg", "terms.json"),
			nil},
		{"other_names_are_not_candidates",
			tree("notes.txt", "changelog.md", "manual.pdf", "index.html", "coupon-codes.txt"),
			nil},
		{"a_folder_named_licence_does_not_make_its_files_candidates",
			tree("License/cc0.txt", "Licenses/attribution.pdf"),
			nil},
		{"a_pack_with_no_files_has_no_candidates",
			tree(),
			nil},
		{"a_pack_ranks_only_its_candidates",
			tree("Sprites/door.png", "Audio/click.ogg", "Docs/readme.md", "Fonts/OFL.txt",
				"Fonts/License.txt", "License.txt", "preview.png", "Credits.pdf"),
			[]string{"License.txt", "Credits.pdf", "Fonts/License.txt", "Docs/readme.md"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := LicenceCandidates(filesOf(t, c.pack))
			if !slices.Equal(got, c.want) {
				t.Errorf("LicenceCandidates = [%s], want [%s]", strings.Join(got, ", "), strings.Join(c.want, ", "))
			}
		})
	}
}
