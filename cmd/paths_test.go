package cmd

import (
	"path/filepath"
	"testing"
)

func TestExpandHome(t *testing.T) {
	const home = "/home/me"
	cases := []struct {
		name string
		path string
		want string
	}{
		{"tilde_alone_is_home", "~", "/home/me"},
		{"tilde_slash_is_under_home", "~/piwa/kamjapowered/assets", "/home/me/piwa/kamjapowered/assets"},
		{"an_absolute_path_is_kept", "/srv/packs", "/srv/packs"},
		{"a_tilde_inside_a_path_is_kept", "/srv/~/packs", "/srv/~/packs"},
		{"another_users_tilde_is_kept", "~bob/packs", "~bob/packs"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := expandHome(c.path, home); got != c.want {
				t.Errorf("expandHome(%q, %q) = %q, want %q", c.path, home, got, c.want)
			}
		})
	}
}

// TestPaths: burk's own files are where XDG says, on every OS: config under
// $XDG_CONFIG_HOME/burk (~/.config/burk), cache under $XDG_CACHE_HOME/burk
// (~/.cache/burk).
func TestPaths(t *testing.T) {
	files := []struct {
		name string
		path func() (string, error)
		env  string // the XDG variable that moves it
		def  string // its folder under home when env is unset
		file string // under <folder>/burk
	}{
		{"config_json", configFile, "XDG_CONFIG_HOME", ".config", "config.json"},
		{"licences_json", licencesJSONPath, "XDG_CONFIG_HOME", ".config", "licences.json"},
		{"tags_json", tagsJSONPath, "XDG_CONFIG_HOME", ".config", "tags.json"},
		{"index_db", func() (string, error) { return indexFile("/srv/packs") }, "XDG_CACHE_HOME", ".cache", "index-*.db"},
		{"thumbs", thumbsDir, "XDG_CACHE_HOME", ".cache", "thumbs"},
	}
	for _, f := range files {
		for _, set := range []bool{true, false} {
			name := f.name + "_is_under_home_when_" + f.env + "_is_unset"
			if set {
				name = f.name + "_is_under_" + f.env + "_when_set"
			}
			t.Run(name, func(t *testing.T) {
				home, xdg := t.TempDir(), t.TempDir()
				t.Setenv("HOME", home)
				t.Setenv("XDG_CONFIG_HOME", "")
				t.Setenv("XDG_CACHE_HOME", "")
				want := filepath.Join(home, f.def, "burk", f.file)
				if set {
					t.Setenv(f.env, xdg)
					want = filepath.Join(xdg, "burk", f.file)
				}
				got, err := f.path()
				if err != nil {
					t.Fatalf("%s: %v", f.name, err)
				}
				// the index is named for its roots, so its name is a pattern.
				if ok, err := filepath.Match(want, got); err != nil || !ok {
					t.Errorf("%s = %q, want %q", f.name, got, want)
				}
			})
		}
	}
}
