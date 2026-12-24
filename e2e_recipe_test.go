package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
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

// shellLayouts are the folders playwright unpacks the headless shell into,
// inside chromium_headless_shell-<n>, by the OS whose cache holds them.
var shellLayouts = []struct{ goos, dir string }{
	{"linux", "chrome-headless-shell-linux64"},
	{"darwin", "chrome-headless-shell-mac-arm64"},
	{"darwin", "chrome-headless-shell-mac-x64"},
}

// fakeShell writes an executable headless shell under install, in layout,
// and returns its path. Nothing runs it.
func fakeShell(t *testing.T, install, layout string) string {
	t.Helper()
	bin := filepath.Join(install, layout, "chrome-headless-shell")
	if err := os.MkdirAll(filepath.Dir(bin), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bin, []byte("#!/bin/sh\nexit 1\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	return bin
}

// playwrightCache is where playwright installs browsers under home on this OS.
func playwrightCache(home string) string {
	if runtime.GOOS == "darwin" {
		return filepath.Join(home, "Library", "Caches", "ms-playwright")
	}
	return filepath.Join(home, ".cache", "ms-playwright")
}

// envWith is the caller's env without BURK_CHROME, then more.
func envWith(more ...string) []string {
	env := []string{}
	for _, kv := range os.Environ() {
		if !strings.HasPrefix(kv, "BURK_CHROME=") {
			env = append(env, kv)
		}
	}
	return append(env, more...)
}

// recipeChrome runs just e2e with a bun that only says which BURK_CHROME the
// recipe handed it, and returns that.
func recipeChrome(t *testing.T, env ...string) string {
	t.Helper()
	stubs := t.TempDir()
	stub := "#!/bin/sh\necho \"GOT=$BURK_CHROME\"\n"
	if err := os.WriteFile(filepath.Join(stubs, "bun"), []byte(stub), 0o755); err != nil {
		t.Fatal(err)
	}
	run := exec.Command("just", "e2e")
	run.Env = envWith(append(env, "PATH="+stubs+string(os.PathListSeparator)+os.Getenv("PATH"))...)
	out, err := run.CombinedOutput()
	if err != nil {
		t.Fatalf("just e2e: %v\n%s", err, out)
	}
	for _, line := range strings.Split(string(out), "\n") {
		if got, ok := strings.CutPrefix(line, "GOT="); ok {
			return got
		}
	}
	t.Fatalf("just e2e did not run bun:\n%s", out)
	return ""
}

// harnessChrome serves through e2e/harness.ts and returns the binary it
// picked for the drives. go keeps its own caches whatever HOME says.
func harnessChrome(t *testing.T, env ...string) string {
	t.Helper()
	repo, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	goEnv, err := exec.Command("go", "env", "GOPATH", "GOCACHE", "GOMODCACHE").Output()
	if err != nil {
		t.Fatalf("go env: %v", err)
	}
	dirs := strings.Split(strings.TrimSpace(string(goEnv)), "\n")
	env = append(env, "GOPATH="+dirs[0], "GOCACHE="+dirs[1], "GOMODCACHE="+dirs[2], "TMPDIR="+t.TempDir())
	script := filepath.Join(t.TempDir(), "chrome.ts")
	code := fmt.Sprintf("import { serve } from %q;\n"+
		"const s = await serve();\nconsole.log(\"GOT=\" + s.chrome);\nawait s.stop();\n",
		filepath.Join(repo, "e2e", "harness.ts"))
	if err := os.WriteFile(script, []byte(code), 0o644); err != nil {
		t.Fatal(err)
	}
	run := exec.Command("bun", "run", script)
	run.Env = envWith(env...)
	out, err := run.CombinedOutput()
	if err != nil {
		t.Fatalf("serve: %v\n%s", err, out)
	}
	for _, line := range strings.Split(string(out), "\n") {
		if got, ok := strings.CutPrefix(line, "GOT="); ok {
			return got
		}
	}
	t.Fatalf("serve named no browser:\n%s", out)
	return ""
}

// sameShell fails unless got is the binary want, or the install folder that
// holds it, which the harness also takes.
func sameShell(t *testing.T, got, want string) {
	t.Helper()
	if got != want && got != filepath.Dir(filepath.Dir(want)) {
		t.Errorf("BURK_CHROME = %q, want %q or its install folder", got, want)
	}
}

// TestE2EChrome: just e2e and e2e/harness.ts find playwright's headless
// shell on macOS and Linux, and take the one BURK_CHROME names.
func TestE2EChrome(t *testing.T) {
	for _, l := range shellLayouts {
		t.Run("just_e2e_takes_BURK_CHROME_as_a_folder_holding_"+l.dir, func(t *testing.T) {
			install := filepath.Join(t.TempDir(), "chromium_headless_shell-1000")
			want := fakeShell(t, install, l.dir)
			sameShell(t, recipeChrome(t, "BURK_CHROME="+install), want)
		})
		t.Run("the_harness_takes_BURK_CHROME_as_a_folder_holding_"+l.dir, func(t *testing.T) {
			install := filepath.Join(t.TempDir(), "chromium_headless_shell-1000")
			want := fakeShell(t, install, l.dir)
			if got := harnessChrome(t, "BURK_CHROME="+install); got != want {
				t.Errorf("harness chrome = %q, want %q", got, want)
			}
		})
	}

	t.Run("just_e2e_takes_BURK_CHROME_as_a_binary", func(t *testing.T) {
		want := fakeShell(t, t.TempDir(), "anywhere")
		if got := recipeChrome(t, "BURK_CHROME="+want); got != want {
			t.Errorf("BURK_CHROME = %q, want %q", got, want)
		}
	})
	t.Run("the_harness_takes_BURK_CHROME_as_a_binary", func(t *testing.T) {
		want := fakeShell(t, t.TempDir(), "anywhere")
		if got := harnessChrome(t, "BURK_CHROME="+want); got != want {
			t.Errorf("harness chrome = %q, want %q", got, want)
		}
	})

	// the newest install in this OS's playwright cache, by number: 1000 is
	// newer than 999. XDG_CACHE_HOME moves that cache on linux only.
	for _, l := range shellLayouts {
		if l.goos != runtime.GOOS {
			continue
		}
		installed := func(t *testing.T) (env []string, want string) {
			home := t.TempDir()
			cache := playwrightCache(home)
			fakeShell(t, filepath.Join(cache, "chromium_headless_shell-999"), l.dir)
			want = fakeShell(t, filepath.Join(cache, "chromium_headless_shell-1000"), l.dir)
			xdg := filepath.Join(home, ".cache")
			if runtime.GOOS == "darwin" {
				xdg = t.TempDir()
			}
			return []string{"HOME=" + home, "XDG_CACHE_HOME=" + xdg}, want
		}
		t.Run("just_e2e_finds_the_newest_installed_"+l.dir, func(t *testing.T) {
			env, want := installed(t)
			sameShell(t, recipeChrome(t, env...), want)
		})
		t.Run("the_harness_finds_the_newest_installed_"+l.dir, func(t *testing.T) {
			env, want := installed(t)
			if got := harnessChrome(t, env...); got != want {
				t.Errorf("harness chrome = %q, want %q", got, want)
			}
		})
	}
}
