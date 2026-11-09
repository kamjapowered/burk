package http_test

import (
	"net/http"
	"strings"
	"testing"
)

// TestGuard is decisions/0007: only the browser on this machine is answered,
// and a write is only ever json, so a cross-site form cannot send one.
func TestGuard(t *testing.T) {
	s := newServed(t, nil)
	search := "/api/search?q=door"

	t.Run("a_loopback_host_is_answered", func(t *testing.T) {
		for _, host := range []string{"127.0.0.1:8095", "localhost:8095", "127.0.0.1", "localhost"} {
			if w := get(t, s.h, search, "Host", host); w.Code != http.StatusOK {
				t.Errorf("Host %q: status %d, want 200: %s", host, w.Code, w.Body)
			}
		}
	})

	// a dns-rebinding page reaches 127.0.0.1 under its own name.
	t.Run("any_other_host_is_refused_dns_rebinding", func(t *testing.T) {
		hosts := []string{
			"evil.example", "evil.example:8095", "127.0.0.1.evil.example:8095",
			"localhost.evil.example", "192.168.1.10:8095", "0.0.0.0:8095", "",
		}
		for _, target := range []string{search, "/", "/app.js", "/raw/" + idOf(kenneyKey, "Sprites/door_open.png")} {
			for _, host := range hosts {
				w := get(t, s.h, target, "Host", host)
				if w.Code != http.StatusForbidden {
					t.Errorf("GET %s, Host %q: status %d, want 403", target, host, w.Code)
				}
				if strings.Contains(w.Body.String(), "burk-") {
					t.Errorf("GET %s, Host %q: the refusal served the app: %s", target, host, w.Body)
				}
			}
		}
	})

	// a cross-site form can send these three content types without a cors
	// preflight; it cannot send json.
	t.Run("a_write_that_is_not_json_is_refused_csrf", func(t *testing.T) {
		types := []string{
			"application/x-www-form-urlencoded", "multipart/form-data; boundary=x",
			"text/plain", "",
		}
		for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete} {
			for _, target := range []string{"/api/search", "/api/assets/" + idOf(kenneyKey, "Sprites/door_open.png"), "/api/export"} {
				for _, ct := range types {
					w := do(t, s.h, method, target, "Content-Type", ct)
					if w.Code != http.StatusUnsupportedMediaType {
						t.Errorf("%s %s as %q: status %d, want 415", method, target, ct, w.Code)
					}
				}
			}
		}
	})

	t.Run("a_write_as_json_passes_the_guard", func(t *testing.T) {
		for _, ct := range []string{"application/json", "application/json; charset=utf-8"} {
			w := do(t, s.h, http.MethodPost, "/api/search", "Content-Type", ct)
			if w.Code == http.StatusUnsupportedMediaType || w.Code == http.StatusForbidden {
				t.Errorf("POST as %q: status %d, want past the guard (no route takes it: 404 or 405)", ct, w.Code)
			}
		}
	})

	t.Run("a_foreign_host_is_refused_before_the_content_type_is_read", func(t *testing.T) {
		w := do(t, s.h, http.MethodPost, "/api/search", "Host", "evil.example", "Content-Type", "application/json")
		if w.Code != http.StatusForbidden {
			t.Errorf("POST from Host evil.example: status %d, want 403", w.Code)
		}
	})
}

// TestHeaders pins the headers that keep a pack's file from running as the
// app: no sniffing anywhere, a strict policy on the app's page.
func TestHeaders(t *testing.T) {
	s := newServed(t, nil)
	png := "/raw/" + idOf(kenneyKey, "Sprites/door_open.png")

	t.Run("every_response_says_nosniff", func(t *testing.T) {
		for _, target := range []string{"/", "/a/abc", "/app.js", "/style.css", "/api/search?q=door", "/api/search", png, "/raw/zzzzzzzzzz", "/api/nope"} {
			if got := get(t, s.h, target).Header().Get("X-Content-Type-Options"); got != "nosniff" {
				t.Errorf("GET %s: X-Content-Type-Options %q, want nosniff", target, got)
			}
		}
		if got := get(t, s.h, "/", "Host", "evil.example").Header().Get("X-Content-Type-Options"); got != "nosniff" {
			t.Errorf("a refused host: X-Content-Type-Options %q, want nosniff", got)
		}
	})

	t.Run("the_page_has_a_strict_content_security_policy", func(t *testing.T) {
		for _, target := range []string{"/", "/a/abc"} {
			csp := get(t, s.h, target).Header().Get("Content-Security-Policy")
			for _, want := range []string{"default-src 'self'", "frame-ancestors 'none'"} {
				if !strings.Contains(csp, want) {
					t.Errorf("GET %s: Content-Security-Policy %q lacks %q", target, csp, want)
				}
			}
			for _, bad := range []string{"'unsafe-inline'", "'unsafe-eval'", "*", "data:", "http:", "https:"} {
				if strings.Contains(csp, bad) {
					t.Errorf("GET %s: Content-Security-Policy %q allows %s: no inline script, nothing from elsewhere", target, csp, bad)
				}
			}
		}
	})
}
