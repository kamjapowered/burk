package service_test

import (
	"maps"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
)

var (
	slDoor  = model.NewAsset("assets/kenney.zip", "Sprites/door.png", 3)
	slClick = model.NewAsset("assets/kenney.zip!/Extra/bonus.zip", "click.ogg", 9)
	slRain  = model.NewAsset("assets/sounds", "rain.wav", 9)
)

// assetIndex answers Asset only: a shortlist needs no more of the index.
type assetIndex struct {
	port.Index
	assets map[string]model.Asset
}

func (x assetIndex) Asset(id string) (model.Asset, bool, error) {
	a, ok := x.assets[id]
	return a, ok, nil
}

// memShortlists keeps shortlists in memory and counts the writes.
type memShortlists struct {
	lists  map[string]model.Shortlist
	writes int
}

func (m *memShortlists) copy() map[string]model.Shortlist {
	out := maps.Clone(m.lists)
	for name, l := range out {
		l.Items = slices.Clone(l.Items)
		out[name] = l
	}
	return out
}

func (m *memShortlists) Read() (map[string]model.Shortlist, error) { return m.copy(), nil }

func (m *memShortlists) Update(change func(map[string]model.Shortlist) error) error {
	lists := m.copy()
	if err := change(lists); err != nil {
		return err
	}
	m.lists, m.writes = lists, m.writes+1
	return nil
}

func shortlistService(assets ...model.Asset) (*service.Index, *memShortlists) {
	byID := map[string]model.Asset{}
	for _, a := range assets {
		byID[a.ID] = a
	}
	mem := &memShortlists{lists: map[string]model.Shortlist{}}
	return service.NewIndex(nil, assetIndex{assets: byID}).WithShortlists(mem), mem
}

func item(a model.Asset, s model.ShortlistStatus) model.ShortlistItem {
	return model.ShortlistItem{Locator: a.Locator, Status: s}
}

// seeded is a service over an open shortlist doors and a closed one, old.
func seeded() (*service.Index, *memShortlists) {
	x, mem := shortlistService(slDoor, slClick)
	at := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	mem.lists["doors"] = model.Shortlist{Note: "n", CreatedAt: at, Items: []model.ShortlistItem{
		item(slDoor, model.StatusPending), item(slClick, model.StatusPending), item(slRain, model.StatusRejected),
	}}
	mem.lists["old"] = model.Shortlist{CreatedAt: at, Closed: true, Items: []model.ShortlistItem{
		item(slDoor, model.StatusPicked),
	}}
	return x, mem
}

// refused fails t unless err says each of want and nothing was written.
func refused(t *testing.T, err error, mem *memShortlists, before map[string]model.Shortlist, want ...string) {
	t.Helper()
	if err == nil {
		t.Fatal("succeeded, want an error")
	}
	for _, w := range want {
		if !strings.Contains(err.Error(), w) {
			t.Errorf("error %q, want it to say %s", err, w)
		}
	}
	if mem.writes != 0 || !reflect.DeepEqual(mem.lists, before) {
		t.Errorf("a refused change wrote %+v", mem.lists)
	}
}

