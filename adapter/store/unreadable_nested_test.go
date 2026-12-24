package store_test

import (
	"path/filepath"
	"slices"
	"testing"

	"burk/domain/model"
)

func TestUnreadableTakesNestedPacks(t *testing.T) {
	s := open(t, filepath.Join(t.TempDir(), "index.db"))
	zip := func(key string) model.Pack { return model.Pack{Key: key, Name: "p", Kind: model.PackZip} }
	for _, key := range []string{"a/x.zip", "a/x.zip!/n.zip", "a/x.zip!/n.zip!/m.zip", "a/x.zip!0.zip"} {
		if err := s.ReplacePack(zip(key), []model.Asset{model.NewAsset(key, "f.png", 1)}); err != nil {
			t.Fatal(err)
		}
	}
	bad := zip("a/x.zip")
	bad.Error = "zip: not a valid zip file"
	if err := s.ReplacePack(bad, nil); err != nil {
		t.Fatal(err)
	}
	packs, err := s.Packs()
	if err != nil {
		t.Fatal(err)
	}
	var keys []string
	for _, p := range packs {
		keys = append(keys, p.Key)
	}
	if want := []string{"a/x.zip", "a/x.zip!0.zip"}; !slices.Equal(keys, want) {
		t.Errorf("Packs() = %q, want %q", keys, want)
	}
	if _, assets, err := s.Counts(); err != nil || assets != 1 {
		t.Errorf("Counts() has %d assets (%v), want 1", assets, err)
	}
}
