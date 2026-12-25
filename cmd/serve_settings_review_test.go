package cmd

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"burk/testkit"
	httpview "burk/view/http"
)

func TestSettingsFileDoesNotReplaceMalformedConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := settingsFile(path).Write(httpview.Settings{Theme: "dark"}); err == nil {
		t.Fatal("malformed config was accepted")
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "{" {
		t.Fatalf("config changed: %q %v", data, err)
	}
}

func TestRebuildRetiresAnUnchangedStampZip(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := filepath.Join(home, "assets")
	zip := filepath.Join(root, "pack.zip")
	stamp := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	writeZip := func(path, contents string) {
		testkit.WriteZip(t, path, testkit.File{Path: "lantern.txt", Data: []byte(contents), Stored: true})
		if err := os.Chtimes(path, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	writeZip(zip, "aaaa")
	base := startServe(t, bin, root)
	before := crcOf(t, base, "lantern")
	old, err := os.Stat(zip)
	if err != nil {
		t.Fatal(err)
	}
	replacement := filepath.Join(home, "replacement.zip")
	writeZip(replacement, "zzzz")
	next, err := os.Stat(replacement)
	if err != nil || old.Size() != next.Size() || !old.ModTime().Equal(next.ModTime()) {
		t.Fatalf("zip stamps differ: %v %v %v", old, next, err)
	}
	if err := os.Rename(replacement, zip); err != nil {
		t.Fatal(err)
	}
	status, body := apiDo(t, base, "POST", "/api/cache/rebuild", "{}")
	if status != 200 {
		t.Fatalf("rebuild: %d %s", status, body)
	}
	if got := crcOf(t, base, "lantern"); got == before {
		t.Fatalf("rebuild kept crc %s", got)
	}
}
