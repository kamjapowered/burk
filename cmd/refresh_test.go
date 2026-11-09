package cmd

import (
	"hash/crc32"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
	"burk/testkit"
)

// the clock the refresh tests set mtimes from, so that no test sleeps.
var (
	written = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	touched = written.Add(time.Hour)
)

// kenneyFiles are kenney.zip's files, the first named first: a.png and b.png
// give zips of the same size. nested adds inner.zip, a pack of its own.
func kenneyFiles(t *testing.T, first string, nested bool) []testkit.File {
	t.Helper()
	files := []testkit.File{
		{Path: first, Data: []byte("png one")},
		{Path: "Audio/step.ogg", Data: []byte("ogg ogg ogg")},
	}
	if nested {
		inner := testkit.ZipBytes(t, testkit.File{Path: "x.png", Data: []byte("x png")})
		files = append(files, testkit.File{Path: "inner.zip", Data: inner})
	}
	return files
}

// writeRefreshRoot builds <home>/assets, every file's mtime set to written:
//
//	assets                          loose   coupon-codes.txt
//	assets/kenney.zip               zip     a.png, Audio/step.ogg
//	assets/kenney.zip!/inner.zip    zip     x.png
//	assets/kevin-macleod            folder  track.ogg, sub/License.txt
//	assets/psx.zip                  zip     grass.png
//
// 5 packs, 7 assets. it returns the root.
func writeRefreshRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	testkit.WriteFiles(t, root, testkit.File{Path: "coupon-codes.txt", Data: []byte("abc")})
	testkit.WriteZip(t, filepath.Join(root, "kenney.zip"), kenneyFiles(t, "a.png", true)...)
	testkit.WriteZip(t, filepath.Join(root, "psx.zip"), testkit.File{Path: "grass.png", Data: []byte("grass")})
	testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"),
		testkit.File{Path: "track.ogg", Data: []byte("ogg data")},
		testkit.File{Path: "sub/License.txt", Data: []byte("cc-by")})
	stampAll(t, root, written)
	return root
}

// stampAll sets the mtime of every regular file under root to at.
func stampAll(t *testing.T, root string, at time.Time) {
	t.Helper()
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.Type().IsRegular() {
			return err
		}
		return os.Chtimes(p, at, at)
	})
	if err != nil {
		t.Fatal(err)
	}
}

func stamp(t *testing.T, path string, at time.Time) {
	t.Helper()
	if err := os.Chtimes(path, at, at); err != nil {
		t.Fatal(err)
	}
}

// keepStamp runs change, which rewrites the file at path, then gives the
// file back the mtime it had.
func keepStamp(t *testing.T, path string, change func()) {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	change()
	stamp(t, path, info.ModTime())
}

func sizeAt(t *testing.T, path string) int64 {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	return info.Size()
}

// indexLines runs burk index with args and returns its output, line by line.
func indexLines(t *testing.T, args ...string) []string {
	t.Helper()
	out, err := run(t, append([]string{"index"}, args...)...)
	if err != nil {
		t.Fatalf("burk index %s: %v\n%s", strings.Join(args, " "), err, out)
	}
	return lines(out)
}

// packKeys returns the keys of the packs in the index under home.
func packKeys(t *testing.T, home string) []string {
	t.Helper()
	packs, err := openCachedIndex(t, home).Packs()
	if err != nil {
		t.Fatalf("Packs: %v", err)
	}
	var keys []string
	for _, p := range packs {
		keys = append(keys, p.Key)
	}
	return keys
}

// packOf returns the pack with key in the index under home.
func packOf(t *testing.T, home, key string) model.Pack {
	t.Helper()
	packs, err := openCachedIndex(t, home).Packs()
	if err != nil {
		t.Fatalf("Packs: %v", err)
	}
	for _, p := range packs {
		if p.Key == key {
			return p
		}
	}
	t.Fatalf("the index holds no pack %s", key)
	return model.Pack{}
}

// assetPaths returns the paths of the assets of the pack key under home.
func assetPaths(t *testing.T, home, key string) []string {
	t.Helper()
	assets, err := openCachedIndex(t, home).Assets(key)
	if err != nil {
		t.Fatalf("Assets(%s): %v", key, err)
	}
	return pathsOf(withoutZips(assets))
}

