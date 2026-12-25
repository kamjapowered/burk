package conf

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWriteConfigPreservesSymlinkAndMode(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "target.json")
	link := filepath.Join(dir, "config.json")
	if err := os.WriteFile(target, []byte("{}"), 0640); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
	if err := WriteConfig(link, Config{Theme: "dark"}); err != nil {
		t.Fatal(err)
	}
	info, err := os.Lstat(link)
	if err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Fatalf("symlink: %v %v", info, err)
	}
	info, err = os.Stat(target)
	if err != nil || info.Mode().Perm() != 0640 {
		t.Fatalf("target mode: %v %v", info, err)
	}
	got, err := ReadConfig(link)
	if err != nil || got.Theme != "dark" {
		t.Fatalf("read: %+v %v", got, err)
	}
}
