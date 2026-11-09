package http_test

import (
	"reflect"
	"testing"

	"burk/adapter/conf"
	httpview "burk/view/http"
)

// TestPackTags: an asset's answer says which of its tags a pack around it
// holds, so the page draws them without a remove; the asset's own are not
// among them, and tags stays every tag, as burk info shows them.
func TestPackTags(t *testing.T) {
	door := idOf(kenneyKey, "Sprites/door_open.png")
	doorLocator := kenneyKey + "!/Sprites/door_open.png"

	t.Run("a_tag_of_the_pack_is_a_pack_tag_naming_the_pack", func(t *testing.T) {
		s := newServed(t, nil)
		if err := conf.WriteTags(s.tags, map[string][]string{kenneyKey: {"medieval"}, doorLocator: {"ui"}}); err != nil {
			t.Fatal(err)
		}
		a := answeredAsset(t, get(t, s.h, "/api/assets/"+door))
		if !reflect.DeepEqual(a.Tags, []string{"medieval", "ui"}) {
			t.Errorf("tags %q, want [medieval ui]", a.Tags)
		}
		if want := []httpview.PackTag{{Tag: "medieval", Pack: kenneyKey}}; !reflect.DeepEqual(a.PackTags, want) {
			t.Errorf("pack_tags %+v, want %+v", a.PackTags, want)
		}
	})

	t.Run("an_own_tag_is_not_a_pack_tag_and_put_answers_the_same", func(t *testing.T) {
		s := newServed(t, nil)
		if err := conf.WriteTags(s.tags, map[string][]string{kenneyKey: {"medieval"}}); err != nil {
			t.Fatal(err)
		}
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}}))
		if want := []httpview.PackTag{{Tag: "medieval", Pack: kenneyKey}}; !reflect.DeepEqual(a.PackTags, want) {
			t.Errorf("pack_tags %+v, want %+v: ui is the asset's own", a.PackTags, want)
		}
	})

	t.Run("an_asset_without_pack_tags_has_none", func(t *testing.T) {
		s := newServed(t, nil)
		a := answeredAsset(t, editTags(t, s, httpview.TagEdit{ID: door, Words: []string{"ui"}}))
		if len(a.PackTags) != 0 {
			t.Errorf("pack_tags %+v, want none", a.PackTags)
		}
	})
}
