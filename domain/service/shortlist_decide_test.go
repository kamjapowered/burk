package service_test

import (
	"reflect"
	"testing"

	"burk/domain/model"
)

func TestDecideShortlist(t *testing.T) {
	t.Run("pick_reject_and_reset_set_the_statuses_and_keep_the_order", func(t *testing.T) {
		x, mem := seeded()
		err := x.DecideShortlist("doors", model.Decisions{
			Pick: []string{slDoor.ID}, Reject: []string{slClick.ID}, Reset: []string{slRain.ID},
		})
		if err != nil {
			t.Fatalf("DecideShortlist: %v", err)
		}
		want := []model.ShortlistItem{
			item(slDoor, model.StatusPicked), item(slClick, model.StatusRejected), item(slRain, model.StatusPending),
		}
		if got := mem.lists["doors"].Items; !reflect.DeepEqual(got, want) || mem.writes != 1 {
			t.Errorf("items %+v after %d writes, want %+v after 1", got, mem.writes, want)
		}
	})
	t.Run("an_item_missing_from_the_index_can_be_decided", func(t *testing.T) {
		x, mem := seeded()
		if err := x.DecideShortlist("doors", model.Decisions{Pick: []string{slRain.ID}}); err != nil {
			t.Fatalf("DecideShortlist: %v", err)
		}
		if got := mem.lists["doors"].Items[2]; got != item(slRain, model.StatusPicked) {
			t.Errorf("item %+v, want it picked", got)
		}
	})
	d, c := slDoor.ID, slClick.ID
	cases := []struct {
		name, list string
		d          model.Decisions
		want       []string
	}{
		{"an_unknown_shortlist_is_refused", "dragons", model.Decisions{Pick: []string{d}},
			[]string{"dragons", "burk shortlist list"}},
		{"a_closed_shortlist_is_refused", "old", model.Decisions{Reject: []string{d}},
			[]string{"old", "closed", "burk shortlist"}},
		{"an_unknown_item_refuses_the_whole_update", "doors", model.Decisions{Pick: []string{d, "nosuchid00"}},
			[]string{"nosuchid00", "burk shortlist show doors"}},
		{"an_empty_update_is_refused", "doors", model.Decisions{}, []string{"--pick"}},
		{"an_id_both_picked_and_rejected_is_refused", "doors",
			model.Decisions{Pick: []string{d}, Reject: []string{d}}, []string{d}},
		{"an_id_both_picked_and_reset_is_refused", "doors",
			model.Decisions{Pick: []string{d}, Reset: []string{d}}, []string{d}},
		{"an_id_both_rejected_and_reset_is_refused", "doors",
			model.Decisions{Pick: []string{d}, Reject: []string{c}, Reset: []string{c}}, []string{c}},
	}
	for _, k := range cases {
		t.Run(k.name, func(t *testing.T) {
			x, mem := seeded()
			before := mem.copy()
			refused(t, x.DecideShortlist(k.list, k.d), mem, before, k.want...)
		})
	}
}

func TestCloseShortlist(t *testing.T) {
	t.Run("close_marks_it_closed_keeps_its_items_and_blocks_decisions", func(t *testing.T) {
		x, mem := seeded()
		want := mem.copy()["doors"]
		want.Closed = true
		if err := x.CloseShortlist("doors"); err != nil {
			t.Fatalf("CloseShortlist: %v", err)
		}
		if got := mem.lists["doors"]; !reflect.DeepEqual(got, want) {
			t.Errorf("stored %+v, want %+v", got, want)
		}
		if err := x.DecideShortlist("doors", model.Decisions{Pick: []string{slDoor.ID}}); err == nil {
			t.Error("deciding a closed shortlist succeeded")
		}
	})
	t.Run("an_unknown_shortlist_is_refused", func(t *testing.T) {
		x, mem := seeded()
		before := mem.copy()
		refused(t, x.CloseShortlist("dragons"), mem, before, "dragons", "burk shortlist list")
	})
}
