package text

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"time"

	"burk/domain/service"
)

// TestIndexChanges compares what burk index prints after a refresh with
// testdata/index_changes.txt, changed only by a tester: the counts, then one
// line per pack that is new, changed or removed, in that order.
func TestIndexChanges(t *testing.T) {
	t.Run("index_prints_what_changed_one_pack_per_line_after_its_counts", func(t *testing.T) {
		var got bytes.Buffer
		r := service.Indexed{
			Packs:   5,
			Assets:  7,
			New:     []string{"assets/new.zip", "assets/new.zip!/inner.zip"},
			Changed: []string{"assets/kenney.zip", "assets/kevin-macleod"},
			Removed: []string{"assets/gone.zip"},
		}
		if err := Index(&got, r, 12*time.Millisecond); err != nil {
			t.Fatalf("Index: %v", err)
		}
		want, err := os.ReadFile(filepath.Join("testdata", "index_changes.txt"))
		if err != nil {
			t.Fatal(err)
		}
		if got.String() != string(want) {
			t.Errorf("output differs from testdata/index_changes.txt\ngot:\n%s\nwant:\n%s", got.String(), want)
		}
	})
}
