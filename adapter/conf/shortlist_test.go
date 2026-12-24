package conf

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
)

const shortlistsJSON = `{
  "doors": {
    "note": "for the dungeon",
    "created_at": "2026-12-24T10:30:00Z",
    "closed": false,
    "items": [
      {
        "locator": "assets/kenney.zip!/Sprites/door.png",
        "status": "picked"
      },
      {
        "locator": "assets/kenney.zip!/Extra/bonus.zip!/click.ogg",
        "status": "rejected"
      }
    ]
  },
  "rain": {
    "note": "weather",
    "created_at": "2026-12-25T00:00:01Z",
    "closed": true,
    "items": [
      {
        "locator": "assets/sounds!/rain.wav",
        "status": "pending"
      }
    ]
  }
}
`

var shortlists = map[string]model.Shortlist{
	"doors": {
		Note: "for the dungeon", CreatedAt: time.Date(2026, 12, 24, 10, 30, 0, 0, time.UTC),
		Items: []model.ShortlistItem{
			{Locator: "assets/kenney.zip!/Sprites/door.png", Status: model.StatusPicked},
			{Locator: "assets/kenney.zip!/Extra/bonus.zip!/click.ogg", Status: model.StatusRejected},
		},
	},
	"rain": {
		Note: "weather", CreatedAt: time.Date(2026, 12, 25, 0, 0, 1, 0, time.UTC), Closed: true,
		Items: []model.ShortlistItem{{Locator: "assets/sounds!/rain.wav", Status: model.StatusPending}},
	},
}

// writtenShortlists writes shortlists into a new folder and returns the path.
func writtenShortlists(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "shortlists.json")
	if err := WriteShortlists(path, shortlists); err != nil {
		t.Fatalf("WriteShortlists: %v", err)
	}
	return path
}

func fileText(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestShortlists(t *testing.T) {
	t.Run("shortlists_json_is_keyed_by_name_and_stores_locators_and_statuses", func(t *testing.T) {
		if got := fileText(t, writtenShortlists(t)); got != shortlistsJSON {
			t.Errorf("WriteShortlists wrote\n%s\nwant\n%s", got, shortlistsJSON)
		}
	})
	t.Run("shortlists_json_is_read_as_written", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "shortlists.json")
		if err := os.WriteFile(path, []byte(shortlistsJSON), 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := ReadShortlists(path)
		if err != nil {
			t.Fatalf("ReadShortlists: %v", err)
		}
		if !reflect.DeepEqual(got, shortlists) {
			t.Errorf("ReadShortlists = %+v, want %+v", got, shortlists)
		}
	})
	t.Run("created_at_is_written_in_utc", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "shortlists.json")
		l := shortlists["rain"]
		l.CreatedAt = l.CreatedAt.In(time.FixedZone("cet", 3600))
		if err := WriteShortlists(path, map[string]model.Shortlist{"rain": l}); err != nil {
			t.Fatalf("WriteShortlists: %v", err)
		}
		if got := fileText(t, path); !strings.Contains(got, `"created_at": "2026-12-25T00:00:01Z"`) {
			t.Errorf("shortlists.json holds\n%s\nwant created_at in utc", got)
		}
	})
	t.Run("a_missing_file_is_no_shortlist", func(t *testing.T) {
		got, err := ReadShortlists(filepath.Join(t.TempDir(), "shortlists.json"))
		if err != nil || got == nil || len(got) != 0 {
			t.Errorf("ReadShortlists(missing) = %#v, %v; want an empty map", got, err)
		}
	})
	t.Run("write_creates_the_folder", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config", "burk", "shortlists.json")
		if err := WriteShortlists(path, shortlists); err != nil {
			t.Fatalf("WriteShortlists into a missing folder: %v", err)
		}
		if got := fileText(t, path); got != shortlistsJSON {
			t.Errorf("shortlists.json holds\n%s", got)
		}
	})
	t.Run("write_replaces_the_file_instead_of_rewriting_it_and_leaves_no_temp", func(t *testing.T) {
		path := writtenShortlists(t)
		old := filepath.Join(t.TempDir(), "old")
		if err := os.Link(path, old); err != nil {
			t.Fatal(err)
		}
		if err := WriteShortlists(path, map[string]model.Shortlist{}); err != nil {
			t.Fatalf("WriteShortlists: %v", err)
		}
		if got := fileText(t, old); got != shortlistsJSON {
			t.Errorf("the old file was written in place:\n%s", got)
		}
		if got := fileText(t, path); got != "{}\n" {
			t.Errorf("shortlists.json holds %q, want {}", got)
		}
		entries, err := os.ReadDir(filepath.Dir(path))
		if err != nil || len(entries) != 1 {
			t.Errorf("the folder holds %v, %v; want shortlists.json alone", entries, err)
		}
	})
	t.Run("an_invalid_name_or_status_is_not_written", func(t *testing.T) {
		bad := map[string]map[string]model.Shortlist{
			`"Bad Name"`: {"Bad Name": shortlists["rain"]},
			"maybe":      {"rain": {Items: []model.ShortlistItem{{Locator: "a!/b", Status: "maybe"}}}},
		}
		for want, lists := range bad {
			path := writtenShortlists(t)
			err := WriteShortlists(path, lists)
			if err == nil || !strings.Contains(err.Error(), want) {
				t.Errorf("WriteShortlists = %v, want an error naming %s", err, want)
			}
			if got := fileText(t, path); got != shortlistsJSON {
				t.Errorf("a refused write changed shortlists.json:\n%s", got)
			}
		}
	})
}

func TestReadShortlistsStrict(t *testing.T) {
	entry := func(items string) string {
		return `{"doors": {"created_at": "2026-12-24T10:30:00Z", "closed": false, "items": [` + items + `]}}`
	}
	cases := []struct {
		name string
		json string
		want []string
	}{
		{"broken_json_says_to_fix_or_delete_the_file", `{"doors": {`, nil},
		{"a_list_at_the_top_is_an_error", `["doors"]`, nil},
		{"a_null_shortlist_names_it", `{"doors": null}`, []string{"doors"}},
		{"an_unknown_field_of_a_shortlist_names_it_and_the_field",
			`{"doors": {"nots": "x", "items": []}}`, []string{"doors", "nots"}},
		{"an_unknown_field_of_an_item_names_the_field",
			entry(`{"locator": "a!/b", "status": "pending", "id": "x"}`), []string{"doors", `"id"`}},
		{"an_unknown_status_is_named", entry(`{"locator": "a!/b", "status": "maybe"}`), []string{"doors", "maybe"}},
		{"a_missing_status_is_an_error", entry(`{"locator": "a!/b"}`), []string{"doors", "status"}},
		{"an_empty_locator_is_an_error", entry(`{"locator": "", "status": "pending"}`), []string{"doors", "locator"}},
		{"an_invalid_name_is_named", `{"Doors": {"items": []}}`, []string{`"Doors"`}},
		{"a_created_at_that_is_no_time_names_the_shortlist",
			`{"doors": {"created_at": "yesterday", "items": []}}`, []string{"doors"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "shortlists.json")
			if err := os.WriteFile(path, []byte(c.json), 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := ReadShortlists(path)
			if err == nil {
				t.Fatal("ReadShortlists succeeded, want an error")
			}
			for _, w := range append([]string{path, "fix or delete"}, c.want...) {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("ReadShortlists = %q, want it to say %s", err, w)
				}
			}
		})
	}
}
