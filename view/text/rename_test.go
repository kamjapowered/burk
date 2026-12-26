package text

import (
	"bytes"
	"testing"

	"burk/domain/model"
)

func TestRename(t *testing.T) {
	done := model.PackRename{Old: "assets/pack v1.zip", New: "assets/pack v2.zip", Licences: 2, Tags: 4, Shortlists: 3}
	dry := done
	dry.DryRun = true
	cases := []struct {
		name   string
		render func(*bytes.Buffer) error
		golden string
	}{
		{"plain_text_is_the_keys_and_the_counts", func(b *bytes.Buffer) error { return PackRename(b, done) }, "rename.txt"},
		{"plain_text_of_a_dry_run_says_nothing_was_written", func(b *bytes.Buffer) error { return PackRename(b, dry) }, "rename_dry_run.txt"},
		{"json_is_one_document_with_the_keys_dry_run_and_counts", func(b *bytes.Buffer) error { return PackRenameJSON(b, done) }, "rename.json"},
		{"json_of_a_dry_run_says_so", func(b *bytes.Buffer) error { return PackRenameJSON(b, dry) }, "rename_dry_run.json"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) { outputGolden(t, c.golden, c.render) })
	}
}
