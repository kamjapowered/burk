package main

import (
	"encoding/json"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// uiCopy copies the justfile and view/ui into a fresh git repo, committed, so
// a recipe can be run on a changed copy without touching the real tree.
func uiCopy(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	text, err := os.ReadFile("justfile")
	if err != nil {
		t.Fatalf("read justfile: %v", err)
	}
	write(t, dir, "justfile", string(text))
	err = filepath.WalkDir(filepath.Join("view", "ui"), func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		write(t, dir, p, string(b))
		return nil
	})
	if err != nil {
		t.Fatalf("copy view/ui: %v", err)
	}
	git(t, dir, "init", "-q")
	git(t, dir, "add", ".")
	git(t, dir, "commit", "-qm", "base")
	installLocked(t, dir)
	return dir
}

// installLocked gives the copy the repo's locked packages, if it has any:
// package.json and bun.lock, installed frozen from bun's cache. it comes after
// the commit, so node_modules is never in it.
func installLocked(t *testing.T, dir string) {
	t.Helper()
	for _, name := range []string{"package.json", "bun.lock"} {
		b, err := os.ReadFile(name)
		if os.IsNotExist(err) {
			return
		}
		if err != nil {
			t.Fatal(err)
		}
		write(t, dir, name, string(b))
	}
	c := exec.Command("bun", "install", "--frozen-lockfile")
	c.Dir = dir
	if out, err := c.CombinedOutput(); err != nil {
		t.Fatalf("bun install --frozen-lockfile: %v\n%s", err, out)
	}
}

// recipeWords is the recipe's dependencies and body, split into words.
func recipeWords(t *testing.T, recipe string) []string {
	t.Helper()
	out, err := just(t, ".", "--show", recipe)
	if err != nil {
		t.Fatalf("just --show %s: %v\n%s", recipe, err, out)
	}
	return strings.Fields(out)
}

func contains(words []string, w string) bool {
	for _, x := range words {
		if x == w {
			return true
		}
	}
	return false
}

