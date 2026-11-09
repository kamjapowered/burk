package cmd

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// TestServeAddr is decisions/0007: burk serve listens on loopback only.
func TestServeAddr(t *testing.T) {
	t.Run("the_default_addr_is_127.0.0.1:8095", func(t *testing.T) {
		f := newServe().Flags().Lookup("addr")
		if f == nil || f.DefValue != "127.0.0.1:8095" {
			t.Errorf("burk serve --addr defaults to %v, want 127.0.0.1:8095", f)
		}
	})

	refused := []struct{ name, addr string }{
		{"every_interface_0.0.0.0", "0.0.0.0:8095"},
		{"no_host_is_every_interface", ":8095"},
		{"a_lan_address", "192.168.1.10:8095"},
		{"every_ipv6_interface", "[::]:8095"},
		{"a_host_name", "example.com:8095"},
		{"not_an_address", "8095"},
	}
	for _, c := range refused {
		t.Run("refuses_"+c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			done := make(chan error, 1)
			var out, errb bytes.Buffer
			go func() {
				done <- Execute("test", []string{"serve", "--root", root, "--addr", c.addr}, &out, &errb)
			}()
			select {
			case err := <-done:
				if err == nil || !strings.Contains(err.Error(), "loopback") || !strings.Contains(err.Error(), c.addr) {
					t.Errorf("burk serve --addr %s: %v, want an error naming the addr and saying loopback only", c.addr, err)
				}
			case <-time.After(10 * time.Second):
				t.Fatalf("burk serve --addr %s did not return: it is serving, want it refused", c.addr)
			}
		})
	}
}

// buildBurk builds the burk binary into a temp dir, with the caller's go
// caches: call it before isolate, which moves the cache folder.
func buildBurk(t *testing.T) string {
	t.Helper()
	bin := filepath.Join(t.TempDir(), "burk")
	build := exec.Command("go", "build", "-o", bin, "burk")
	build.Env = append(os.Environ(), "GOWORK=off")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build: %v\n%s", err, out)
	}
	return bin
}

// startServe runs bin serve on root at 127.0.0.1:0 and returns the url its
// first line printed, killing it when the test ends.
func startServe(t *testing.T, bin, root string) string {
	t.Helper()
	c := exec.Command(bin, "serve", "--root", root, "--addr", "127.0.0.1:0")
	stdout, err := c.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	var stderr bytes.Buffer
	c.Stderr = &stderr
	if err := c.Start(); err != nil {
		t.Fatalf("start burk serve: %v", err)
	}
	t.Cleanup(func() {
		c.Process.Kill()
		c.Wait()
	})
	lines := make(chan string, 1)
	go func() {
		line, _ := bufio.NewReader(stdout).ReadString('\n')
		lines <- line
		io.Copy(io.Discard, stdout)
	}()
	select {
	case line := <-lines:
		url := regexp.MustCompile(`http://127\.0\.0\.1:[0-9]+`).FindString(line)
		if url == "" || strings.HasSuffix(url, ":0") {
			t.Fatalf("burk serve's first line %q holds no http://127.0.0.1:<port>; stderr: %s", line, stderr.String())
		}
		return url
	case <-time.After(30 * time.Second):
		t.Fatalf("burk serve printed no url within 30 s; stderr: %s", stderr.String())
	}
	return ""
}

// TestServe runs the binary: burk serve refreshes the index, listens on
// loopback, prints its url, and answers the browser.
func TestServe(t *testing.T) {
	bin := buildBurk(t)
	home := isolate(t)
	root := writeSearchRoot(t, home)
	url := startServe(t, bin, root)

	request := func(t *testing.T, path, host string) (*http.Response, []byte) {
		t.Helper()
		req, err := http.NewRequest(http.MethodGet, url+path, nil)
		if err != nil {
			t.Fatal(err)
		}
		if host != "" {
			req.Host = host
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("GET %s: %v", path, err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		return res, body
	}

	t.Run("searches_the_root_it_indexed", func(t *testing.T) {
		res, body := request(t, "/api/search?q=door", "")
		var page struct {
			Total int `json:"total"`
			Hits  []struct {
				ID string `json:"id"`
			} `json:"hits"`
		}
		if res.StatusCode != http.StatusOK || json.Unmarshal(body, &page) != nil {
			t.Fatalf("status %d: %s, want 200 json", res.StatusCode, body)
		}
		want := idsOf(kenneyKey+"!/Audio/door_open.ogg", kenneyKey+"!/Sprites/door_open.png")
		var got []string
		for _, h := range page.Hits {
			got = append(got, h.ID)
		}
		if page.Total != 2 || strings.Join(sorted(got...), " ") != strings.Join(want, " ") {
			t.Errorf("q=door: total %d, %q, want %q", page.Total, got, want)
		}
	})

	t.Run("refuses_a_foreign_host", func(t *testing.T) {
		if res, _ := request(t, "/api/search?q=door", "evil.example"); res.StatusCode != http.StatusForbidden {
			t.Errorf("Host evil.example: status %d, want 403", res.StatusCode)
		}
	})

	t.Run("serves_the_embedded_app", func(t *testing.T) {
		want, err := os.ReadFile(filepath.Join("..", "view", "ui", "static", "app.js"))
		if err != nil {
			t.Fatal(err)
		}
		if res, body := request(t, "/app.js", ""); res.StatusCode != http.StatusOK || !bytes.Equal(body, want) {
			t.Errorf("GET /app.js: status %d, not view/ui/static/app.js as committed", res.StatusCode)
		}
		if res, body := request(t, "/", ""); res.StatusCode != http.StatusOK || !strings.Contains(string(body), "/app.js") {
			t.Errorf("GET /: status %d, %s, want index.html loading /app.js", res.StatusCode, body)
		}
	})
}
