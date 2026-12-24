package text

import (
	"bytes"
	"encoding/json"
	"testing"

	"burk/domain/model"
)

func TestPacksUnreadable(t *testing.T) {
	packs := []model.Pack{{Key: "assets/bad.zip", Name: "bad", Kind: model.PackZip, Size: 12, Error: "zip: not a valid zip file"}}
	t.Run("plain_text_ends_the_line_with_unreadable_and_why", func(t *testing.T) {
		var got bytes.Buffer
		if err := Packs(&got, packs); err != nil {
			t.Fatal(err)
		}
		if want := "assets/bad.zip  bad  zip  12  0  unreadable: zip: not a valid zip file\n"; got.String() != want {
			t.Errorf("Packs wrote %q, want %q", got.String(), want)
		}
	})
	t.Run("json_has_the_error", func(t *testing.T) {
		var got bytes.Buffer
		if err := PacksJSON(&got, packs); err != nil {
			t.Fatal(err)
		}
		var doc struct{ Packs []struct{ Error string } }
		if err := json.Unmarshal(got.Bytes(), &doc); err != nil || len(doc.Packs) != 1 || doc.Packs[0].Error != packs[0].Error {
			t.Errorf("PacksJSON wrote %s (%v), want the pack's error", got.String(), err)
		}
	})
}
