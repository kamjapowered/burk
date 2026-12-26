package service_test

import (
	"errors"
	"reflect"
	"testing"

	"burk/domain/model"
	"burk/domain/service"
)

// fullDisk is shortlists whose write fails while full is set.
type fullDisk struct {
	*memShortlists
	full bool
}

func (f *fullDisk) Update(change func(map[string]model.Shortlist) error) error {
	if f.full {
		return errors.New("disk full")
	}
	return f.memShortlists.Update(change)
}

func TestRenamePackRetry(t *testing.T) {
	t.Run("a_rename_that_failed_on_the_shortlists_finishes_when_run_again", func(t *testing.T) {
		s := renameSeed()
		lists := &fullDisk{memShortlists: s.shortlists, full: true}
		x := service.NewIndex(nil, nil).WithLicences(s.licences).WithTags(s.tags).WithShortlists(lists)
		if _, err := x.RenamePack("r/a.zip", "r/b.zip", false); err == nil {
			t.Fatal("RenamePack succeeded, want the shortlists' error")
		}
		lists.full = false
		got, err := x.RenamePack("r/a.zip", "r/b.zip", false)
		if err != nil {
			t.Fatalf("RenamePack again: %v", err)
		}
		want := model.PackRename{Old: "r/a.zip", New: "r/b.zip", Shortlists: 3}
		if got != want {
			t.Errorf("RenamePack again = %+v, want %+v", got, want)
		}
		if l := s.shortlists.lists["old"].Items[0].Locator; l != "r/b.zip!/img/door.png" {
			t.Errorf("item = %q, want it moved", l)
		}
	})
}

func TestRenamePackShortlistTwice(t *testing.T) {
	const oldX, newX = "r/a.zip!/x", "r/b.zip!/x"
	const pending, picked, rejected = model.StatusPending, model.StatusPicked, model.StatusRejected
	cases := []struct {
		name  string
		items []model.ShortlistItem
		want  model.ShortlistStatus
	}{
		{"a_decision_under_the_old_key_beats_pending_under_the_new",
			[]model.ShortlistItem{listed(newX, pending), listed(oldX, picked)}, picked},
		{"a_decision_under_the_new_key_beats_pending_under_the_old",
			[]model.ShortlistItem{listed(oldX, pending), listed(newX, rejected)}, rejected},
		{"of_two_decisions_the_new_key_wins_when_it_comes_first",
			[]model.ShortlistItem{listed(newX, picked), listed(oldX, rejected)}, picked},
		{"of_two_decisions_the_new_key_wins_when_it_comes_last",
			[]model.ShortlistItem{listed(oldX, rejected), listed(newX, picked)}, picked},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := renameSeed()
			other := listed("r/c.zip!/y", pending)
			s.shortlists.lists = map[string]model.Shortlist{
				"l": {CreatedAt: renameAt, Items: append(c.items, other)},
			}
			got, err := s.service().RenamePack("r/a.zip", "r/b.zip", false)
			if err != nil {
				t.Fatalf("RenamePack: %v", err)
			}
			want := []model.ShortlistItem{listed(newX, c.want), other}
			if items := s.shortlists.lists["l"].Items; !reflect.DeepEqual(items, want) {
				t.Errorf("items = %v, want %v", items, want)
			}
			if got.Shortlists != 1 {
				t.Errorf("Shortlists = %d, want 1", got.Shortlists)
			}
		})
	}
}
