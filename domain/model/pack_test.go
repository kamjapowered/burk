package model

import (
	"reflect"
	"strings"
	"testing"
)

func TestNewRoots(t *testing.T) {
	cases := []struct {
		name  string
		paths []string
		want  []Root
	}{
		{"a_root_is_named_after_its_folder",
			[]string{"/home/me/piwa/kamjapowered/assets"},
			[]Root{{Name: "assets", Path: "/home/me/piwa/kamjapowered/assets"}}},
		{"a_trailing_slash_is_ignored",
			[]string{"/home/me/assets/"},
			[]Root{{Name: "assets", Path: "/home/me/assets"}}},
		{"two_roots_keep_their_order",
			[]string{"/home/me/zipped", "/home/me/sorted"},
			[]Root{{Name: "zipped", Path: "/home/me/zipped"}, {Name: "sorted", Path: "/home/me/sorted"}}},
		{"no_paths_are_no_roots", nil, nil},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := NewRoots(c.paths)
			if err != nil {
				t.Fatalf("NewRoots(%q): %v", c.paths, err)
			}
			if len(got) == 0 && len(c.want) == 0 {
				return
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("NewRoots(%q) = %+v, want %+v", c.paths, got, c.want)
			}
		})
	}
}

func TestNewRootsRefuses(t *testing.T) {
	cases := []struct {
		name  string
		paths []string
	}{
		{"two_roots_with_the_same_folder_name_are_refused_naming_both",
			[]string{"/home/me/a/assets", "/home/me/b/assets"}},
		{"a_same_name_among_others_is_refused_naming_both",
			[]string{"/home/me/a/assets", "/home/me/sorted", "/home/me/b/assets/"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := NewRoots(c.paths)
			if err == nil {
				t.Fatalf("NewRoots(%q) succeeded, want an error", c.paths)
			}
			for _, want := range []string{"/home/me/a/assets", "/home/me/b/assets"} {
				if !strings.Contains(err.Error(), want) {
					t.Errorf("NewRoots(%q) = %q, want it to name %s", c.paths, err, want)
				}
			}
			if strings.Contains(err.Error(), "todo") {
				t.Errorf("NewRoots(%q) = %q, want the reason, not a stub", c.paths, err)
			}
		})
	}
}
