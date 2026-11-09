package text

import (
	"bytes"
	"testing"

	"burk/domain/model"
)

// TestPackLicence compares burk info <pack>'s licence lines with the golden
// files in testdata/, in plain text and in json: the confirmed licence, or
// else the candidates.
func TestPackLicence(t *testing.T) {
	candidates := []string{"License.txt", "Docs/README.md", "2D assets/Terms of Use.pdf"}
	unconfirmed := samplePackInfo
	unconfirmed.Candidates = candidates
	confirmed := samplePackInfo
	confirmed.Licence = &model.Licence{File: "License.txt", Label: "CC0"}
	confirmed.Candidates = candidates
	none := samplePackInfo
	none.Licence = &model.Licence{Label: "itch.io personal + commercial"}
	none.Candidates = candidates
	unlabelled := samplePackInfo
	unlabelled.Licence = &model.Licence{File: "Docs/README.md"}

	cases := []struct {
		name   string
		render func(*bytes.Buffer) error
		golden string
	}{
		{"info_of_an_unconfirmed_pack_lists_its_candidates_best_first",
			func(b *bytes.Buffer) error { return PackInfo(b, unconfirmed) }, "info_pack_candidates.txt"},
		{"info_json_of_an_unconfirmed_pack_has_a_null_licence_and_its_candidates",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, unconfirmed) }, "info_pack_candidates.json"},
		{"info_of_a_confirmed_pack_shows_its_file_and_label_not_the_candidates",
			func(b *bytes.Buffer) error { return PackInfo(b, confirmed) }, "info_pack_licence.txt"},
		{"info_json_of_a_confirmed_pack_has_its_licence_and_no_candidates",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, confirmed) }, "info_pack_licence.json"},
		{"info_of_a_pack_confirmed_to_have_none_says_none_and_its_label",
			func(b *bytes.Buffer) error { return PackInfo(b, none) }, "info_pack_none.txt"},
		{"info_json_of_a_pack_confirmed_to_have_none_says_none_true",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, none) }, "info_pack_none.json"},
		{"info_of_a_confirmed_pack_with_no_label_prints_no_label_line",
			func(b *bytes.Buffer) error { return PackInfo(b, unlabelled) }, "info_pack_unlabelled.txt"},
		{"info_json_of_a_confirmed_pack_with_no_label_leaves_the_label_out",
			func(b *bytes.Buffer) error { return PackInfoJSON(b, unlabelled) }, "info_pack_unlabelled.json"},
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
