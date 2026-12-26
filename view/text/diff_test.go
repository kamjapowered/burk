package text

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"burk/domain/model"
)

// sampleDiff's lists interleave by path: plain text is one sorted list.
var sampleDiff = model.PackDiff{
	Added:     []model.DiffFile{{Path: "Audio/new click.ogg", Size: 120}, {Path: "inner.zip!/b.png", Size: 7}},
	Removed:   []model.DiffFile{{Path: "License.txt", Size: 3}, {Path: "z.png", Size: 0}},
	Changed:   []model.ChangedFile{{Path: "Sprites/door.png", OldSize: 100, NewSize: 140}, {Path: "inner.zip!/a.png", OldSize: 9, NewSize: 9}},
	Unchanged: 5,
}

// outputGolden compares what render writes with testdata/name. the golden files are
// changed only by a tester.
func outputGolden(t *testing.T, name string, render func(*bytes.Buffer) error) {
	t.Helper()
	var got bytes.Buffer
	if err := render(&got); err != nil {
		t.Fatalf("render: %v", err)
	}
	want, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	if got.String() != string(want) {
		t.Errorf("output differs from testdata/%s\ngot:\n%s\nwant:\n%s", name, got.String(), want)
	}
}

func TestDiff(t *testing.T) {
	t.Run("plain_text_is_one_line_per_file_sorted_by_path", func(t *testing.T) {
		outputGolden(t, "diff.txt", func(b *bytes.Buffer) error { return Diff(b, sampleDiff) })
	})
	t.Run("identical_packs_say_no_changes", func(t *testing.T) {
		outputGolden(t, "diff_none.txt", func(b *bytes.Buffer) error { return Diff(b, model.PackDiff{Unchanged: 3}) })
	})
	t.Run("json_is_one_document_with_old_new_the_three_lists_and_unchanged", func(t *testing.T) {
		outputGolden(t, "diff.json", func(b *bytes.Buffer) error {
			return DiffJSON(b, "assets/pack_v1.zip", "assets/pack_v2.zip", sampleDiff)
		})
	})
	t.Run("json_of_identical_packs_holds_empty_lists_not_null", func(t *testing.T) {
		outputGolden(t, "diff_none.json", func(b *bytes.Buffer) error {
			return DiffJSON(b, "a.zip", "b.zip", model.PackDiff{Unchanged: 3})
		})
	})
}