// assetAt returns the asset at path in the pack key under home.
func assetAt(t *testing.T, home, key, path string) model.Asset {
	t.Helper()
	assets, err := openCachedIndex(t, home).Assets(key)
	if err != nil {
		t.Fatalf("Assets(%s): %v", key, err)
	}
	for _, a := range assets {
		if a.Path == path {
			return a
		}
	}
	t.Fatalf("pack %s holds no %s", key, path)
	return model.Asset{}
}

// summary is the first line burk index prints: its counts.
var summary = regexp.MustCompile(`^indexed (\d+) packs, (\d+) assets in \S+$`)

func TestRefresh(t *testing.T) {
	cases := []struct {
		name   string
		change func(t *testing.T, root string)
		check  func(t *testing.T, home string, out []string)
	}{
		{"an_unchanged_collection_is_not_read_again", func(t *testing.T, root string) {
			for _, p := range []string{"coupon-codes.txt", "kenney.zip", "psx.zip", "kevin-macleod/track.ogg", "kevin-macleod/sub/License.txt"} {
				unreadable(t, filepath.Join(root, p))
			}
		}, func(t *testing.T, home string, out []string) {
			if len(out) != 1 || summary.FindStringSubmatch(out[0]) == nil || !strings.HasPrefix(out[0], "indexed 5 packs, 7 assets in ") {
				t.Errorf("burk index on an unchanged collection printed %q, want only \"indexed 5 packs, 7 assets in <time>\"", out)
			}
		}},
		{"a_zip_whose_mtime_changed_is_indexed_again", func(t *testing.T, root string) {
			zip := filepath.Join(root, "kenney.zip")
			before := sizeAt(t, zip)
			testkit.WriteZip(t, zip, kenneyFiles(t, "b.png", true)...)
			if sizeAt(t, zip) != before {
				t.Fatal("fixture: renaming a.png to b.png changed the zip's size")
			}
			stamp(t, zip, touched)
		}, func(t *testing.T, home string, _ []string) {
			if got := assetPaths(t, home, "assets/kenney.zip"); !slices.Contains(got, "b.png") || slices.Contains(got, "a.png") {
				t.Errorf("kenney.zip, rewritten with a new mtime, lists %q, want b.png and no a.png", got)
			}
		}},
		{"a_zip_whose_size_changed_is_indexed_again", func(t *testing.T, root string) {
			zip := filepath.Join(root, "psx.zip")
			keepStamp(t, zip, func() {
				testkit.WriteZip(t, zip,
					testkit.File{Path: "grass.png", Data: []byte("grass")},
					testkit.File{Path: "rock.png", Data: []byte("rock")})
			})
		}, func(t *testing.T, home string, _ []string) {
			if got, want := assetPaths(t, home, "assets/psx.zip"), []string{"grass.png", "rock.png"}; !slices.Equal(got, want) {
				t.Errorf("psx.zip, grown with its mtime kept, lists %q, want %q", got, want)
			}
		}},
		{"a_zip_with_the_same_size_and_mtime_is_not_read_again", func(t *testing.T, root string) {
			zip := filepath.Join(root, "kenney.zip")
			keepStamp(t, zip, func() { testkit.WriteZip(t, zip, kenneyFiles(t, "b.png", true)...) })
		}, func(t *testing.T, home string, _ []string) {
			if got := assetPaths(t, home, "assets/kenney.zip"); !slices.Contains(got, "a.png") {
				t.Errorf("kenney.zip, same size and mtime, lists %q, want it not read again (a.png kept)", got)
			}
		}},
		{"a_new_zip_is_added_with_its_nested_packs", func(t *testing.T, root string) {
			testkit.WriteZip(t, filepath.Join(root, "new.zip"), kenneyFiles(t, "a.png", true)...)
		}, func(t *testing.T, home string, _ []string) {
			keys := packKeys(t, home)
			for _, k := range []string{"assets/new.zip", "assets/new.zip!/inner.zip"} {
				if !slices.Contains(keys, k) {
					t.Errorf("the index holds packs %q, want the new %s", keys, k)
				}
			}
			if got := assetPaths(t, home, "assets/new.zip"); !slices.Contains(got, "a.png") {
				t.Errorf("new.zip lists %q, want a.png", got)
			}
		}},
		{"a_gone_zip_is_removed_with_its_nested_packs", func(t *testing.T, root string) {
			if err := os.Remove(filepath.Join(root, "kenney.zip")); err != nil {
				t.Fatal(err)
			}
		}, func(t *testing.T, home string, _ []string) {
			if got, want := packKeys(t, home), []string{"assets", "assets/kevin-macleod", "assets/psx.zip"}; !slices.Equal(got, want) {
				t.Errorf("the index holds packs %q after kenney.zip went, want %q", got, want)
			}
			for _, k := range []string{"assets/kenney.zip", "assets/kenney.zip!/inner.zip"} {
				if got := assetPaths(t, home, k); len(got) > 0 {
					t.Errorf("the gone pack %s still has assets %q", k, got)
				}
			}
		}},
		{"a_nested_zip_gone_from_a_changed_zip_is_removed", func(t *testing.T, root string) {
			zip := filepath.Join(root, "kenney.zip")
			testkit.WriteZip(t, zip, kenneyFiles(t, "a.png", false)...)
			stamp(t, zip, touched)
		}, func(t *testing.T, home string, _ []string) {
			if keys := packKeys(t, home); slices.Contains(keys, "assets/kenney.zip!/inner.zip") {
				t.Errorf("the index holds packs %q, want inner.zip gone with the zip that held it", keys)
			}
			if got := assetPaths(t, home, "assets/kenney.zip!/inner.zip"); len(got) > 0 {
				t.Errorf("the gone inner.zip still has assets %q", got)
			}
		}},
		{"a_new_loose_file_is_added_to_its_pack", func(t *testing.T, root string) {
			testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"), testkit.File{Path: "new.wav", Data: []byte("wav")})
		}, func(t *testing.T, home string, _ []string) {
			if got, want := assetPaths(t, home, "assets/kevin-macleod"), []string{"new.wav", "sub/License.txt", "track.ogg"}; !slices.Equal(got, want) {
				t.Errorf("kevin-macleod lists %q, want %q", got, want)
			}
			if got, want := packOf(t, home, "assets/kevin-macleod").Size, int64(len("ogg data")+len("cc-by")+len("wav")); got != want {
				t.Errorf("kevin-macleod's size is %d, want %d with the new file", got, want)
			}
		}},
		{"a_gone_loose_file_is_removed_from_its_pack", func(t *testing.T, root string) {
			if err := os.Remove(filepath.Join(root, "kevin-macleod", "sub", "License.txt")); err != nil {
				t.Fatal(err)
			}
		}, func(t *testing.T, home string, _ []string) {
			if got, want := assetPaths(t, home, "assets/kevin-macleod"), []string{"track.ogg"}; !slices.Equal(got, want) {
				t.Errorf("kevin-macleod lists %q, want %q", got, want)
			}
			if got, want := packOf(t, home, "assets/kevin-macleod").Size, int64(len("ogg data")); got != want {
				t.Errorf("kevin-macleod's size is %d, want %d without the gone file", got, want)
			}
		}},
		{"a_gone_folder_pack_is_removed", func(t *testing.T, root string) {
			if err := os.RemoveAll(filepath.Join(root, "kevin-macleod")); err != nil {
				t.Fatal(err)
			}
		}, func(t *testing.T, home string, _ []string) {
			if keys := packKeys(t, home); slices.Contains(keys, "assets/kevin-macleod") {
				t.Errorf("the index holds packs %q, want kevin-macleod gone", keys)
			}
			if got := assetPaths(t, home, "assets/kevin-macleod"); len(got) > 0 {
				t.Errorf("the gone kevin-macleod still has assets %q", got)
			}
		}},
		{"the_loose_pack_is_removed_when_its_last_file_is_gone", func(t *testing.T, root string) {
			if err := os.Remove(filepath.Join(root, "coupon-codes.txt")); err != nil {
				t.Fatal(err)
			}
		}, func(t *testing.T, home string, _ []string) {
			if keys := packKeys(t, home); slices.Contains(keys, "assets") {
				t.Errorf("the index holds packs %q, want the loose pack gone with its last file", keys)
			}
		}},
		{"a_changed_loose_file_is_read_again_its_unchanged_neighbours_are_not", func(t *testing.T, root string) {
			unreadable(t, filepath.Join(root, "kevin-macleod", "sub", "License.txt"))
			track := filepath.Join(root, "kevin-macleod", "track.ogg")
			testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"), testkit.File{Path: "track.ogg", Data: []byte("new data")})
			stamp(t, track, touched)
		}, func(t *testing.T, home string, _ []string) {
			if a := assetAt(t, home, "assets/kevin-macleod", "track.ogg"); !a.HasCRC32 || a.CRC32 != crc32.ChecksumIEEE([]byte("new data")) {
				t.Errorf("track.ogg, rewritten, has crc32 %08x (known %v), want the new file's %08x", a.CRC32, a.HasCRC32, crc32.ChecksumIEEE([]byte("new data")))
			}
			if a := assetAt(t, home, "assets/kevin-macleod", "sub/License.txt"); !a.HasCRC32 || a.CRC32 != crc32.ChecksumIEEE([]byte("cc-by")) {
				t.Errorf("License.txt, unchanged, has crc32 %08x (known %v), want the one read on the first run", a.CRC32, a.HasCRC32)
			}
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeRefreshRoot(t, home)
			indexLines(t, "--root", root)
			c.change(t, root)
			c.check(t, home, indexLines(t, "--root", root))
		})
	}
	t.Run("the_packs_of_a_root_no_longer_scanned_are_removed", func(t *testing.T) {
		home := isolate(t)
		writeRoot(t, filepath.Join(home, "zipped"))
		writeRoot(t, filepath.Join(home, "sorted"))
		writeConfig(t, home, `{"roots": ["~/zipped", "~/sorted"], "games": "~/games"}`)
		indexLines(t)
		writeConfig(t, home, `{"roots": ["~/zipped"], "games": "~/games"}`)
		out := indexLines(t)
		keys := packKeys(t, home)
		for _, k := range keys {
			if !strings.HasPrefix(k, "zipped") {
				t.Errorf("the index holds %s, from a root no longer in config.json", k)
			}
		}
		if len(keys) != 4 {
			t.Errorf("the index holds packs %q, want zipped's 4", keys)
		}
		if !slices.Contains(out, "removed  sorted/psx-nature.zip") {
			t.Errorf("burk index printed %q, want sorted's packs removed, \"removed  sorted/psx-nature.zip\" among them", out)
		}
	})
}

