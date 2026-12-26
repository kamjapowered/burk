package service_test

import (
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/service"
)

// renameLicences and renameTags keep licences and tags in memory: an Update
// whose change fails keeps nothing.
type renameLicences struct{ m map[string]model.Licence }

func (f *renameLicences) Read() (map[string]model.Licence, error) { return maps.Clone(f.m), nil }

func (f *renameLicences) Update(change func(map[string]model.Licence) error) error {
	m := maps.Clone(f.m)
	if err := change(m); err != nil {
		return err
	}
	f.m = m
	return nil
}

type renameTags struct{ m map[string][]string }

func (f *renameTags) Read() (map[string][]string, error) { return maps.Clone(f.m), nil }

func (f *renameTags) Update(change func(map[string][]string) error) error {
	m := maps.Clone(f.m)
	if err := change(m); err != nil {
		return err
	}
	f.m = m
	return nil
}

type renameStores struct {
	licences   *renameLicences
	tags       *renameTags
	shortlists *memShortlists
}

func (s renameStores) service() *service.Index {
	return service.NewIndex(nil, nil).WithLicences(s.licences).WithTags(s.tags).WithShortlists(s.shortlists)
}

var renameAt = time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)

func listed(locator string, status model.ShortlistStatus) model.ShortlistItem {
	return model.ShortlistItem{Locator: locator, Status: status}
}

// renameSeed records things of the pack r/a.zip, of what is nested in it and
// of packs whose keys only start the same way.
func renameSeed() renameStores {
	return renameStores{
		licences: &renameLicences{map[string]model.Licence{
			"r/a.zip":                {File: "L.txt", Label: "CC0"},
			"r/a.zip!/in.zip":        {},
			"r/a.zip!/in.zip!/d.zip": {File: "d"},
			"r/a.zip2":               {File: "other"},
			"r/a.zip2!/in.zip":       {File: "other"},
			"x/r/a.zip":              {File: "other"},
		}},
		tags: &renameTags{map[string][]string{
			"r/a.zip":                {"pack"},
			"r/a.zip!/img/door.png":  {"door"},
			"r/a.zip!/in.zip":        {"nested"},
			"r/a.zip!/in.zip!/s.ogg": {"click"},
			"r/a.zip2":               {"other"},
			"r/a.zip2!/img/door.png": {"other"},
			"r":                      {"root"},
		}},
		shortlists: &memShortlists{lists: map[string]model.Shortlist{
			"doors": {Note: "n", CreatedAt: renameAt, Items: []model.ShortlistItem{
				listed("r/a.zip!/img/door.png", model.StatusPicked),
				listed("r/a.zip2!/img/door.png", model.StatusPending),
				listed("r/a.zip!/in.zip!/s.ogg", model.StatusRejected),
			}},
			"old": {CreatedAt: renameAt, Closed: true, Items: []model.ShortlistItem{
				listed("r/a.zip!/img/door.png", model.StatusPending),
			}},
			"other": {CreatedAt: renameAt, Items: []model.ShortlistItem{
				listed("r/c.zip!/a", model.StatusPending),
			}},
		}},
	}
}

// unchanged fails t unless all three stores hold what renameSeed put there,
// with edit applied to the seed first.
func unchanged(t *testing.T, got renameStores, edit func(renameStores)) {
	t.Helper()
	want := renameSeed()
	if edit != nil {
		edit(want)
	}
	if !reflect.DeepEqual(got.licences.m, want.licences.m) {
		t.Errorf("licences = %v, want them untouched", got.licences.m)
	}
	if !reflect.DeepEqual(got.tags.m, want.tags.m) {
		t.Errorf("tags = %v, want them untouched", got.tags.m)
	}
	if !reflect.DeepEqual(got.shortlists.lists, want.shortlists.lists) {
		t.Errorf("shortlists = %v, want them untouched", got.shortlists.lists)
	}
}

