package text

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"time"

	"burk/domain/service"
)

// TestIndex compares burk index's output with testdata/index.txt, changed
// only by a tester.
func TestIndex(t *testing.T) {
	t.Run("index_prints_packs_assets_and_the_time_it_took_on_one_line", func(t *testing.T) {
		var got bytes.Buffer
		if err := Index(&got, service.Indexed{Packs: 95, Assets: 118037}, 1234*time.Millisecond); err != nil {
			t.Fatalf("Index: %v", err)
		}
		want, err := os.ReadFile(filepath.Join("testdata", "index.txt"))
		if err != nil {
			t.Fatal(err)
		}
		if got.String() != string(want) {
			t.Errorf("output differs from testdata/index.txt\ngot:\n%s\nwant:\n%s", got.String(), want)
		}
	})
}