func TestCreateShortlist(t *testing.T) {
	t.Run("create_stores_the_locators_pending_once_each_in_first_seen_order", func(t *testing.T) {
		x, mem := shortlistService(slDoor, slClick, slRain)
		start := time.Now().Add(-time.Second)
		err := x.CreateShortlist("doors", []string{slRain.ID, slDoor.ID, slRain.ID, slClick.ID, slDoor.ID}, "for the dungeon")
		if err != nil {
			t.Fatalf("CreateShortlist: %v", err)
		}
		l := mem.lists["doors"]
		want := []model.ShortlistItem{
			item(slRain, model.StatusPending), item(slDoor, model.StatusPending), item(slClick, model.StatusPending),
		}
		if !reflect.DeepEqual(l.Items, want) || l.Note != "for the dungeon" || l.Closed {
			t.Errorf("stored %+v, want open, its note and items %+v", l, want)
		}
		if l.CreatedAt.Location() != time.UTC || l.CreatedAt.Before(start) || l.CreatedAt.After(time.Now()) {
			t.Errorf("created_at %v, want now in utc", l.CreatedAt)
		}
	})
	cases := []struct {
		name, list string
		ids        []string
		want       []string
	}{
		{"an_unknown_id_is_refused_naming_it", "new", []string{slDoor.ID, "nosuchid00"}, []string{"nosuchid00", "burk search"}},
		{"an_empty_id_is_refused", "new", []string{slDoor.ID, ""}, []string{`""`, "burk search"}},
		{"no_id_is_refused", "new", nil, []string{"burk search"}},
		{"an_invalid_name_is_refused_naming_it", "My List", []string{slDoor.ID}, []string{`"My List"`}},
		{"a_name_already_used_is_refused", "doors", []string{slDoor.ID}, []string{"doors", "burk shortlist"}},
		{"the_name_of_a_closed_shortlist_is_still_used", "old", []string{slDoor.ID}, []string{"old", "burk shortlist"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			x, mem := seeded()
			before := mem.copy()
			refused(t, x.CreateShortlist(c.list, c.ids, ""), mem, before, c.want...)
		})
	}
}

func TestListShortlists(t *testing.T) {
	at := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	doors := model.ShortlistSummary{Name: "doors", Note: "n", CreatedAt: at, Pending: 2, Rejected: 1}
	old := model.ShortlistSummary{Name: "old", CreatedAt: at, Closed: true, Picked: 1}
	ambience := model.ShortlistSummary{Name: "ambience", CreatedAt: at}
	for _, c := range []struct {
		name string
		all  bool
		want []model.ShortlistSummary
	}{
		{"the_open_shortlists_are_listed_by_name_with_their_counts", false, []model.ShortlistSummary{ambience, doors}},
		{"all_lists_the_closed_ones_too", true, []model.ShortlistSummary{ambience, doors, old}},
	} {
		t.Run(c.name, func(t *testing.T) {
			x, mem := seeded()
			mem.lists["ambience"] = model.Shortlist{CreatedAt: at}
			got, err := x.Shortlists(c.all)
			if err != nil || !reflect.DeepEqual(got, c.want) {
				t.Errorf("Shortlists(%v) = %+v, %v; want %+v", c.all, got, err, c.want)
			}
		})
	}
}

func TestShowShortlist(t *testing.T) {
	t.Run("show_gives_the_items_in_order_with_ids_and_assets_missing_ones_without", func(t *testing.T) {
		x, mem := seeded()
		got, err := x.Shortlist("doors")
		if err != nil {
			t.Fatalf("Shortlist: %v", err)
		}
		want := model.ShortlistDetail{Name: "doors", Note: "n", CreatedAt: mem.lists["doors"].CreatedAt, Entries: []model.ShortlistEntry{
			{ShortlistItem: item(slDoor, model.StatusPending), ID: slDoor.ID, Asset: &slDoor},
			{ShortlistItem: item(slClick, model.StatusPending), ID: slClick.ID, Asset: &slClick},
			{ShortlistItem: item(slRain, model.StatusRejected), ID: slRain.ID},
		}}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("Shortlist = %+v, want %+v", got, want)
		}
	})
	t.Run("a_closed_shortlist_is_still_shown", func(t *testing.T) {
		x, _ := seeded()
		got, err := x.Shortlist("old")
		if err != nil || !got.Closed || len(got.Entries) != 1 {
			t.Errorf("Shortlist(old) = %+v, %v; want it, closed", got, err)
		}
	})
	t.Run("an_unknown_shortlist_says_to_run_burk_shortlist_list", func(t *testing.T) {
		x, mem := seeded()
		before := mem.copy()
		_, err := x.Shortlist("dragons")
		refused(t, err, mem, before, "dragons", "burk shortlist list")
	})
}
