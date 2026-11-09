package pack

import (
	"slices"
	"strings"
	"testing"
)

// TestLicenceCandidatesBare covers the files with no extension, as LICENSE
// and COPYING usually are, and .htm.
func TestLicenceCandidatesBare(t *testing.T) {
	cases := []struct {
		name string
		pack []string
		want []string
	}{
		{"files_with_no_extension_are_candidates",
			[]string{"LICENSE", "COPYING", "CREDITS", "README", "Terms"},
			[]string{"LICENSE", "COPYING", "Terms", "CREDITS", "README"}},
		{"htm_is_a_candidate",
			[]string{"license.htm", "Docs/readme.HTM"},
			[]string{"license.htm", "Docs/readme.HTM"}},
		{"at_one_depth_and_name_txt_then_none_md_pdf_html_htm",
			[]string{"License.htm", "License.html", "License.pdf", "License.md", "LICENSE", "License.txt"},
			[]string{"License.txt", "LICENSE", "License.md", "License.pdf", "License.html", "License.htm"}},
		{"depth_still_comes_first_for_files_with_no_extension",
			[]string{"Docs/LICENSE", "readme.md"},
			[]string{"readme.md", "Docs/LICENSE"}},
		{"other_names_with_no_extension_are_not_candidates",
			[]string{"Makefile", "NOTICE", "AUTHORS", "Docs/changelog"},
			nil},
		{"a_folder_named_license_with_a_bare_file_in_it_is_not_a_candidate",
			[]string{"LICENSE/cc0", "Licenses/attribution"},
			nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := LicenceCandidates(c.pack)
			if !slices.Equal(got, c.want) {
				t.Errorf("LicenceCandidates = [%s], want [%s]", strings.Join(got, ", "), strings.Join(c.want, ", "))
			}
		})
	}
}