func TestLooseCRC32(t *testing.T) {
	cases := []struct {
		name   string
		change func(t *testing.T, root string)
		path   string // inside kevin-macleod
		want   []byte // the data whose crc32 the row must hold
	}{
		{"loose_files_get_their_crc32_when_first_indexed", func(*testing.T, string) {}, "sub/License.txt", []byte("cc-by")},
		{"a_loose_file_whose_mtime_changed_gets_its_crc32_again", func(t *testing.T, root string) {
			testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"), testkit.File{Path: "track.ogg", Data: []byte("new data")})
			stamp(t, filepath.Join(root, "kevin-macleod", "track.ogg"), touched)
		}, "track.ogg", []byte("new data")},
		{"a_loose_file_whose_size_and_mtime_did_not_change_keeps_its_crc32", func(t *testing.T, root string) {
			keepStamp(t, filepath.Join(root, "kevin-macleod", "track.ogg"), func() {
				testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"), testkit.File{Path: "track.ogg", Data: []byte("new data")})
			})
		}, "track.ogg", []byte("ogg data")},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeRefreshRoot(t, home)
			indexLines(t, "--root", root)
			c.change(t, root)
			indexLines(t, "--root", root)
			a := assetAt(t, home, "assets/kevin-macleod", c.path)
			if want := crc32.ChecksumIEEE(c.want); !a.HasCRC32 || a.CRC32 != want {
				t.Errorf("%s has crc32 %08x (known %v), want %08x", c.path, a.CRC32, a.HasCRC32, want)
			}
		})
	}
	t.Run("every_loose_file_has_its_crc32_after_a_first_index", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		indexLines(t, "--root", root)
		for key, data := range map[string]map[string]string{
			"assets":               {"coupon-codes.txt": "abc"},
			"assets/kevin-macleod": {"track.ogg": "ogg data", "sub/License.txt": "cc-by"},
		} {
			for p, d := range data {
				if a := assetAt(t, home, key, p); !a.HasCRC32 || a.CRC32 != crc32.ChecksumIEEE([]byte(d)) {
					t.Errorf("%s!/%s has crc32 %08x (known %v), want %08x", key, p, a.CRC32, a.HasCRC32, crc32.ChecksumIEEE([]byte(d)))
				}
			}
		}
	})
	t.Run("a_loose_archive_gets_no_crc32_it_is_never_opened", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		testkit.WriteFiles(t, root, testkit.Placeholder("psx.7z"))
		unreadable(t, filepath.Join(root, "psx.7z"))
		indexLines(t, "--root", root)
		if a := assetAt(t, home, "assets", "psx.7z"); a.HasCRC32 {
			t.Errorf("psx.7z has a crc32, want none: an archive is never opened")
		}
	})
}

