package main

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

// TestToolchain is decisions/0028: package.json and bun.lock pin the dev
// tools, nothing else pins them, and the binary needs none of them.
func TestToolchain(t *testing.T) {
	t.Run("package_json_pins_typescript_and_playwright_core_exactly", func(t *testing.T) {
		b, err := os.ReadFile("package.json")
		if err != nil {
			t.Fatalf("read package.json: %v", err)
		}
		var pkg struct {
			Dependencies    map[string]string `json:"dependencies"`
			DevDependencies map[string]string `json:"devDependencies"`
		}
		if err := json.Unmarshal(b, &pkg); err != nil {
			t.Fatalf("package.json: %v", err)
		}
		all := map[string]string{}
		for _, m := range []map[string]string{pkg.Dependencies, pkg.DevDependencies} {
			for name, v := range m {
				all[name] = v
			}
		}
		exact := regexp.MustCompile(`^\d+\.\d+\.\d+$`)
		for _, name := range []string{"typescript", "playwright-core", "three", "@types/three"} {
			if !exact.MatchString(all[name]) {
				t.Errorf("package.json pins %s at %q, want an exact version", name, all[name])
			}
		}
		if len(all) != 4 {
			t.Errorf("package.json is not minimal, want typescript, playwright-core, three and @types/three only: %v", all)
		}
	})

	t.Run("bun_lock_locks_them_and_matches_package_json", func(t *testing.T) {
		b, err := os.ReadFile("bun.lock")
		if err != nil {
			t.Fatalf("read bun.lock: %v", err)
		}
		for _, want := range []string{`"typescript@`, `"playwright-core@`, `"three@`, `"@types/three@`} {
			if !strings.Contains(string(b), want) {
				t.Errorf("bun.lock does not lock %s", want)
			}
		}
		installLocked(t, t.TempDir())
	})

	t.Run("node_modules_is_ignored", func(t *testing.T) {
		if out, err := exec.Command("git", "check-ignore", "--no-index", "node_modules/x").CombinedOutput(); err != nil {
			t.Errorf(".gitignore does not ignore node_modules/: %v %s", err, out)
		}
	})

	// an install hint may name a version; nothing else may.
	t.Run("no_recipe_or_browser_check_pins_a_version_itself", func(t *testing.T) {
		files, err := filepath.Glob(filepath.Join("e2e", "*.ts"))
		if err != nil || len(files) == 0 {
			t.Fatalf("no e2e/*.ts: %v", err)
		}
		pin := regexp.MustCompile(`(typescript|playwright-core)@|bunx\s+(-p|--package)\b`)
		for _, f := range append(files, "justfile") {
			b, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			for i, line := range strings.Split(string(b), "\n") {
				if pin.MatchString(line) && !strings.Contains(line, " install ") {
					t.Errorf("%s:%d pins a package outside bun.lock: %s", f, i+1, strings.TrimSpace(line))
				}
			}
		}
	})

	t.Run("the_built_binary_serves_the_committed_app_js_with_no_bun", func(t *testing.T) {
		dir := t.TempDir()
		bin := filepath.Join(dir, "burk")
		build := exec.Command("go", "build", "-o", bin, ".")
		build.Env = append(os.Environ(), "GOWORK=off", "GOPROXY=off")
		if out, err := build.CombinedOutput(); err != nil {
			t.Fatalf("GOWORK=off go build .: %v\n%s", err, out)
		}
		root := filepath.Join(dir, "assets")
		if err := os.Mkdir(root, 0o755); err != nil {
			t.Fatal(err)
		}
		// an empty PATH: no bun, no node, no node_modules beside it.
		serve := exec.Command(bin, "serve", "--root", root, "--addr", "127.0.0.1:0")
		serve.Dir = dir
		serve.Env = []string{"PATH=", "HOME=" + dir, "XDG_CONFIG_HOME=" + filepath.Join(dir, "config"), "XDG_CACHE_HOME=" + filepath.Join(dir, "cache")}
		stdout, err := serve.StdoutPipe()
		if err != nil {
			t.Fatal(err)
		}
		if err := serve.Start(); err != nil {
			t.Fatal(err)
		}
		defer func() { serve.Process.Kill(); serve.Wait() }()
		kill := time.AfterFunc(30*time.Second, func() { serve.Process.Kill() })
		defer kill.Stop()
		url := ""
		for s := bufio.NewScanner(stdout); url == "" && s.Scan(); {
			url = regexp.MustCompile(`http://127\.0\.0\.1:[1-9][0-9]*`).FindString(s.Text())
		}
		if url == "" {
			t.Fatal("burk serve printed no url")
		}
		res, err := http.Get(url + "/app.js")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		got, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		want, err := os.ReadFile(filepath.Join("view", "ui", "static", "app.js"))
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != http.StatusOK || !bytes.Equal(got, want) {
			t.Errorf("/app.js: status %d, %d bytes, want the committed %d", res.StatusCode, len(got), len(want))
		}
	})
}
