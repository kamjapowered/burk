package cmd

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// brokenZips are the ways a download goes wrong.
func brokenZips(t *testing.T) map[string][]byte {
	t.Helper()
	whole := testkit.ZipBytes(t, testkit.File{Path: "lost.png", Data: []byte("lost png data")})
	return map[string][]byte{
		"empty":     {},
		"truncated": whole[:len(whole)/2],
		"corrupt":   []byte("PK\x03\x04 this was never a zip, only its first four bytes"),
	}
}

func writeAt(t *testing.T, path string, data []byte) {
	t.Helper()
	testkit.WriteFiles(t, filepath.Dir(path), testkit.File{Path: filepath.Base(path), Data: data})
	stamp(t, path, written)
}

// brokenRoot builds <home>/assets: a healthy zip, a healthy folder, a
// broken zip of each kind, and outer.zip, a good zip holding a broken one.
// it returns the root and the broken packs' keys.
func brokenRoot(t *testing.T, home string) (string, []string) {
	t.Helper()
	root := filepath.Join(home, "assets")
	testkit.WriteZip(t, filepath.Join(root, "good.zip"), testkit.File{Path: "door.png", Data: []byte("door")})
	testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "creak.ogg", Data: []byte("creak")})
	broken := brokenZips(t)
	testkit.WriteZip(t, filepath.Join(root, "outer.zip"),
		testkit.File{Path: "window.png", Data: []byte("window")},
		testkit.File{Path: "inner.zip", Data: broken["corrupt"]})
	keys := []string{"assets/outer.zip!/inner.zip"}
	for name, data := range broken {
		writeAt(t, filepath.Join(root, name+".zip"), data)
		keys = append(keys, "assets/"+name+".zip")
	}
	stampAll(t, root, written)
	slices.Sort(keys)
	return root, keys
}

// mustIndex runs burk index on root, which must succeed.
func mustIndex(t *testing.T, root string) (stdout, stderr string) {
	t.Helper()
	stdout, stderr, err := runBoth(t, "index", "--root", root)
	if err != nil {
		t.Fatalf("burk index with a broken zip in the root: %v, want it to succeed", err)
	}
	return stdout, stderr
}

// wantUnreadable fails unless the pack key holds no asset and says why.
func wantUnreadable(t *testing.T, home, key string) string {
	t.Helper()
	p := packOf(t, home, key)
	if p.Error == "" {
		t.Errorf("%s has no error, want why it could not be read", key)
	}
	if p.Assets != 0 {
		t.Errorf("%s says it holds %d assets, want 0", key, p.Assets)
	}
	if got := assetPaths(t, home, key); len(got) != 0 {
		t.Errorf("%s lists %q, want nothing", key, got)
	}
	return p.Error
}

func wantReadable(t *testing.T, home, key string, paths ...string) {
	t.Helper()
	if p := packOf(t, home, key); p.Error != "" || p.Assets != len(paths) {
		t.Errorf("%s has error %q and %d assets, want no error and %d", key, p.Error, p.Assets, len(paths))
	}
	if got := assetPaths(t, home, key); !slices.Equal(got, paths) {
		t.Errorf("%s lists %q, want %q", key, got, paths)
	}
}

