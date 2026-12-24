package text

import (
	"bytes"
	"testing"
	"time"

	"burk/domain/model"
)

var sampleShortlists = []model.ShortlistSummary{
	{Name: "doors", Note: "for the dungeon", CreatedAt: time.Date(2026, 12, 24, 10, 30, 0, 0, time.UTC),
		Picked: 2, Rejected: 1, Pending: 3},
	{Name: "old-rain", CreatedAt: time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC), Closed: true, Picked: 1},
}

func sampleEntry(a model.Asset, s model.ShortlistStatus, found bool) model.ShortlistEntry {
	e := model.ShortlistEntry{ShortlistItem: model.ShortlistItem{Locator: a.Locator, Status: s}, ID: a.ID}
	if found {
		e.Asset = &a
	}
	return e
}

var sampleShortlist = model.ShortlistDetail{
	Name: "doors", Note: "for the dungeon", CreatedAt: sampleShortlists[0].CreatedAt,
	Entries: []model.ShortlistEntry{
		sampleEntry(sampleImage, model.StatusPicked, true),
		sampleEntry(sampleSound, model.StatusPending, true),
		sampleEntry(sampleModel, model.StatusRejected, false),
	},
}

func TestShortlistText(t *testing.T) {
	closed := model.ShortlistDetail{
		Name: "old-rain", CreatedAt: sampleShortlists[1].CreatedAt, Closed: true,
		Entries: []model.ShortlistEntry{sampleEntry(sampleSound, model.StatusPicked, true)},
	}
	cases := []struct {
		name, file string
		write      func(*bytes.Buffer) error
	}{
		{"list_is_one_line_per_shortlist_with_state_counts_and_note", "shortlist_list.txt",
			func(b *bytes.Buffer) error { return Shortlists(b, sampleShortlists) }},
		{"list_json_holds_the_note_time_closed_flag_and_counts", "shortlist_list.json",
			func(b *bytes.Buffer) error { return ShortlistsJSON(b, sampleShortlists) }},
		{"an_empty_list_in_json_is_an_empty_array", "shortlist_list_empty.json",
			func(b *bytes.Buffer) error { return ShortlistsJSON(b, nil) }},
		{"show_is_the_facts_then_one_line_per_item_saying_which_are_missing", "shortlist_show.txt",
			func(b *bytes.Buffer) error { return ShortlistDetail(b, sampleShortlist) }},
		{"show_of_a_closed_shortlist_says_so_and_leaves_out_an_empty_note", "shortlist_show_closed.txt",
			func(b *bytes.Buffer) error { return ShortlistDetail(b, closed) }},
		{"show_json_holds_the_items_with_their_assets_or_missing", "shortlist_show.json",
			func(b *bytes.Buffer) error { return ShortlistDetailJSON(b, sampleShortlist) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var b bytes.Buffer
			if err := c.write(&b); err != nil {
				t.Fatal(err)
			}
			golden(t, c.file, b.Bytes())
		})
	}
	t.Run("an_empty_list_prints_nothing", func(t *testing.T) {
		var b bytes.Buffer
		if err := Shortlists(&b, nil); err != nil || b.Len() != 0 {
			t.Errorf("Shortlists(none) = %v, printed %q", err, b.String())
		}
	})
}
