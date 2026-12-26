package packfs_test

import (
	"path/filepath"
	"slices"
	"testing"

	"burk/adapter/packfs"
	"burk/testkit"
)

func TestDiskFilesEmptyNestedZip(t *testing.T) {
	empty := testkit.ZipBytes(t)
	files := []testkit.File{
		{Path: "a.txt", Data: []byte("a"), Stored: true},
		{Path: "inner.zip", Data: empty, Stored: true},
	}
	dir := t.TempDir()
	zipped, folder := filepath.Join(dir, "p.zip"), filepath.Join(dir, "p")
	testkit.WriteZip(t, zipped, files...)
	testkit.WriteFiles(t, folder, files...)

	for name, path := range map[string]string{
		"an_empty_zip_in_a_zip_is_listed_as_a_file":    zipped,
		"an_empty_zip_in_a_folder_is_listed_as_a_file": folder,
	} {
		t.Run(name, func(t *testing.T) {
			entries, err := packfs.DiskFiles(path)
			if err != nil {
				t.Fatalf("DiskFiles: %v", err)
			}
			var got []string
			for _, e := range entries {
				got = append(got, e.Path)
			}
			slices.Sort(got)
			if want := []string{"a.txt", "inner.zip"}; !slices.Equal(got, want) {
				t.Errorf("paths = %q, want %q", got, want)
			}
		})
	}
}
