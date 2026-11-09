package cmd

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

func TestRoots(t *testing.T) {
	t.Run("a_relative_root_resolves_against_the_working_folder", func(t *testing.T) {
		home := isolate(t)
		want := writeRoot(t, filepath.Join(home, "work", "assets"))
		t.Chdir(filepath.Join(home, "work"))
		out, err := run(t, "packs", "--root", "assets")
		if err != nil {
			t.Fatalf("burk packs --root assets: %v", err)
		}
		if got := strings.Join(lines(out), "\n"); got != strings.Join(want, "\n") {
			t.Errorf("burk packs --root assets printed\n%s\nwant\n%s", got, strings.Join(want, "\n"))
		}
	})
	t.Run("a_missing_root_is_an_error_naming_it_and_saying_what_to_fix", func(t *testing.T) {
		home := isolate(t)
		missing := filepath.Join(home, "gone")
		_, err := run(t, "packs", "--root", missing)
		if err == nil {
			t.Fatal("burk packs on a missing root succeeded, want an error")
		}
		for _, want := range []string{missing, "--root"} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk packs on a missing root said %q, want it to contain %s", err, want)
			}
		}
	})
	t.Run("a_zip_as_a_root_is_refused_naming_it", func(t *testing.T) {
		home := isolate(t)
		z := filepath.Join(home, "pack.zip")
		testkit.WriteZip(t, z, testkit.File{Path: "inner/a.png", Data: []byte("png")})
		out, err := run(t, "packs", "--root", z)
		if err == nil {
			t.Fatalf("burk packs --root on a zip succeeded and printed %q, want an error", out)
		}
		for _, want := range []string{z, "--root"} {
			if !strings.Contains(err.Error(), want) {
				t.Errorf("burk packs --root on a zip said %q, want it to contain %s", err, want)
			}
		}
	})
	t.Run("symlinks_in_a_root_are_not_followed", func(t *testing.T) {
		home := isolate(t)
		elsewhere := filepath.Join(home, "elsewhere")
		testkit.WriteFiles(t, elsewhere, testkit.File{Path: "a.ogg", Data: []byte("ogg")})
		testkit.WriteZip(t, filepath.Join(elsewhere, "b.zip"), testkit.File{Path: "b.png", Data: []byte("png")})
		r := filepath.Join(home, "assets")
		if err := os.MkdirAll(r, 0o755); err != nil {
			t.Fatal(err)
		}
		for _, l := range [][2]string{
			{elsewhere, filepath.Join(r, "linked")},
			{filepath.Join(elsewhere, "b.zip"), filepath.Join(r, "linked.zip")},
			{filepath.Join(elsewhere, "a.ogg"), filepath.Join(r, "linked.ogg")},
		} {
			if err := os.Symlink(l[0], l[1]); err != nil {
				t.Fatal(err)
			}
		}
		out, err := run(t, "packs", "--root", r)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if out != "" {
			t.Errorf("burk packs over a root of symlinks printed %q, want nothing", out)
		}
	})
}
