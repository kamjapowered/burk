package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// TestE2ERecipe is decisions/0009: just e2e runs the browser checks with
// bun test, against the headless shell playwright installed, in the gate,
// with no package.json and no node_modules.
func TestE2ERecipe(t *testing.T) {
	t.Run("check_runs_e2e", func(t *testing.T) {
		if words := recipeWords(t, "check"); !contains(words, "e2e") {
			t.Errorf("just check does not run e2e: %q", words)
		}
	})

	t.Run("e2e_is_bun_test_over_e2e_with_BURK_CHROME_defaulted_to_the_headless_shell", func(t *testing.T) {
		show := strings.Join(recipeWords(t, "e2e"), " ")
		for _, want := range []string{"bun test", "e2e", "BURK_CHROME", "ms-playwright", "chromium_headless_shell"} {
			if !strings.Contains(show, want) {
				t.Errorf("just e2e does not mention %q: %s", want, show)
			}
		}
	})

	// run e2e with a browser that is not there: it must stop at once and
	// say how to install one, given by BURK_CHROME or missing from the cache.
	missing := []struct {
		name string
		env  func(home string) []string
	}{
		{"BURK_CHROME_names_a_missing_browser", func(string) []string {
			return []string{"BURK_CHROME=/nonexistent/chrome-headless-shell"}
		}},
		{"no_headless_shell_in_the_playwright_cache", func(home string) []string {
			return []string{"HOME=" + home, "XDG_CACHE_HOME=" + filepath.Join(home, ".cache")}
		}},
	}
	for _, c := range missing {
		t.Run("says_how_to_install_the_browser_when_"+c.name, func(t *testing.T) {
			home := t.TempDir()
			env := []string{}
			for _, kv := range os.Environ() {
				if !strings.HasPrefix(kv, "BURK_CHROME=") {
					env = append(env, kv)
				}
			}
			run := exec.Command("just", "e2e")
			run.Env = append(env, c.env(home)...)
			out, err := run.CombinedOutput()
			if err == nil {
				t.Fatalf("just e2e passed without a browser\n%s", out)
			}
			if !strings.Contains(string(out), "install") || !strings.Contains(string(out), "chromium-headless-shell") {
				t.Errorf("just e2e failed without saying how to install the headless shell:\n%s", out)
			}
		})
	}

	t.Run("the_repo_holds_no_package_json_or_node_modules", func(t *testing.T) {
		out, err := exec.Command("git", "ls-files").Output()
		if err != nil {
			t.Fatalf("git ls-files: %v", err)
		}
		for _, f := range strings.Fields(string(out)) {
			switch filepath.Base(f) {
			case "package.json", "bun.lock", "bun.lockb", "package-lock.json":
				t.Errorf("the repo holds %s", f)
			}
			if strings.Contains("/"+f, "/node_modules/") {
				t.Errorf("the repo holds %s", f)
			}
		}
	})
}
