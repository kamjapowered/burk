package cmd

import "testing"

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
