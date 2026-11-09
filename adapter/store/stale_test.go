package store_test

import (
	"errors"
	"testing"

	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/port"
)

// TestStaleCursor: a write that changes assets or their search terms moves
// every rank, so a cursor from before it is model.ErrStaleCursor, never a
// page that skips or repeats hits.
func TestStaleCursor(t *testing.T) {
	doorsPack := model.Pack{Key: "assets/doors.zip", Name: "doors", Kind: model.PackZip, Path: "doors.zip", Size: 1}
	cases := []struct {
		name  string
		write func(t *testing.T, s *store.Store) error
	}{
		{"a_pack_written_since_makes_it_stale", func(t *testing.T, s *store.Store) error {
			return s.ReplacePack(doorsPack, []model.Asset{asset(doorsPack, "Cells/cell_new.png", model.KindImage, 1, 1)})
		}},
		{"a_pack_removed_since_makes_it_stale", func(t *testing.T, s *store.Store) error {
			return s.RemovePacks([]string{sidesPack.Key})
		}},
		{"a_pack_retagged_since_makes_it_stale", func(t *testing.T, s *store.Store) error {
			return s.Retag(port.PackTags{Key: tilesPack.Key, Fingerprint: "f1", Pack: []string{"walls"}})
		}},
		{"a_rebuilt_index_makes_it_stale", func(t *testing.T, s *store.Store) error {
			if err := s.Clear(); err != nil {
				return err
			}
			return s.ReplacePack(tilesPack, []model.Asset{asset(tilesPack, "Cells/cell_00.png", model.KindImage, 1, 1)})
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := pagedStore(t)
			q := cellQuery("", "", 10)
			first, err := s.Search(q)
			if err != nil || first.Next == "" {
				t.Fatalf("first page: next %q, %v, want a next", first.Next, err)
			}
			if err := c.write(t, s); err != nil {
				t.Fatalf("the write: %v", err)
			}
			q.After = first.Next
			page, err := s.Search(q)
			if !errors.Is(err, model.ErrStaleCursor) {
				t.Errorf("the page after, since the write: %d hits, next %q, error %v, want model.ErrStaleCursor", len(page.Hits), page.Next, err)
			}
		})
	}

	t.Run("no_write_since_keeps_it_good", func(t *testing.T) {
		s := pagedStore(t)
		q := cellQuery("", "", 10)
		first, err := s.Search(q)
		if err != nil {
			t.Fatal(err)
		}
		if err := s.RemovePacks(nil); err != nil {
			t.Fatal(err)
		}
		q.After = first.Next
		if page, err := s.Search(q); err != nil || len(page.Hits) != 10 {
			t.Errorf("the page after, nothing written: %d hits, %v, want 10 and no error", len(page.Hits), err)
		}
	})

	t.Run("a_new_first_page_after_a_write_pages_on", func(t *testing.T) {
		s := pagedStore(t)
		if err := s.RemovePacks([]string{sidesPack.Key}); err != nil {
			t.Fatal(err)
		}
		q := cellQuery("", "", 10)
		first, err := s.Search(q)
		if err != nil {
			t.Fatal(err)
		}
		q.After = first.Next
		if page, err := s.Search(q); err != nil || len(page.Hits) != 10 {
			t.Errorf("the page after a fresh first page: %d hits, %v, want 10", len(page.Hits), err)
		}
	})
}
