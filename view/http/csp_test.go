package http_test

import (
	"slices"
	"strings"
	"testing"
)

// csp is a Content-Security-Policy by directive, each its sources.
type csp map[string][]string

func parseCSP(header string) csp {
	out := csp{}
	for _, d := range strings.Split(header, ";") {
		f := strings.Fields(d)
		if len(f) > 0 {
			out[strings.ToLower(f[0])] = f[1:]
		}
	}
	return out
}

// effective is the sources a fetch of directive d is checked against: d's
// own, else the first of its fallbacks the policy sets, as CSP level 3
// falls back.
func (c csp) effective(d string, fallbacks ...string) []string {
	for _, name := range append([]string{d}, fallbacks...) {
		if s, ok := c[name]; ok {
			return s
		}
	}
	return nil
}

// TestPageCSP: the asset page loads a pack's font through FontFace from
// /raw, plays its sound and shows its image from /raw, and nothing else is
// loosened: no inline script or style, nothing from elsewhere, no frame or
// object (an svg is only ever an <img>).
func TestPageCSP(t *testing.T) {
	s := newServed(t, nil)
	w := get(t, s.h, "/a/"+idOf(kenneyKey, "Fonts/blocky.ttf"))
	header := w.Header().Get("Content-Security-Policy")
	if header == "" {
		t.Fatalf("GET /a/<id>: no Content-Security-Policy")
	}
	p := parseCSP(header)

	self := []struct{ name, directive string }{
		{"fonts_load_from_burk_itself", "font-src"},
		{"sounds_load_from_burk_itself", "media-src"},
		{"images_load_from_burk_itself", "img-src"},
		{"scripts_load_from_burk_itself", "script-src"},
		{"styles_load_from_burk_itself", "style-src"},
		{"fetches_go_to_burk_itself", "connect-src"},
	}
	for _, c := range self {
		t.Run(c.name+"_only", func(t *testing.T) {
			if got := p.effective(c.directive, "default-src"); !slices.Equal(got, []string{"'self'"}) {
				t.Errorf("%s is %q in %q, want only 'self'", c.directive, got, header)
			}
		})
	}

	none := []struct{ name, directive string }{
		{"no_object_or_embed", "object-src"},
		{"no_base", "base-uri"},
		{"no_form_posts", "form-action"},
		{"never_framed", "frame-ancestors"},
	}
	for _, c := range none {
		t.Run(c.name, func(t *testing.T) {
			if got := p[c.directive]; !slices.Equal(got, []string{"'none'"}) {
				t.Errorf("%s is %q in %q, want 'none'", c.directive, got, header)
			}
		})
	}

	t.Run("no_frame_of_anything_an_svg_is_only_ever_an_img", func(t *testing.T) {
		if got := p.effective("frame-src", "child-src", "default-src"); !slices.Equal(got, []string{"'none'"}) {
			t.Errorf("frames are checked against %q in %q, want 'none'", got, header)
		}
	})

	t.Run("nothing_loosened_anywhere", func(t *testing.T) {
		loose := []string{"'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", "'wasm-unsafe-eval'",
			"'strict-dynamic'", "*", "data:", "blob:", "http:", "https:", "filesystem:"}
		for d, sources := range p {
			for _, src := range sources {
				if slices.Contains(loose, strings.ToLower(src)) {
					t.Errorf("%s allows %s in %q", d, src, header)
				}
			}
		}
	})
}
