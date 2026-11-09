package conf

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"burk/domain/model"
)

func TestLicenceFileUpdate(t *testing.T) {
	t.Run("concurrent_updates_all_end_up_in_the_file", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "burk", "licences.json")
		const n = 20
		var wg sync.WaitGroup
		errs := make([]error, n)
		for i := range n {
			wg.Add(1)
			go func() {
				defer wg.Done()
				errs[i] = LicenceFile(path).Update(func(l map[string]model.Licence) error {
					l[fmt.Sprintf("assets/pack-%02d.zip", i)] = model.Licence{Label: "CC0"}
					return nil
				})
			}()
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Errorf("Update %d: %v", i, err)
			}
		}
		got, err := ReadLicences(path)
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != n {
			t.Errorf("licences.json holds %d entries after %d concurrent updates, want %d", len(got), n, n)
		}
	})
	t.Run("a_failed_change_writes_nothing", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "licences.json")
		if err := WriteLicences(path, licences); err != nil {
			t.Fatal(err)
		}
		err := LicenceFile(path).Update(func(l map[string]model.Licence) error {
			l["assets/other.zip"] = model.Licence{}
			return fmt.Errorf("refused")
		})
		if err == nil {
			t.Fatal("Update with a failing change succeeded, want its error")
		}
		got, err := os.ReadFile(path)
		if err != nil || string(got) != licencesJSON {
			t.Errorf("licences.json after a failed change holds\n%s\nwant\n%s", got, licencesJSON)
		}
	})
}

func TestReadLicencesStrict(t *testing.T) {
	// each case writes json as licences.json: reading it must fail, naming
	// the file, each of want, and telling to fix or delete it, never to run
	// burk licence, which reads the broken file first.
	cases := []struct {
		name string
		json string
		want []string
	}{
		{"an_unknown_field_is_an_error_naming_the_key_and_the_field",
			`{"assets/kenney.zip": {"file": "License.txt", "lable": "CC0"}}`, []string{"assets/kenney.zip", "lable"}},
		{"a_note_is_an_unknown_field_too",
			`{"assets/sounds": {"none": true, "note": "ask"}}`, []string{"assets/sounds", "note"}},
		{"broken_json_says_to_fix_or_delete_the_file", `{"assets/kenney.zip": `, nil},
		{"an_entry_with_neither_says_to_fix_or_delete_the_file",
			`{"assets/kenney.zip": {"label": "CC0"}}`, []string{"assets/kenney.zip"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "licences.json")
			if err := os.WriteFile(path, []byte(c.json), 0o644); err != nil {
				t.Fatal(err)
			}
			_, err := ReadLicences(path)
			if err == nil {
				t.Fatal("ReadLicences succeeded, want an error")
			}
			for _, w := range append([]string{path, "fix or delete"}, c.want...) {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("ReadLicences = %q, want it to say %s", err, w)
				}
			}
			if strings.Contains(err.Error(), "burk licence") {
				t.Errorf("ReadLicences = %q, want no burk licence: it reads this file first", err)
			}
		})
	}
}