func TestBrokenZips(t *testing.T) {
	for name, data := range brokenZips(t) {
		t.Run("one_"+name+"_zip_does_not_stop_the_index", func(t *testing.T) {
			home := isolate(t)
			root := filepath.Join(home, "assets")
			testkit.WriteZip(t, filepath.Join(root, "good.zip"), testkit.File{Path: "door.png", Data: []byte("door")})
			writeAt(t, filepath.Join(root, "bad.zip"), data)
			_, stderr := mustIndex(t, root)
			if !strings.Contains(stderr, "assets/bad.zip") {
				t.Errorf("burk index wrote %q on stderr, want a warning naming assets/bad.zip", stderr)
			}
			wantUnreadable(t, home, "assets/bad.zip")
			wantReadable(t, home, "assets/good.zip", "door.png")
		})
	}
	t.Run("every_broken_zip_is_recorded_with_its_stamp_beside_the_healthy_packs", func(t *testing.T) {
		home := isolate(t)
		root, broken := brokenRoot(t, home)
		stdout, stderr := mustIndex(t, root)
		if !strings.HasPrefix(stdout, "indexed 7 packs, 3 assets in ") {
			t.Errorf("burk index printed %q, want \"indexed 7 packs, 3 assets in <time>\"", stdout)
		}
		stored, err := openCachedIndex(t, home).Stamps()
		if err != nil {
			t.Fatal(err)
		}
		for _, key := range broken {
			if !strings.Contains(stderr, key) {
				t.Errorf("stderr %q does not warn of %s", stderr, key)
			}
			wantUnreadable(t, home, key)
			if key == "assets/outer.zip!/inner.zip" {
				if got, want := stored.Packs[key].Size, int64(len(brokenZips(t)["corrupt"])); got != want {
					t.Errorf("%s is stored with size %d, want %d", key, got, want)
				}
				continue
			}
			info, err := os.Stat(filepath.Join(root, strings.TrimPrefix(key, "assets/")))
			if err != nil {
				t.Fatal(err)
			}
			if s := stored.Packs[key]; s.Size != info.Size() || !s.ModTime.Equal(info.ModTime()) {
				t.Errorf("%s is stored with size %d, mtime %v, want %d, %v", key, s.Size, s.ModTime, info.Size(), info.ModTime())
			}
		}
		wantReadable(t, home, "assets/good.zip", "door.png")
		wantReadable(t, home, "assets/outer.zip", "window.png")
		wantReadable(t, home, "assets/sounds", "creak.ogg")
	})
	t.Run("a_refreshing_command_exits_0_warns_on_stderr_and_finds_the_healthy_assets", func(t *testing.T) {
		home := isolate(t)
		root, broken := brokenRoot(t, home)
		stdout, stderr, err := runBoth(t, "search", "door", "--root", root)
		if err != nil {
			t.Fatalf("burk search with broken zips in the root: %v", err)
		}
		if !strings.Contains(stdout, "door.png") {
			t.Errorf("burk search door printed %q, want door.png", stdout)
		}
		for _, key := range broken {
			if !strings.Contains(stderr, key) {
				t.Errorf("stderr %q does not warn of %s", stderr, key)
			}
			if strings.Contains(stdout, key) {
				t.Errorf("stdout %q names %s: a warning belongs on stderr", stdout, key)
			}
		}
	})
	t.Run("a_healthy_zip_that_breaks_loses_its_assets", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		mustIndex(t, root)
		writeAt(t, filepath.Join(root, "kenney.zip"), brokenZips(t)["truncated"])
		stamp(t, filepath.Join(root, "kenney.zip"), touched)
		mustIndex(t, root)
		wantUnreadable(t, home, "assets/kenney.zip")
		if keys := packKeys(t, home); slices.Contains(keys, "assets/kenney.zip!/inner.zip") {
			t.Errorf("the index holds %q, want the broken zip's nested pack gone", keys)
		}
		out, _, err := runBoth(t, "search", "step", "--root", root)
		if err != nil || strings.Contains(out, "step.ogg") {
			t.Errorf("burk search step = %q, %v: want the broken zip's assets gone", out, err)
		}
	})
}

func TestUnreadableRefresh(t *testing.T) {
	const key = "assets/bad.zip"
	good := func(t *testing.T) []byte {
		t.Helper()
		return testkit.ZipBytes(t, testkit.File{Path: "found.png", Data: []byte("found")})
	}
	// setup indexes a root whose bad.zip is junk bytes, written at written.
	setup := func(t *testing.T, junk []byte) (home, root, bad string) {
		t.Helper()
		home = isolate(t)
		root = filepath.Join(home, "assets")
		bad = filepath.Join(root, "bad.zip")
		writeAt(t, bad, junk)
		mustIndex(t, root)
		return home, root, bad
	}
	t.Run("an_unchanged_unreadable_zip_is_not_read_again", func(t *testing.T) {
		home, root, bad := setup(t, brokenZips(t)["corrupt"])
		why := wantUnreadable(t, home, key)
		unreadable(t, bad) // opening it now would give another reason
		stdout, _ := mustIndex(t, root)
		if got := lines(stdout); len(got) != 1 {
			t.Errorf("burk index printed %q, want only its counts: nothing changed", got)
		}
		if got := wantUnreadable(t, home, key); got != why {
			t.Errorf("the error went from %q to %q: the zip was read again", why, got)
		}
	})
	t.Run("a_new_mtime_alone_retries_it_and_a_fixed_zip_is_indexed", func(t *testing.T) {
		home, root, bad := setup(t, make([]byte, len(good(t))))
		wantUnreadable(t, home, key)
		writeAt(t, bad, good(t))
		stamp(t, bad, touched)
		mustIndex(t, root)
		wantReadable(t, home, key, "found.png")
	})
	t.Run("a_new_size_alone_retries_it_and_a_fixed_zip_is_indexed", func(t *testing.T) {
		home, root, bad := setup(t, []byte("junk"))
		wantUnreadable(t, home, key)
		writeAt(t, bad, good(t))
		mustIndex(t, root)
		wantReadable(t, home, key, "found.png")
	})
	t.Run("a_deleted_unreadable_zip_is_removed", func(t *testing.T) {
		home, root, bad := setup(t, []byte("junk"))
		wantUnreadable(t, home, key)
		if err := os.Rename(bad, filepath.Join(home, "gone")); err != nil {
			t.Fatal(err)
		}
		mustIndex(t, root)
		if keys := packKeys(t, home); slices.Contains(keys, key) {
			t.Errorf("the index holds %q, want %s gone", keys, key)
		}
	})
	t.Run("a_broken_nested_zip_stays_recorded_until_its_outer_zip_is_fixed", func(t *testing.T) {
		const inner = "assets/outer.zip!/inner.zip"
		home := isolate(t)
		root := filepath.Join(home, "assets")
		outer := filepath.Join(root, "outer.zip")
		testkit.WriteZip(t, outer, testkit.File{Path: "inner.zip", Data: []byte("junk")})
		stamp(t, outer, written)
		mustIndex(t, root)
		why := wantUnreadable(t, home, inner)
		mustIndex(t, root)
		if got := wantUnreadable(t, home, inner); got != why {
			t.Errorf("the error went from %q to %q on an unchanged zip", why, got)
		}
		testkit.WriteZip(t, outer, testkit.File{Path: "inner.zip", Data: good(t)})
		stamp(t, outer, touched)
		mustIndex(t, root)
		wantReadable(t, home, inner, "found.png")
	})
}

