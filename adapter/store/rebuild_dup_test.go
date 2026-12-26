package store_test

import (
	"path/filepath"
	"slices"
	"testing"

	"burk/adapter/packfs"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
	"burk/testkit"
)

func TestRebuildReplacesRepeatedPackRowsAndSearchTerms(t *testing.T) {
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	inner := model.Pack{Key: "assets/outer.zip!/inner.zip", Name: "inner", Kind: model.PackZip, Path: "outer.zip!/inner.zip", Size: 1}
	first := port.Stamped{Pack: inner, Assets: []model.Asset{asset(inner, "obsolete.png", model.KindImage, 1, 1)}, Tags: port.PackTags{Pack: []string{"obsolete"}}}
	inner.Size = 2
	last := port.Stamped{Pack: inner, Assets: []model.Asset{asset(inner, "latest.ogg", model.KindAudio, 2, 2)}, Tags: port.PackTags{Pack: []string{"latest"}}}
	if err := s.Rebuild([]port.Stamped{first, last}, true); err != nil {
		t.Fatal(err)
	}
	packs, err := s.Packs()
	if err != nil || len(packs) != 1 || packs[0].Size != 2 || packs[0].Assets != 1 {
		t.Fatalf("rebuilt packs: %+v, %v, want the last occurrence", packs, err)
	}
	page, err := s.Search(model.Query{Limit: 10})
	if err != nil || page.Total != 1 || len(page.Hits) != 1 || page.Hits[0].Path != "latest.ogg" || page.Counts[model.KindImage] != 0 || page.Counts[model.KindAudio] != 1 || page.TagCounts["obsolete"] != 0 || page.TagCounts["latest"] != 1 {
		t.Fatalf("rebuilt search: %+v, %v, want only the last occurrence", page, err)
	}
	page, err = s.Search(model.Query{Terms: []model.Term{{Word: "obsolete"}}, Limit: 10})
	if err != nil || page.Total != 0 {
		t.Errorf("obsolete search terms remain: %+v, %v", page, err)
	}
	stamps, err := s.Stamps()
	if err != nil || !stamps.HideDotfiles {
		t.Errorf("rebuilt filter: %t, %v, want true", stamps.HideDotfiles, err)
	}
}

func TestDuplicateNestedZipNameSurvivesFullRebuildAndFilterChange(t *testing.T) {
	root := filepath.Join(t.TempDir(), "assets")
	inner := testkit.ZipBytes(t, testkit.File{Path: "./visible.png", Data: []byte("visible")}, testkit.File{Path: ".DS_Store", Data: []byte("hidden")})
	entry := testkit.File{Path: "inner.zip", Data: inner}
	testkit.WriteZip(t, filepath.Join(root, "outer.zip"), entry, entry)
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	hide := false
	x := service.NewIndex(packfs.Opener{}, s).WithHideDotfiles(func() (bool, error) { return hide, nil })
	for _, c := range []struct {
		full, hide bool
		want       []string
	}{
		{false, false, []string{"./visible.png", ".DS_Store"}},
		{true, false, []string{"./visible.png", ".DS_Store"}},
		{false, true, []string{"./visible.png"}},
		{false, false, []string{"./visible.png", ".DS_Store"}},
	} {
		hide = c.hide
		done, err := x.Run(roots, c.full)
		if err != nil || done.Packs != 2 || done.Assets != len(c.want) {
			t.Fatalf("full=%t hide=%t: %+v, %v", c.full, c.hide, done, err)
		}
		paths, err := s.Paths("assets/outer.zip!/inner.zip")
		if err != nil || !slices.Equal(paths, c.want) {
			t.Errorf("full=%t hide=%t: paths %q, %v, want %q", c.full, c.hide, paths, err, c.want)
		}
	}
}
