package cmd

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"

	"burk/domain/model"
	"burk/testkit"
)

func shortlistsPath(home string) string {
	return filepath.Join(home, ".config", "burk", "shortlists.json")
}

// shortlistsFile returns shortlists.json under the temp home, "" when there
// is none.
func shortlistsFile(t *testing.T, home string) string {
	t.Helper()
	data, err := os.ReadFile(shortlistsPath(home))
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	return string(data)
}

// shortlist runs burk shortlist with args and fails t when it fails.
func shortlist(t *testing.T, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append([]string{"shortlist"}, args...)...)
	if err != nil {
		t.Fatalf("burk shortlist %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

type shownItem struct {
	ID      string `json:"id"`
	Status  string `json:"status"`
	Locator string `json:"locator"`
	Missing bool   `json:"missing"`
}

// shown is the items of burk shortlist show --json.
func shown(t *testing.T, root, name string) []shownItem {
	t.Helper()
	out := shortlist(t, "show", name, "--json", "--root", root)
	var doc struct {
		Shortlist struct {
			Items []shownItem `json:"items"`
		} `json:"shortlist"`
	}
	if err := json.Unmarshal([]byte(out), &doc); err != nil {
		t.Fatalf("show --json printed %q: %v", out, err)
	}
	return doc.Shortlist.Items
}

func shownAs(id, locator, status string) shownItem {
	return shownItem{ID: id, Status: status, Locator: locator}
}

var (
	doorLoc  = licKenney + "!/Sprites/door.png"
	clickLoc = licBonus + "!/click.ogg"
	rainLoc  = licSounds + "!/rain.wav"
)

func TestShortlist(t *testing.T) {
	t.Run("create_stores_locators_never_ids_in_the_config_folder", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		out := shortlist(t, "create", "doors", doorID, clickID, doorID, "--note", "for the dungeon", "--root", root)
		if !strings.Contains(out, "doors") {
			t.Errorf("create printed %q, want it to name the shortlist", out)
		}
		got := shortlistsFile(t, home)
		want := regexp.MustCompile(`^\{
  "doors": \{
    "note": "for the dungeon",
    "created_at": "\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ",
    "closed": false,
    "items": \[
      \{
        "locator": "assets/kenney\.zip!/Sprites/door\.png",
        "status": "pending"
      \},
      \{
        "locator": "assets/kenney\.zip!/Extra/bonus\.zip!/click\.ogg",
        "status": "pending"
      \}
    \]
  \}
\}
$`)
		if !want.MatchString(got) {
			t.Errorf("shortlists.json holds\n%s", got)
		}
	})
	t.Run("shortlists_json_honours_xdg_config_home", func(t *testing.T) {
		home := isolate(t)
		xdg := filepath.Join(home, "xdg")
		t.Setenv("XDG_CONFIG_HOME", xdg)
		root := writeLicenceRoot(t, home)
		shortlist(t, "create", "doors", doorID, "--root", root)
		if _, err := os.Stat(filepath.Join(xdg, "burk", "shortlists.json")); err != nil {
			t.Errorf("no shortlists.json under $XDG_CONFIG_HOME/burk: %v", err)
		}
		if shortlistsFile(t, home) != "" {
			t.Error("shortlists.json written under ~/.config too")
		}
	})
	t.Run("list_show_decide_and_close_go_through_a_whole_audition", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		shortlist(t, "create", "weather", rainID, "--root", root)
		shortlist(t, "create", "doors", doorID, clickID, rainID, "--note", "for the dungeon", "--root", root)
		// list, decide and close need no index, so no config and no --root.
		cmdGolden(t, "shortlist_list.txt", shortlist(t, "list"))
		out := shortlist(t, "decide", "doors", "--pick", doorID, "--reject", clickID, "--reject", rainID)
		if !strings.Contains(out, "doors") {
			t.Errorf("decide printed %q, want it to name the shortlist", out)
		}
		shortlist(t, "decide", "doors", "--reset", rainID)
		want := []shownItem{
			shownAs(doorID, doorLoc, "picked"), shownAs(clickID, clickLoc, "rejected"), shownAs(rainID, rainLoc, "pending"),
		}
		if got := shown(t, root, "doors"); !reflect.DeepEqual(got, want) {
			t.Errorf("show --json items %+v, want %+v", got, want)
		}
		if out := shortlist(t, "close", "doors"); !strings.Contains(out, "doors") {
			t.Errorf("close printed %q, want it to name the shortlist", out)
		}
		cmdGolden(t, "shortlist_list_after.txt", shortlist(t, "list"))
		cmdGolden(t, "shortlist_list_all.txt", shortlist(t, "list", "--all"))
		if got := shown(t, root, "doors"); !reflect.DeepEqual(got, want) {
			t.Errorf("a closed shortlist shows %+v, want %+v", got, want)
		}
		text := shortlist(t, "show", "doors", "--root", root)
		for _, line := range []string{
			"name  doors\n", "note  for the dungeon\n", "closed  yes\n",
			doorID + "  picked  image  -  " + doorLoc + "\n",
			clickID + "  rejected  audio  -  " + clickLoc + "\n",
		} {
			if !strings.Contains(text, line) {
				t.Errorf("show printed\n%s\nwant the line %q", text, line)
			}
		}
	})
	t.Run("list_json_holds_the_counts_and_all_adds_the_closed", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		shortlist(t, "create", "doors", doorID, clickID, "--root", root)
		shortlist(t, "decide", "doors", "--pick", doorID)
		shortlist(t, "close", "doors")
		for _, c := range []struct {
			args []string
			want int
		}{{[]string{"list", "--json"}, 0}, {[]string{"list", "--all", "--json"}, 1}} {
			out := shortlist(t, c.args...)
			var doc struct {
				Shortlists []struct {
					Name            string
					Closed          bool
					Picked, Pending int
				}
			}
			if err := json.Unmarshal([]byte(out), &doc); err != nil {
				t.Fatalf("%v printed %q: %v", c.args, out, err)
			}
			if doc.Shortlists == nil || len(doc.Shortlists) != c.want {
				t.Fatalf("%v printed %s, want %d shortlists", c.args, out, c.want)
			}
			if c.want == 1 {
				if s := doc.Shortlists[0]; s.Name != "doors" || !s.Closed || s.Picked != 1 || s.Pending != 1 {
					t.Errorf("%v printed %s", c.args, out)
				}
			}
		}
	})
	t.Run("create_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		shortlist(t, "create", "one", doorID, "--root", root)
		testkit.WriteFiles(t, filepath.Join(root, "sounds"), testkit.File{Path: "thunder.wav", Data: []byte("RIFF thunder")})
		shortlist(t, "create", "two", model.AssetID(licSounds+"!/thunder.wav"), "--root", root)
		if got := shortlistsFile(t, home); !strings.Contains(got, `"assets/sounds!/thunder.wav"`) {
			t.Errorf("shortlists.json holds\n%s\nwant thunder.wav", got)
		}
	})
	t.Run("an_asset_gone_from_the_index_is_shown_as_missing", func(t *testing.T) {
		home := isolate(t)
		root := writeLicenceRoot(t, home)
		shortlist(t, "create", "weather", rainID, "--root", root)
		// moved out of the root: the next refresh no longer lists it.
		if err := os.Rename(filepath.Join(root, "sounds", "rain.wav"), filepath.Join(home, "rain.wav")); err != nil {
			t.Fatal(err)
		}
		want := []shownItem{{ID: rainID, Status: "pending", Locator: rainLoc, Missing: true}}
		if got := shown(t, root, "weather"); !reflect.DeepEqual(got, want) {
			t.Errorf("show --json items %+v, want %+v", got, want)
		}
		text := shortlist(t, "show", "weather", "--root", root)
		if line := rainID + "  pending  missing  -  " + rainLoc + "\n"; !strings.Contains(text, line) {
			t.Errorf("show printed\n%s\nwant the line %q", text, line)
		}
	})
}
