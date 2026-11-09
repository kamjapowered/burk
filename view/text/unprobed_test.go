package text

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

// TestUnprobed compares what burk index says on stderr of the files it kept
// without metadata with testdata/unprobed.txt, changed only by a tester.
func TestUnprobed(t *testing.T) {
	t.Run("a_file_probe_cannot_read_is_counted_on_one_line", func(t *testing.T) {
		var got bytes.Buffer
		if err := Unprobed(&got, 3); err != nil {
			t.Fatalf("Unprobed: %v", err)
		}
		want, err := os.ReadFile(filepath.Join("testdata", "unprobed.txt"))
		if err != nil {
			t.Fatal(err)
		}
		if got.String() != string(want) {
			t.Errorf("output differs from testdata/unprobed.txt\ngot:\n%s\nwant:\n%s", got.String(), want)
		}
	})
	t.Run("one_file_is_one_file", func(t *testing.T) {
		var got bytes.Buffer
		if err := Unprobed(&got, 1); err != nil {
			t.Fatalf("Unprobed: %v", err)
		}
		if want := "kept 1 file without metadata: the probe could not read it\n"; got.String() != want {
			t.Errorf("Unprobed(1) wrote %q, want %q", got.String(), want)
		}
	})
	t.Run("none_says_nothing", func(t *testing.T) {
		var got bytes.Buffer
		if err := Unprobed(&got, 0); err != nil {
			t.Fatalf("Unprobed: %v", err)
		}
		if got.Len() != 0 {
			t.Errorf("Unprobed(0) wrote %q, want nothing", got.String())
		}
	})
}