func TestPacksShowsUnreadable(t *testing.T) {
	setup := func(t *testing.T) (home, root string) {
		t.Helper()
		home = isolate(t)
		root = filepath.Join(home, "assets")
		testkit.WriteZip(t, filepath.Join(root, "good.zip"), testkit.File{Path: "door.png", Data: []byte("door")})
		writeAt(t, filepath.Join(root, "bad.zip"), []byte("junk"))
		mustIndex(t, root)
		return home, root
	}
	size := func(t *testing.T, root, name string) int64 { return sizeAt(t, filepath.Join(root, name)) }
	t.Run("text_says_unreadable_and_why_after_the_usual_columns", func(t *testing.T) {
		home, root := setup(t)
		why := wantUnreadable(t, home, "assets/bad.zip")
		out, err := run(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		want := []string{
			fmt.Sprintf("assets/bad.zip  bad  zip  4  0  unreadable: %s", why),
			fmt.Sprintf("assets/good.zip  good  zip  %d  1", size(t, root, "good.zip")),
		}
		if got := lines(out); !slices.Equal(got, want) {
			t.Errorf("burk packs printed %q, want %q", got, want)
		}
	})
	t.Run("json_gives_the_unreadable_pack_an_error_and_the_healthy_one_none", func(t *testing.T) {
		home, root := setup(t)
		why := wantUnreadable(t, home, "assets/bad.zip")
		out, err := run(t, "packs", "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk packs --json: %v", err)
		}
		var doc struct{ Packs []map[string]any }
		if err := json.Unmarshal([]byte(out), &doc); err != nil || len(doc.Packs) != 2 {
			t.Fatalf("burk packs --json = %s (%v), want two packs", out, err)
		}
		if got := doc.Packs[0]["error"]; got != why {
			t.Errorf("bad.zip's error is %v, want %q", got, why)
		}
		if _, ok := doc.Packs[1]["error"]; ok {
			t.Errorf("good.zip has an error field, want none: %v", doc.Packs[1])
		}
	})
}

func TestIndexPerRootSet(t *testing.T) {
	// two builds <home>/a and <home>/b, one zip each.
	two := func(t *testing.T) (home, a, b string) {
		t.Helper()
		home = isolate(t)
		a, b = filepath.Join(home, "a"), filepath.Join(home, "b")
		for _, r := range []string{a, b} {
			testkit.WriteZip(t, filepath.Join(r, "p.zip"), testkit.File{Path: "x.png", Data: []byte("x")})
		}
		return home, a, b
	}
	dbs := func(t *testing.T, home string) []string {
		t.Helper()
		var names []string
		err := filepath.WalkDir(filepath.Join(home, ".cache", "burk"), func(p string, d fs.DirEntry, err error) error {
			if err == nil && filepath.Ext(p) == ".db" {
				names = append(names, filepath.Base(p))
			}
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
		return names
	}
	t.Run("two_root_sets_have_two_index_files", func(t *testing.T) {
		home, a, b := two(t)
		mustIndex(t, a)
		mustIndex(t, b)
		if got := dbs(t, home); len(got) != 2 {
			t.Errorf("after indexing two roots the cache holds %q, want an index file each", got)
		}
	})
	t.Run("the_order_of_the_roots_and_a_trailing_slash_do_not_matter", func(t *testing.T) {
		home, a, b := two(t)
		writeConfig(t, home, fmt.Sprintf(`{"roots": [%q, %q]}`, a, b))
		indexLines(t)
		first := dbs(t, home)
		writeConfig(t, home, fmt.Sprintf(`{"roots": [%q, %q]}`, b+"/", a+"/"))
		out := indexLines(t)
		if got := dbs(t, home); len(first) != 1 || !slices.Equal(got, first) || len(out) != 1 {
			t.Errorf("the same roots reordered: files %q then %q, output %q; want one file and only the counts", first, got, out)
		}
		if len(first) == 1 && !strings.HasPrefix(first[0], "index-") {
			t.Errorf("the index file is %s, want index-<hash of the roots>.db", first[0])
		}
	})
	t.Run("another_root_does_not_rebuild_the_configured_index", func(t *testing.T) {
		home, a, b := two(t)
		writeConfig(t, home, fmt.Sprintf(`{"roots": [%q]}`, a))
		indexLines(t)
		indexLines(t, "--root", b)
		if out := indexLines(t); len(out) != 1 {
			t.Errorf("burk index after --root %s printed %q, want only its counts: nothing of the configured index changed", b, out)
		}
	})
}
