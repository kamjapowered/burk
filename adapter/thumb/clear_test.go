package thumb

import (
	"os"
	"path/filepath"
	"testing"
)

func TestClearRemovesOnlyPNGs(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"one.png", "two.png", ".thumb-123", "other.txt"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("x"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	n, err := New(dir).Clear()
	if err != nil || n != 2 {
		t.Fatalf("Clear: %d %v", n, err)
	}
	for _, name := range []string{".thumb-123", "other.txt"} {
		if _, err := os.Stat(filepath.Join(dir, name)); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
