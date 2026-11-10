package ui

import (
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

// TestScreenStyles: every stylesheet under static/css is linked by
// index.html, every one it links is there, and none writes a colour of its
// own or a token: colours are style.css's tokens (TestStyleTokens).
func TestScreenStyles(t *testing.T) {
	files := Files()
	page, err := fs.ReadFile(files, "index.html")
	if err != nil {
		t.Fatal(err)
	}
	linked := map[string]bool{}
	for _, m := range regexp.MustCompile(`<link[^>]*\shref="/(css/[^"]+)"`).FindAllStringSubmatch(string(page), -1) {
		linked[m[1]] = true
	}
	sheets, err := fs.Glob(files, "css/*.css")
	if err != nil {
		t.Fatal(err)
	}
	if len(sheets) == 0 {
		t.Fatal("no stylesheet under static/css")
	}

	t.Run("each_sheet_is_linked_and_each_link_is_a_sheet", func(t *testing.T) {
		for _, name := range sheets {
			if !linked[name] {
				t.Errorf("index.html does not link /%s", name)
			}
			delete(linked, name)
		}
		for name := range linked {
			t.Errorf("index.html links /%s, which static/ does not hold", name)
		}
	})

	t.Run("no_colour_literal_and_no_token_outside_style_css", func(t *testing.T) {
		for _, name := range sheets {
			b, err := fs.ReadFile(files, name)
			if err != nil {
				t.Fatal(err)
			}
			for _, d := range parseCSS(string(b)) {
				if strings.HasPrefix(d.prop, "--") && d.prop != "--notch" {
					t.Errorf("%s: %s { %s } declares a custom property; tokens live in style.css", name, strings.Join(d.in, " "), d.prop)
				}
				if m := colourLiteral.FindString(unquoted(d.value)); m != "" {
					t.Errorf("%s: %s { %s: %s }: %q is a colour literal; use a token", name, strings.Join(d.in, " "), d.prop, d.value, m)
				}
			}
		}
	})
}