func TestRenamePack(t *testing.T) {
	t.Run("licences_tags_and_shortlist_items_of_the_pack_and_what_is_nested_in_it_move", func(t *testing.T) {
		s := renameSeed()
		got, err := s.service().RenamePack("r/a.zip", "r/b.zip", false)
		if err != nil {
			t.Fatalf("RenamePack: %v", err)
		}
		want := model.PackRename{Old: "r/a.zip", New: "r/b.zip", Licences: 3, Tags: 4, Shortlists: 3}
		if got != want {
			t.Errorf("RenamePack = %+v, want %+v", got, want)
		}
		licences := map[string]model.Licence{
			"r/b.zip":                {File: "L.txt", Label: "CC0"},
			"r/b.zip!/in.zip":        {},
			"r/b.zip!/in.zip!/d.zip": {File: "d"},
			"r/a.zip2":               {File: "other"},
			"r/a.zip2!/in.zip":       {File: "other"},
			"x/r/a.zip":              {File: "other"},
		}
		if !reflect.DeepEqual(s.licences.m, licences) {
			t.Errorf("licences = %v, want %v", s.licences.m, licences)
		}
		tags := map[string][]string{
			"r/b.zip":                {"pack"},
			"r/b.zip!/img/door.png":  {"door"},
			"r/b.zip!/in.zip":        {"nested"},
			"r/b.zip!/in.zip!/s.ogg": {"click"},
			"r/a.zip2":               {"other"},
			"r/a.zip2!/img/door.png": {"other"},
			"r":                      {"root"},
		}
		if !reflect.DeepEqual(s.tags.m, tags) {
			t.Errorf("tags = %v, want %v", s.tags.m, tags)
		}
		lists := renameSeed().shortlists.lists
		lists["doors"].Items[0].Locator = "r/b.zip!/img/door.png"
		lists["doors"].Items[2].Locator = "r/b.zip!/in.zip!/s.ogg"
		lists["old"].Items[0].Locator = "r/b.zip!/img/door.png"
		if !reflect.DeepEqual(s.shortlists.lists, lists) {
			t.Errorf("shortlists = %v, want order, status, note, created_at and closed kept: %v", s.shortlists.lists, lists)
		}
	})
	t.Run("a_nested_pack_is_renamed_without_its_parent", func(t *testing.T) {
		s := renameSeed()
		got, err := s.service().RenamePack("r/a.zip!/in.zip", "r/a.zip!/in2.zip", false)
		if err != nil {
			t.Fatalf("RenamePack: %v", err)
		}
		if got.Licences != 2 || got.Tags != 2 || got.Shortlists != 1 {
			t.Errorf("RenamePack = %+v, want 2 licences, 2 tags, 1 shortlist item", got)
		}
		keys := slices.Sorted(maps.Keys(s.tags.m))
		if !slices.Contains(keys, "r/a.zip!/in2.zip!/s.ogg") || !slices.Contains(keys, "r/a.zip") {
			t.Errorf("tags keys = %q, want the nested pack's moved and the parent's kept", keys)
		}
	})
	t.Run("a_dry_run_counts_and_changes_nothing", func(t *testing.T) {
		s := renameSeed()
		got, err := s.service().RenamePack("r/a.zip", "r/b.zip", true)
		if err != nil {
			t.Fatalf("RenamePack: %v", err)
		}
		want := model.PackRename{Old: "r/a.zip", New: "r/b.zip", DryRun: true, Licences: 3, Tags: 4, Shortlists: 3}
		if got != want {
			t.Errorf("RenamePack = %+v, want %+v", got, want)
		}
		unchanged(t, s, nil)
	})
	t.Run("a_key_that_only_starts_like_the_new_one_is_no_conflict", func(t *testing.T) {
		s := renameSeed()
		s.tags.m["r/b.zip2"] = []string{"x"}
		s.licences.m["r/b.zip2!/in.zip"] = model.Licence{}
		if _, err := s.service().RenamePack("r/a.zip", "r/b.zip", false); err != nil {
			t.Fatalf("RenamePack: %v", err)
		}
	})

	// each conflict case adds one entry under the new key.
	conflicts := map[string]func(renameStores){
		"the_new_key_in_licences_is_refused": func(s renameStores) {
			s.licences.m["r/b.zip"] = model.Licence{}
		},
		"a_pack_nested_in_the_new_key_in_licences_is_refused": func(s renameStores) {
			s.licences.m["r/b.zip!/z.zip"] = model.Licence{}
		},
		"the_new_key_in_tags_is_refused": func(s renameStores) {
			s.tags.m["r/b.zip"] = []string{"x"}
		},
		"an_asset_of_the_new_key_in_tags_is_refused": func(s renameStores) {
			s.tags.m["r/b.zip!/img/x.png"] = []string{"x"}
		},
	}
	for name, edit := range conflicts {
		for _, dry := range []bool{false, true} {
			title := name
			if dry {
				title += "_on_a_dry_run_too"
			}
			t.Run(title, func(t *testing.T) {
				s := renameSeed()
				edit(s)
				_, err := s.service().RenamePack("r/a.zip", "r/b.zip", dry)
				if err == nil || !strings.Contains(err.Error(), "r/b.zip") {
					t.Errorf("RenamePack = %v, want an error naming r/b.zip", err)
				}
				unchanged(t, s, edit)
			})
		}
	}

	bad := []struct{ name, old, new string }{
		{"an_empty_old_key_is_refused", "", "r/b.zip"},
		{"an_empty_new_key_is_refused", "r/a.zip", ""},
		{"identical_keys_are_refused", "r/a.zip", "r/a.zip"},
	}
	for _, c := range bad {
		t.Run(c.name, func(t *testing.T) {
			s := renameSeed()
			_, err := s.service().RenamePack(c.old, c.new, false)
			if err == nil || strings.Contains(err.Error(), "not implemented") {
				t.Errorf("RenamePack(%q, %q) = %v, want it refused", c.old, c.new, err)
			}
			unchanged(t, s, nil)
		})
	}
}
