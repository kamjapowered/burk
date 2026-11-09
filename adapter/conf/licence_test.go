package conf

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"burk/domain/model"
)

// licencesJSON is the licences.json holding a confirmed file with a label, a
// confirmed file without one, and a pack confirmed to have none.
const licencesJSON = `{
  "assets/kenney.zip": {
    "file": "License.txt",
    "label": "CC0"
  },
  "assets/kenney.zip!/Extra/bonus.zip": {
    "file": "Docs/terms.pdf"
  },
  "assets/sounds": {
    "none": true,
    "label": "itch.io personal + commercial"
  }
}
`

// licences are the confirmations licencesJSON holds.
var licences = map[string]model.Licence{
	"assets/kenney.zip":                  {File: "License.txt", Label: "CC0"},
	"assets/kenney.zip!/Extra/bonus.zip": {File: "Docs/terms.pdf"},
	"assets/sounds":                      {Label: "itch.io personal + commercial"},
}

func TestLicences(t *testing.T) {
	t.Run("licences_json_is_keyed_by_pack_key_with_the_file_or_none_and_a_label", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "licences.json")
		if err := WriteLicences(path, licences); err != nil {
			t.Fatalf("WriteLicences: %v", err)
		}
		got, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if string(got) != licencesJSON {
			t.Errorf("WriteLicences wrote\n%s\nwant\n%s", got, licencesJSON)
		}
	})
	t.Run("licences_json_is_read_as_written", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "licences.json")
		if err := os.WriteFile(path, []byte(licencesJSON), 0o644); err != nil {
			t.Fatal(err)
		}
		got, err := ReadLicences(path)
		if err != nil {
			t.Fatalf("ReadLicences: %v", err)
		}
		if !reflect.DeepEqual(got, licences) {
			t.Errorf("ReadLicences = %+v, want %+v", got, licences)
		}
	})
	t.Run("write_creates_the_folder", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "config", "burk", "licences.json")
		if err := WriteLicences(path, licences); err != nil {
			t.Fatalf("WriteLicences into a missing folder: %v", err)
		}
		got, err := ReadLicences(path)
		if err != nil || !reflect.DeepEqual(got, licences) {
			t.Errorf("ReadLicences after WriteLicences = %+v, %v; want %+v", got, err, licences)
		}
	})
	t.Run("a_missing_file_is_no_confirmation", func(t *testing.T) {
		got, err := ReadLicences(filepath.Join(t.TempDir(), "licences.json"))
		if err != nil {
			t.Fatalf("ReadLicences(missing) = %v, want no error", err)
		}
		if len(got) != 0 {
			t.Errorf("ReadLicences(missing) = %+v, want no confirmation", got)
		}
	})
}

func TestReadLicencesFails(t *testing.T) {
	// each case writes json as licences.json: reading it must fail, naming
	// the file and each of want.
	cases := []struct {
		name string
		json string
		want []string
	}{
		{"broken_json_is_an_error_naming_the_path", `{"assets/kenney.zip": {`, nil},
		{"an_entry_with_neither_file_nor_none_is_an_error_naming_its_key",
			`{"assets/kenney.zip": {"label": "CC0"}}`, []string{"assets/kenney.zip"}},
		{"an_entry_with_both_file_and_none_is_an_error_naming_its_key",
			`{"assets/kenney.zip": {"file": "License.txt", "none": true}}`, []string{"assets/kenney.zip"}},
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
			for _, w := range append([]string{path}, c.want...) {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("ReadLicences = %q, want it to name %s", err, w)
				}
			}
		})
	}
}
