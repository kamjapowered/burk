package http_test

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"testing"

	"burk/domain/model"
)

// TestKindsContract: the kind chips are api.ts's KINDS, which must be the
// index's kinds, in the order burk lists them.
func TestKindsContract(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "ui", "src", "api.ts"))
	if err != nil {
		t.Fatalf("read view/ui/src/api.ts: %v", err)
	}
	m := regexp.MustCompile(`(?s)export const KINDS\b[^=]*=\s*\[(.*?)\]`).FindSubmatch(src)
	if m == nil {
		t.Fatal("view/ui/src/api.ts has no export const KINDS = [ … ]")
	}
	var got []string
	for _, s := range regexp.MustCompile(`"([^"]*)"`).FindAllSubmatch(m[1], -1) {
		got = append(got, string(s[1]))
	}
	var want []string
	for _, k := range model.Kinds() {
		want = append(want, string(k))
	}
	if !slices.Equal(got, want) {
		t.Errorf("api.ts KINDS %q, want model.Kinds() %q", got, want)
	}
}
