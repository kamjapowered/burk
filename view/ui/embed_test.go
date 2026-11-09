package ui

import (
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

// TestFiles is what burk serve embeds: the page, the bundle and the
// stylesheet, the page loading the other two and holding nothing inline the
// content security policy would block.
func TestFiles(t *testing.T) {
	files := Files()
	for _, name := range []string{"index.html", "app.js", "style.css"} {
		if _, err := fs.Stat(files, name); err != nil {
			t.Errorf("Files() has no %s: %v", name, err)
		}
	}
	b, err := fs.ReadFile(files, "index.html")
	if err != nil {
		t.Fatal(err)
	}
	page := string(b)

	t.Run("index_html_loads_app_js_and_style_css", func(t *testing.T) {
		if !regexp.MustCompile(`<script[^>]*\ssrc="/app\.js"`).MatchString(page) {
			t.Errorf("index.html does not load /app.js with a script src:\n%s", page)
		}
		if !regexp.MustCompile(`<link[^>]*\shref="/style\.css"`).MatchString(page) {
			t.Errorf("index.html does not link /style.css:\n%s", page)
		}
	})

	t.Run("index_html_has_no_inline_script_or_style", func(t *testing.T) {
		for _, tag := range regexp.MustCompile(`(?s)<script[^>]*>(.*?)</script>`).FindAllStringSubmatch(page, -1) {
			if !strings.Contains(tag[0], " src=") || strings.TrimSpace(tag[1]) != "" {
				t.Errorf("index.html has an inline script: %s", tag[0])
			}
		}
		for _, bad := range []string{"<style", " style=", " onload=", " onclick=", "javascript:"} {
			if strings.Contains(page, bad) {
				t.Errorf("index.html holds %q: the content security policy blocks it", bad)
			}
		}
	})
}
