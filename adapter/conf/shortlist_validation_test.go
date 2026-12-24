package conf

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
)

// badLocators are strings that are not <pack>!/<path>.
var badLocators = map[string]string{
	"a_bare_id":              "0123456789",
	"a_path_without_a_pack":  "Sprites/door.png",
	"an_empty_pack":          "!/door.png",
	"an_empty_path":          "assets/kenney.zip!/",
	"an_empty_nested_path":   "assets/kenney.zip!/bonus.zip!/",
	"a_bang_without_a_slash": "assets/kenney.zip!door.png",
}

func TestReadShortlistsRefusesMalformedRecords(t *testing.T) {
	const at = `"created_at": "2026-12-24T10:30:00Z"`
	entry := func(fields string) string { return `{"doors": {` + fields + `}}` }
	cases := map[string]struct{ json, want string }{
		"a_null_file":            {`null`, "null"},
		"an_empty_entry":         {entry(``), "created_at"},
		"a_missing_created_at":   {entry(`"closed": false, "items": []`), "created_at"},
		"a_null_created_at":      {entry(`"created_at": null, "closed": false, "items": []`), "created_at"},
		"a_missing_closed":       {entry(at + `, "items": []`), "closed"},
		"a_null_closed":          {entry(at + `, "closed": null, "items": []`), "closed"},
		"missing_items":          {entry(at + `, "closed": false`), "items"},
		"null_items":             {entry(at + `, "closed": false, "items": null`), "items"},
		"a_null_item":            {entry(at + `, "closed": false, "items": [null]`), "locator"},
		"an_item_with_no_fields": {entry(at + `, "closed": false, "items": [{}]`), "locator"},
		"a_missing_locator":      {entry(at + `, "closed": false, "items": [{"status": "pending"}]`), "locator"},
	}
	for name, locator := range badLocators {
		cases[name] = struct{ json, want string }{
			entry(at + `, "closed": false, "items": [{"locator": "` + locator + `", "status": "pending"}]`), locator,
		}
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "shortlists.json")
			if err := os.WriteFile(path, []byte(c.json), 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := ReadShortlists(path)
			if err == nil {
				t.Fatal("ReadShortlists succeeded, want an error")
			}
			for _, w := range []string{path, "fix or delete", c.want} {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("ReadShortlists = %q, want it to say %s", err, w)
				}
			}
		})
	}
}

func TestWriteShortlistsRefusesMalformedRecords(t *testing.T) {
	at := time.Date(2026, 12, 24, 10, 30, 0, 0, time.UTC)
	cases := map[string]struct {
		list model.Shortlist
		want string
	}{
		"a_zero_created_at": {model.Shortlist{}, "created_at"},
	}
	for name, locator := range badLocators {
		cases[name] = struct {
			list model.Shortlist
			want string
		}{model.Shortlist{CreatedAt: at, Items: []model.ShortlistItem{
			{Locator: locator, Status: model.StatusPending},
		}}, locator}
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			path := writtenShortlists(t)
			err := WriteShortlists(path, map[string]model.Shortlist{"doors": c.list})
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("WriteShortlists = %v, want an error naming %s", err, c.want)
			}
			if got := fileText(t, path); got != shortlistsJSON {
				t.Errorf("a refused write changed shortlists.json:\n%s", got)
			}
		})
	}
}

func TestShortlistsWithoutItemsAreReadAsWritten(t *testing.T) {
	path := filepath.Join(t.TempDir(), "shortlists.json")
	l := model.Shortlist{CreatedAt: time.Date(2026, 12, 24, 10, 30, 0, 0, time.UTC)}
	if err := WriteShortlists(path, map[string]model.Shortlist{"empty": l}); err != nil {
		t.Fatalf("WriteShortlists: %v", err)
	}
	if _, err := ReadShortlists(path); err != nil {
		t.Errorf("ReadShortlists: %v", err)
	}
}
