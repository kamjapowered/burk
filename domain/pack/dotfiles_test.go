package pack

import (
	"reflect"
	"testing"
	"testing/fstest"

	"burk/domain/model"
)

// dotfilesTree holds dotfiles and dot-directories at every depth beside
// files, folders and zips that are not hidden.
func dotfilesTree() fstest.MapFS {
	return fstest.MapFS{
		"__MACOSX/inner.zip":        bytesOf(19),
		"__MACOSX/a.png":            bytesOf(20),
		"pack/sub/__MACOSX/a.png":   bytesOf(21),
		".DS_Store":                 bytesOf(1),
		"._loose.png":               bytesOf(2),
		"loose.txt":                 bytesOf(3),
		".git/objects/ab":           bytesOf(4),
		".cache/deep/in.zip":        bytesOf(5),
		".hidden.zip":               bytesOf(6),
		"._kit.zip":                 bytesOf(7),
		"kit.zip":                   bytesOf(8),
		"onlyhidden/.DS_Store":      bytesOf(9),
		"pack/keep.png":             bytesOf(10),
		"pack/sub/file.name.png":    bytesOf(11),
		"pack/._a.png":              bytesOf(12),
		"pack/.hidden/a.png":        bytesOf(13),
		"pack/sub/.cache/b.png":     bytesOf(14),
		"pack/.secret.zip":          bytesOf(15),
		"pack/.hidden/inner.zip":    bytesOf(16),
		"pack/sub/visible.zip":      bytesOf(17),
		"name./trailing.dot./x.png": bytesOf(18),
	}
}

type scanned struct {
	Key   string
	Size  int64
	Files []string
}

func scannedWith(t *testing.T, fsys fstest.MapFS, o Options) []scanned {
	t.Helper()
	found, err := ScanWith(model.Root{Name: "assets", Path: "/x/.stash/assets"}, fsys, o)
	if err != nil {
		t.Fatalf("ScanWith: %v", err)
	}
	var out []scanned
	for _, f := range found {
		s := scanned{Key: f.Key, Size: f.Size}
		for _, file := range f.Files {
			s.Files = append(s.Files, file.Path)
		}
		out = append(out, s)
	}
	return out
}

func TestDotfilesAreLeftOutOfAScanOnlyWhenHidden(t *testing.T) {
	fsys := dotfilesTree()
	// shown: as Scan, and the tree holds what hiding leaves out.
	got := scannedWith(t, fsys, Options{})
	if len(got) != 14 {
		t.Errorf("ScanWith showing dotfiles found %d packs, want 14: %+v", len(got), got)
	}
	before, err := Scan(model.Root{Name: "assets", Path: "/x/.stash/assets"}, fsys)
	if err != nil {
		t.Fatalf("Scan: %v", err)
	}
	after, err := ScanWith(model.Root{Name: "assets", Path: "/x/.stash/assets"}, fsys, Options{})
	if err != nil {
		t.Fatalf("ScanWith: %v", err)
	}
	if !reflect.DeepEqual(after, before) {
		t.Errorf("ScanWith showing dotfiles differs from Scan:\n%+v\n%+v", after, before)
	}
	got = scannedWith(t, fsys, Options{HideDotfiles: true})
	want := []scanned{
		{"assets", 3, []string{"loose.txt"}},
		{"assets/kit.zip", 8, nil},
		{"assets/name.", 18, []string{"trailing.dot./x.png"}},
		{"assets/pack", 21, []string{"keep.png", "sub/file.name.png"}},
		{"assets/pack/sub/visible.zip", 17, nil},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("ScanWith hiding dotfiles =\n%+v\nwant\n%+v", got, want)
	}
}