func TestIndexPrintsChanges(t *testing.T) {
	t.Run("index_prints_each_new_changed_and_removed_pack_after_its_counts", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		indexLines(t, "--root", root)
		testkit.WriteZip(t, filepath.Join(root, "new.zip"), testkit.File{Path: "n.png", Data: []byte("n")})
		testkit.WriteFiles(t, root, testkit.File{Path: "coupon-codes.txt", Data: []byte("abcd")})
		testkit.WriteZip(t, filepath.Join(root, "psx.zip"), testkit.File{Path: "rock.png", Data: []byte("rock")})
		stamp(t, filepath.Join(root, "psx.zip"), touched)
		if err := os.RemoveAll(filepath.Join(root, "kevin-macleod")); err != nil {
			t.Fatal(err)
		}
		out := indexLines(t, "--root", root)
		if len(out) == 0 || !strings.HasPrefix(out[0], "indexed 5 packs, 6 assets in ") {
			t.Errorf("burk index printed %q first, want \"indexed 5 packs, 6 assets in <time>\": what the index holds", out)
		}
		want := []string{"new  assets/new.zip", "changed  assets", "changed  assets/psx.zip", "removed  assets/kevin-macleod"}
		if len(out) < 1 || !slices.Equal(out[1:], want) {
			t.Errorf("burk index printed the changes\n%q\nwant\n%q", out, want)
		}
	})
	t.Run("an_unchanged_index_prints_only_its_counts", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		indexLines(t, "--root", root)
		if out := indexLines(t, "--root", root); len(out) != 1 || !strings.HasPrefix(out[0], "indexed 5 packs, 7 assets in ") {
			t.Errorf("burk index on an unchanged collection printed %q, want one line of counts", out)
		}
	})
	t.Run("full_rebuilds_the_index_reading_every_pack_again", func(t *testing.T) {
		home := isolate(t)
		root := writeRefreshRoot(t, home)
		indexLines(t, "--root", root)
		zip := filepath.Join(root, "kenney.zip")
		keepStamp(t, zip, func() { testkit.WriteZip(t, zip, kenneyFiles(t, "b.png", true)...) })
		track := filepath.Join(root, "kevin-macleod", "track.ogg")
		keepStamp(t, track, func() {
			testkit.WriteFiles(t, filepath.Join(root, "kevin-macleod"), testkit.File{Path: "track.ogg", Data: []byte("new data")})
		})
		out := indexLines(t, "--full", "--root", root)
		if len(out) == 0 || summary.FindStringSubmatch(out[0]) == nil || !strings.HasPrefix(out[0], "indexed 5 packs, 7 assets in ") {
			t.Errorf("burk index --full printed %q, want \"indexed 5 packs, 7 assets in <time>\" first", out)
		}
		if got := assetPaths(t, home, "assets/kenney.zip"); !slices.Contains(got, "b.png") || slices.Contains(got, "a.png") {
			t.Errorf("after --full kenney.zip lists %q, want it read again: b.png, no a.png", got)
		}
		if a := assetAt(t, home, "assets/kevin-macleod", "track.ogg"); !a.HasCRC32 || a.CRC32 != crc32.ChecksumIEEE([]byte("new data")) {
			t.Errorf("after --full track.ogg has crc32 %08x (known %v), want the file read again", a.CRC32, a.HasCRC32)
		}
	})
}
