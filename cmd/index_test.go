package cmd

import (
	"hash/crc32"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/model"
	"burk/testkit"
)

// indexDBs are the index files burk wrote under the temp home, sorted.
func indexDBs(t *testing.T, home string) []string {
	t.Helper()
	dbs, err := filepath.Glob(filepath.Join(home, ".cache", "burk", "*.db"))
	if err != nil {
		t.Fatal(err)
	}
	return dbs
}

// cachedIndexPath is the one index file burk wrote under the temp home: the
// test must have run burk on one set of roots only.
func cachedIndexPath(t *testing.T, home string) string {
	t.Helper()
	dbs := indexDBs(t, home)
	if len(dbs) != 1 {
		t.Fatalf("burk's cache holds the index files %q, want exactly one", dbs)
	}
	return dbs[0]
}

// openCachedIndex opens the index burk wrote under the temp home.
func openCachedIndex(t *testing.T, home string) *store.Store {
	t.Helper()
	s, err := store.Open(cachedIndexPath(t, home))
	if err != nil {
		t.Fatalf("open the index burk wrote: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// wantPack is a pack the index must hold, and the files it must list.
type wantPack struct {
	pack  model.Pack
	files []testkit.File
}

// unreadable makes the file at path impossible to open, so indexing it
// proves it was never opened.
func unreadable(t *testing.T, path string) {
	t.Helper()
	if os.Geteuid() == 0 {
		t.Skip("root opens any file: run the tests as a user")
	}
	if err := os.Chmod(path, 0); err != nil {
		t.Fatal(err)
	}
}

func sizeOf(files ...testkit.File) int64 {
	var n int64
	for _, f := range files {
		n += int64(len(f.Data))
	}
	return n
}

// writeCollection builds a root at dir shaped like the real one: loose files,
// a folder with a zip in it, and a zip holding folder entries, every kind,
// an archive that is secretly a zip, and zips nested two deep. the archives
// on disk cannot be opened. it returns every pack and its files.
func writeCollection(t *testing.T, dir string) []wantPack {
	t.Helper()
	name := filepath.Base(dir)
	loose := []testkit.File{
		{Path: "coupon-codes.txt", Data: []byte("abc")},
		testkit.Placeholder("theme.unitypackage"),
		testkit.Placeholder("psx.7z"),
	}
	testkit.WriteFiles(t, dir, loose...)
	folder := []testkit.File{
		{Path: "track.ogg", Data: []byte("ogg data")},
		{Path: "sub/License.txt", Data: []byte("cc-by")},
		testkit.Placeholder("old.rar"),
	}
	testkit.WriteFiles(t, filepath.Join(dir, "kevin-macleod"), folder...)
	extra := []testkit.File{{Path: "extra.ogg", Data: []byte("more ogg")}}
	extraSize := testkit.WriteZip(t, filepath.Join(dir, "kevin-macleod", "bonus", "extra.zip"), extra...)
	for _, p := range []string{"theme.unitypackage", "psx.7z", filepath.Join("kevin-macleod", "old.rar")} {
		unreadable(t, filepath.Join(dir, p))
	}

	deeper := []testkit.File{{Path: "deep.ogg", Data: []byte("deep ogg")}}
	deeperZip := testkit.ZipBytes(t, deeper...)
	foo := []testkit.File{
		{Path: "foo.png", Data: []byte("foo png")},
		{Path: "sfx/", Data: nil},
		{Path: "sfx/deep.wav", Data: []byte(strings.Repeat("wav ", 200)), Stored: true},
	}
	fooZip := testkit.ZipBytes(t, append(foo, testkit.File{Path: "deeper.zip", Data: deeperZip})...)
	kenney := []testkit.File{
		{Path: "Audio/", Data: nil},
		{Path: "Audio/footstep_grass.ogg", Data: []byte(strings.Repeat("ogg ", 500))},
		{Path: "Sprites/tree.png", Data: []byte("tree png"), Stored: true},
		{Path: "Fonts/pixel.ttf", Data: []byte("ttf")},
		{Path: "Models/ship.glb", Data: []byte("glb")},
		{Path: "Unity/kit.unitypackage", Data: testkit.ZipBytes(t, testkit.File{Path: "trap.png", Data: []byte("png")})},
		testkit.Placeholder("Unity/more.7z"),
	}
	kenneySize := testkit.WriteZip(t, filepath.Join(dir, "kenney.zip"),
		append(kenney, testkit.File{Path: "2D assets/Foo Bar.zip", Data: fooZip})...)

	pk := func(path, pname string, kind model.PackKind, size int64) model.Pack {
		key := name
		if path != "" {
			key = name + "/" + path
		}
		return model.Pack{Key: key, Name: pname, Kind: kind, Path: path, Size: size}
	}
	packs := []wantPack{
		{pk("", name, model.PackLoose, sizeOf(loose...)), loose},
		{pk("kenney.zip", "kenney", model.PackZip, kenneySize), kenney},
		{pk("kenney.zip!/2D assets/Foo Bar.zip", "Foo Bar", model.PackZip, int64(len(fooZip))), foo},
		{pk("kenney.zip!/2D assets/Foo Bar.zip!/deeper.zip", "deeper", model.PackZip, int64(len(deeperZip))), deeper},
		{pk("kevin-macleod", "kevin-macleod", model.PackFolder, sizeOf(folder...)), folder},
		{pk("kevin-macleod/bonus/extra.zip", "extra", model.PackZip, extraSize), extra},
	}
	// a pack's assets are its own files, folder entries left out: a zip
	// nested in it counts its own.
	for i := range packs {
		packs[i].pack.Assets = len(wantAssets(packs[i]))
	}
	return packs
}

// wantAssets is what the index must hold for w: one row per file, folder
// entries left out, sorted by path.
func wantAssets(w wantPack) []model.Asset {
	var out []model.Asset
	for _, f := range w.files {
		if strings.HasSuffix(f.Path, "/") {
			continue
		}
		loc := w.pack.Key + "!/" + f.Path
		a := model.Asset{ID: model.AssetID(loc), Locator: loc, Pack: w.pack.Key, Path: f.Path, Kind: model.KindOf(f.Path), Size: int64(len(f.Data))}
		if w.pack.Kind == model.PackZip {
			a.CRC32, a.HasCRC32 = crc32.ChecksumIEEE(f.Data), true
		}
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}

// indexed runs burk index on a collection under a temp home and opens what
// it wrote.
func indexCollection(t *testing.T) ([]wantPack, *store.Store) {
	t.Helper()
	home := isolate(t)
	root := filepath.Join(home, "assets")
	want := writeCollection(t, root)
	if out, err := run(t, "index", "--root", root); err != nil {
		t.Fatalf("burk index: %v\n%s", err, out)
	}
	return want, openCachedIndex(t, home)
}

func TestIndex(t *testing.T) {
	t.Run("every_pack_is_indexed_nested_zips_as_their_own_packs", func(t *testing.T) {
		want, s := indexCollection(t)
		got, err := s.Packs()
		if err != nil {
			t.Fatalf("Packs: %v", err)
		}
		var packs []model.Pack
		for _, w := range want {
			packs = append(packs, w.pack)
		}
		if !reflect.DeepEqual(got, packs) {
			t.Errorf("the index holds packs\n%+v\nwant\n%+v", got, packs)
		}
	})
	t.Run("every_entry_is_listed_zip_entries_loose_files_and_nested_zip_entries", func(t *testing.T) {
		want, s := indexCollection(t)
		for _, w := range want {
			got, err := s.Assets(w.pack.Key)
			if err != nil {
				t.Fatalf("Assets(%s): %v", w.pack.Key, err)
			}
			if w.pack.Kind == model.PackZip {
				got = withoutZips(got) // whether a nested zip is also its parent's asset is not settled
			}
			wantRows := wantAssets(w)
			if !reflect.DeepEqual(pathsOf(got), pathsOf(wantRows)) {
				t.Errorf("pack %s lists\n%q\nwant\n%q", w.pack.Key, pathsOf(got), pathsOf(wantRows))
			}
		}
	})
	t.Run("each_row_has_its_id_locator_kind_size_and_crc32_for_zips", func(t *testing.T) {
		want, s := indexCollection(t)
		for _, w := range want {
			got, err := s.Assets(w.pack.Key)
			if err != nil {
				t.Fatalf("Assets(%s): %v", w.pack.Key, err)
			}
			if w.pack.Kind == model.PackZip {
				got = withoutZips(got)
			} else {
				for i := range got { // a loose file's crc32 arrives with refresh
					got[i].CRC32, got[i].HasCRC32 = 0, false
				}
			}
			if wantRows := wantAssets(w); !reflect.DeepEqual(got, wantRows) {
				t.Errorf("pack %s holds rows\n%+v\nwant\n%+v", w.pack.Key, got, wantRows)
			}
		}
	})
	t.Run("rar_7z_and_unitypackage_are_listed_as_archive_never_opened", func(t *testing.T) {
		want, s := indexCollection(t)
		archives := map[string]bool{}
		for _, w := range want {
			for _, a := range wantAssets(w) {
				if a.Kind == model.KindArchive {
					archives[a.Locator] = false
				}
			}
		}
		for _, w := range want {
			got, err := s.Assets(w.pack.Key)
			if err != nil {
				t.Fatalf("Assets(%s): %v", w.pack.Key, err)
			}
			for _, a := range got {
				if _, ok := archives[a.Locator]; ok {
					archives[a.Locator] = a.Kind == model.KindArchive
				}
			}
		}
		for loc, ok := range archives {
			if !ok {
				t.Errorf("%s is not listed as an archive", loc)
			}
		}
		packs, err := s.Packs()
		if err != nil {
			t.Fatalf("Packs: %v", err)
		}
		for _, p := range packs {
			if strings.Contains(p.Key, "unitypackage") {
				t.Errorf("pack %s was opened from an archive, want archives never opened", p.Key)
			}
		}
	})
	t.Run("index_prints_packs_assets_and_the_time_it_took", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root) // 4 packs: a loose file, a zip, a folder of 2 files, a zip in it
		out, err := run(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("burk index: %v", err)
		}
		m := regexp.MustCompile(`^indexed 4 packs, 5 assets in (\S+)\n$`).FindStringSubmatch(out)
		if m == nil {
			t.Fatalf("burk index printed %q, want \"indexed 4 packs, 5 assets in <time>\"", out)
		}
		if _, err := time.ParseDuration(m[1]); err != nil {
			t.Errorf("burk index printed the time %q: %v", m[1], err)
		}
	})
	t.Run("index_writes_the_db_in_the_cache_folder", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		if _, err := os.Stat(cachedIndexPath(t, home)); err != nil {
			t.Errorf("burk index wrote no %s: %v", cachedIndexPath(t, home), err)
		}
	})
	t.Run("index_twice_gives_the_same_index", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		first, err := run(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("first burk index: %v", err)
		}
		second, err := run(t, "index", "--root", root)
		if err != nil {
			t.Fatalf("second burk index: %v", err)
		}
		counts := regexp.MustCompile(`^indexed \d+ packs, \d+ assets`)
		if a, b := counts.FindString(first), counts.FindString(second); a == "" || a != b {
			t.Errorf("burk index printed %q, then %q, want the same counts", first, second)
		}
	})
	t.Run("index_reads_every_configured_root", func(t *testing.T) {
		home := isolate(t)
		writeRoot(t, filepath.Join(home, "zipped"))
		writeRoot(t, filepath.Join(home, "sorted"))
		writeConfig(t, home, `{"roots": ["~/zipped", "~/sorted"], "games": "~/games"}`)
		out, err := run(t, "index")
		if err != nil {
			t.Fatalf("burk index: %v", err)
		}
		if !strings.HasPrefix(out, "indexed 8 packs, 10 assets in ") {
			t.Errorf("burk index printed %q, want 8 packs and 10 assets from both roots", out)
		}
	})
	t.Run("index_on_a_missing_root_is_an_error_naming_it", func(t *testing.T) {
		home := isolate(t)
		missing := filepath.Join(home, "gone")
		_, err := run(t, "index", "--root", missing)
		if err == nil || !strings.Contains(err.Error(), missing) {
			t.Errorf("burk index on a missing root said %v, want an error naming %s", err, missing)
		}
	})
}

// withoutZips drops a zip pack's rows for the zips nested in it.
func withoutZips(assets []model.Asset) []model.Asset {
	var out []model.Asset
	for _, a := range assets {
		if !strings.EqualFold(filepath.Ext(a.Path), ".zip") {
			out = append(out, a)
		}
	}
	return out
}

func pathsOf(assets []model.Asset) []string {
	var out []string
	for _, a := range assets {
		out = append(out, a.Path)
	}
	return out
}
