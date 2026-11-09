package conf

import (
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
)

// tagsJSON is the tags.json holding a pack's tags, a nested pack's and an
// asset's: keyed by pack key or locator, each a sorted list of words.
const tagsJSON = `{
  "assets/kenney.zip": [
    "medieval",
    "ui"
  ],
  "assets/kenney.zip!/Extra/bonus.zip": [
    "hud"
  ],
  "assets/kenney.zip!/Sprites/door.png": [
    "cozy"
  ]
}
`

// tags are the words tagsJSON holds.
var tags = map[string][]string{
	"assets/kenney.zip":                   {"medieval", "ui"},
	"assets/kenney.zip!/Extra/bonus.zip":  {"hud"},
	"assets/kenney.zip!/Sprites/door.png": {"cozy"},
}

func TestTags(t *testing.T) {
	t.Run("tags_json_is_keyed_by_pack_key_or_locator_with_a_list_of_words", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "tags.json")
		if err := WriteTags(path, tags); err != nil {
			t.Fatalf("WriteTags: %v", err)
		}
		got, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != tagsJSON {
			t.Errorf("WriteTags wrote\n%s\nwant\n%s", got, tagsJSON)
		}
	})
	t.Run("tags_json_is_read_as_written", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "tags.json")
		if err := os.WriteFile(path, []byte(tagsJSON), 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := ReadTags(path)
		if err != nil {
			t.Fatalf("ReadTags: %v", err)
		}
		if !reflect.DeepEqual(got, tags) {
			t.Errorf("ReadTags = %v, want %v", got, tags)
		}
	})
	t.Run("write_creates_the_folder", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config", "burk", "tags.json")
		if err := WriteTags(path, tags); err != nil {
			t.Fatalf("WriteTags into a missing folder: %v", err)
		}
		got, err := ReadTags(path)
		if err != nil || !reflect.DeepEqual(got, tags) {
			t.Errorf("ReadTags after WriteTags = %v, %v; want %v", got, err, tags)
		}
	})
	t.Run("a_missing_file_is_no_tag", func(t *testing.T) {
		got, err := ReadTags(filepath.Join(t.TempDir(), "tags.json"))
		if err != nil {
			t.Fatalf("ReadTags(missing) = %v, want no error", err)
		}
		if got == nil || len(got) != 0 {
			t.Errorf("ReadTags(missing) = %#v, want an empty map", got)
		}
	})
}

func TestReadTagsStrict(t *testing.T) {
	// each case writes json as tags.json: reading it must fail, naming the
	// file, each of want, and telling to fix or delete it, never to run burk
	// tag, which reads the broken file first.
	cases := []struct {
		name string
		json string
		want []string
	}{
		{"broken_json_says_to_fix_or_delete_the_file", `{"assets/kenney.zip": [`, nil},
		{"a_list_at_the_top_is_an_error", `["ui"]`, nil},
		{"an_object_with_fields_instead_of_a_list_names_the_key",
			`{"assets/kenney.zip": {"tags": ["ui"]}}`, []string{"assets/kenney.zip"}},
		{"a_string_instead_of_a_list_names_the_key",
			`{"assets/kenney.zip": "ui"}`, []string{"assets/kenney.zip"}},
		{"null_instead_of_a_list_names_the_key",
			`{"assets/kenney.zip": null}`, []string{"assets/kenney.zip"}},
		{"a_number_in_the_list_names_the_key",
			`{"assets/kenney.zip": ["ui", 3]}`, []string{"assets/kenney.zip"}},
		{"a_word_with_a_dash_names_the_key_and_the_word",
			`{"assets/kenney.zip": ["sci-fi"]}`, []string{"assets/kenney.zip", `"sci-fi"`}},
		{"an_upper_case_word_names_the_key_and_the_word",
			`{"assets/kenney.zip": ["UI"]}`, []string{"assets/kenney.zip", `"UI"`}},
		{"an_empty_word_names_the_key",
			`{"assets/kenney.zip": [""]}`, []string{"assets/kenney.zip", `""`}},
		{"a_word_with_a_space_names_the_key_and_the_word",
			`{"assets/kenney.zip": ["cozy town"]}`, []string{"assets/kenney.zip", `"cozy town"`}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "tags.json")
			if err := os.WriteFile(path, []byte(c.json), 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := ReadTags(path)
			if err == nil {
				t.Fatal("ReadTags succeeded, want an error")
			}
			for _, w := range append([]string{path, "fix or delete"}, c.want...) {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("ReadTags = %q, want it to say %s", err, w)
				}
			}
			if strings.Contains(err.Error(), "burk tag") {
				t.Errorf("ReadTags = %q, want no burk tag: it reads this file first", err)
			}
		})
	}
}

func TestTagFileUpdate(t *testing.T) {
	t.Run("concurrent_updates_of_one_key_all_end_up_in_the_file", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "burk", "tags.json")
		const n = 20
		var wg sync.WaitGroup
		errs := make([]error, n)
		for i := range n {
			wg.Go(func() {
				errs[i] = TagFile(path).Update(func(tags map[string][]string) error {
					key := "assets/kenney.zip"
					tags[key] = append(tags[key], fmt.Sprintf("w%02d", i))
					return nil
				})
			})
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Errorf("Update %d: %v", i, err)
			}
		}
		got, err := ReadTags(path)
		if err != nil {
			t.Fatal(err)
		}
		if words := got["assets/kenney.zip"]; len(words) != n {
			t.Errorf("tags.json holds %d words after %d concurrent updates, want %d: %v", len(words), n, n, words)
		}
	})
	t.Run("a_failed_change_writes_nothing", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "tags.json")
		if err := WriteTags(path, tags); err != nil {
			t.Fatal(err)
		}
		err := TagFile(path).Update(func(tags map[string][]string) error {
			tags["assets/other.zip"] = []string{"ui"}
			return fmt.Errorf("refused")
		})
		if err == nil {
			t.Fatal("Update with a failing change succeeded, want its error")
		}
		got, err := os.ReadFile(path)
		if err != nil || string(got) != tagsJSON {
			t.Errorf("tags.json after a failed change holds\n%s\nwant\n%s", got, tagsJSON)
		}
	})
	t.Run("update_reads_what_is_there_first", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "tags.json")
		if err := WriteTags(path, tags); err != nil {
			t.Fatal(err)
		}
		var seen map[string][]string
		err := TagFile(path).Update(func(tags map[string][]string) error {
			seen = maps.Clone(tags)
			return nil
		})
		if err != nil {
			t.Fatalf("Update: %v", err)
		}
		if !reflect.DeepEqual(seen, tags) {
			t.Errorf("Update's change saw %v, want %v", seen, tags)
		}
	})
}