// TestTSPipeline is the browser app's build: tsc type-checks, bun bundles and
// tests, and the gate runs all three (decisions/0005).
func TestTSPipeline(t *testing.T) {
	t.Run("tsconfig_is_strict", func(t *testing.T) {
		b, err := os.ReadFile(filepath.Join("view", "ui", "tsconfig.json"))
		if err != nil {
			t.Fatalf("read view/ui/tsconfig.json: %v", err)
		}
		var cfg struct {
			CompilerOptions struct {
				Strict bool `json:"strict"`
			} `json:"compilerOptions"`
		}
		if err := json.Unmarshal(b, &cfg); err != nil {
			t.Fatalf("view/ui/tsconfig.json is not json: %v", err)
		}
		if !cfg.CompilerOptions.Strict {
			t.Errorf("view/ui/tsconfig.json: compilerOptions.strict is not true")
		}
	})

	t.Run("check_runs_ts_js-check_and_js-test", func(t *testing.T) {
		words := recipeWords(t, "check")
		for _, r := range []string{"ts", "js-check", "js-test"} {
			if !contains(words, r) {
				t.Errorf("just check does not run %q: %q", r, words)
			}
		}
	})

	// decisions/0028: tsc is the one bun.lock pins, not a version in the recipe.
	t.Run("ts_is_the_locked_local_tsc", func(t *testing.T) {
		show := strings.Join(recipeWords(t, "ts"), " ")
		for _, want := range []string{"tsc", "--noEmit", "view/ui"} {
			if !strings.Contains(show, want) {
				t.Errorf("just ts does not mention %q: %s", want, show)
			}
		}
		if strings.Contains(show, "typescript@") {
			t.Errorf("just ts pins typescript itself, want the locked package: %s", show)
		}
		dir := uiCopy(t)
		bin := filepath.Join(dir, "node_modules", ".bin", "tsc")
		if _, err := os.Lstat(bin); err != nil {
			t.Fatalf("no local tsc after bun install --frozen-lockfile: %v", err)
		}
		if err := os.Remove(bin); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(bin, []byte("#!/bin/sh\necho burk-local-tsc\n"), 0o755); err != nil {
			t.Fatal(err)
		}
		out, err := just(t, dir, "ts")
		if err != nil || !strings.Contains(out, "burk-local-tsc") {
			t.Errorf("just ts did not run node_modules/.bin/tsc: %v\n%s", err, out)
		}
	})

	t.Run("ts_passes_on_the_real_sources", func(t *testing.T) {
		dir := uiCopy(t)
		if out, err := just(t, dir, "ts"); err != nil {
			t.Errorf("just ts failed on view/ui as committed: %v\n%s", err, out)
		}
	})

	// the fixture lives in view/ui/testdata, outside src/, so the real build
	// never sees it: the case above passes with it in the tree.
	t.Run("ts_fails_on_a_type_error", func(t *testing.T) {
		dir := uiCopy(t)
		broken, err := os.ReadFile(filepath.Join("view", "ui", "testdata", "broken.ts"))
		if err != nil {
			t.Fatalf("read the fixture: %v", err)
		}
		write(t, dir, "view/ui/src/broken.ts", string(broken))
		out, err := just(t, dir, "ts")
		if err == nil {
			t.Fatalf("just ts passed with a type error in src/broken.ts, want it to fail\n%s", out)
		}
		for _, want := range []string{"broken.ts", "TS2322"} {
			if !strings.Contains(out, want) {
				t.Errorf("just ts failed without naming %q: %s", want, out)
			}
		}
	})

	t.Run("js_bundles_main_ts_into_static_app_js", func(t *testing.T) {
		dir := uiCopy(t)
		app := filepath.Join(dir, "view", "ui", "static", "app.js")
		os.Remove(app)
		write(t, dir, "view/ui/src/marker.ts", "export const marker = \"burk-bundle-marker\";\n")
		main, err := os.ReadFile(filepath.Join(dir, "view", "ui", "src", "main.ts"))
		if err != nil {
			t.Fatal(err)
		}
		write(t, dir, "view/ui/src/main.ts", "import { marker } from \"./marker\";\nconsole.log(marker);\n"+string(main))
		if out, err := just(t, dir, "js"); err != nil {
			t.Fatalf("just js: %v\n%s", err, out)
		}
		b, err := os.ReadFile(app)
		if err != nil {
			t.Fatalf("just js wrote no view/ui/static/app.js: %v", err)
		}
		if !strings.Contains(string(b), "burk-bundle-marker") {
			t.Errorf("app.js does not hold main.ts's imports:\n%s", b)
		}
		if strings.Contains(string(b), "bun:test") {
			t.Errorf("app.js bundles a test file")
		}
	})

	t.Run("js-check_passes_on_the_committed_bundle", func(t *testing.T) {
		dir := uiCopy(t)
		if out, err := just(t, dir, "js-check"); err != nil {
			t.Errorf("just js-check failed on the committed app.js, want it fresh (run just js): %v\n%s", err, out)
		}
	})

	t.Run("js-check_fails_on_a_stale_bundle", func(t *testing.T) {
		dir := uiCopy(t)
		main, err := os.ReadFile(filepath.Join(dir, "view", "ui", "src", "main.ts"))
		if err != nil {
			t.Fatal(err)
		}
		write(t, dir, "view/ui/src/main.ts", string(main)+"console.log(\"burk-stale-marker\");\n")
		git(t, dir, "commit", "-qam", "main.ts changed, app.js not rebuilt")
		out, err := just(t, dir, "js-check")
		if err == nil {
			t.Fatalf("just js-check passed with main.ts newer than app.js, want it to fail\n%s", out)
		}
		if !strings.Contains(out, "just js") {
			t.Errorf("just js-check failed without saying to run just js: %s", out)
		}
	})

	t.Run("js-test_runs_bun_test_and_fails_on_a_failing_test", func(t *testing.T) {
		dir := uiCopy(t)
		write(t, dir, "view/ui/src/failing.test.ts",
			"import { expect, test } from \"bun:test\";\ntest(\"burk failing marker\", () => { expect(1).toBe(2); });\n")
		out, err := just(t, dir, "js-test")
		if err == nil {
			t.Fatalf("just js-test passed with a failing test, want it to fail\n%s", out)
		}
		if !strings.Contains(out, "burk failing marker") {
			t.Errorf("just js-test did not run view/ui/src/failing.test.ts: %s", out)
		}
	})

	t.Run("the_recipes_leave_the_lockfile_as_it_was", func(t *testing.T) {
		dir := uiCopy(t)
		for _, r := range []string{"ts", "js", "js-check", "js-test"} {
			just(t, dir, r)
		}
		for _, name := range []string{"package.json", "bun.lock"} {
			want, err := os.ReadFile(name)
			if err != nil {
				t.Fatalf("the repo holds no %s: %v", name, err)
			}
			got, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil || string(got) != string(want) {
				t.Errorf("a recipe changed %s: %v", name, err)
			}
		}
		for _, name := range []string{"package-lock.json", "yarn.lock", "bun.lockb"} {
			if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
				t.Errorf("a recipe left %s", name)
			}
		}
	})
}
