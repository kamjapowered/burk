package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

func just(t *testing.T, dir string, args ...string) (string, error) {
	t.Helper()
	c := exec.Command("just", args...)
	c.Dir = dir
	out, err := c.CombinedOutput()
	return string(out), err
}

// showReal is the text of the real recipe.
func showReal(t *testing.T) string {
	t.Helper()
	out, err := just(t, ".", "--show", "real")
	if err != nil {
		t.Fatalf("just --show real: %v\n%s", err, out)
	}
	return out
}

func TestJustfile(t *testing.T) {
	t.Run("has_the_recipes", func(t *testing.T) {
		out, err := just(t, ".", "--summary")
		if err != nil {
			t.Fatalf("just --summary: %v\n%s", err, out)
		}
		have := map[string]bool{}
		for _, r := range strings.Fields(out) {
			have[r] = true
		}
		for _, r := range []string{"run", "test", "lint", "check", "install", "untouched", "real", "ts", "js", "js-check", "js-test"} {
			if !have[r] {
				t.Errorf("justfile has no %q recipe (have %q)", r, strings.TrimSpace(out))
			}
		}
	})
	// the real collection's searches: at least the spike's counts, each
	// within 5 ms (docs/audits/index-performance.md).
	t.Run("real_runs_the_spike_searches_footstep_door_and_tree", func(t *testing.T) {
		out, err := just(t, ".", "--show", "real")
		if err != nil {
			t.Fatalf("just --show real: %v\n%s", err, out)
		}
		for _, want := range []string{"search", "footstep*", "door*", "tree", "167", "1281", "1855"} {
			if !strings.Contains(out, want) {
				t.Errorf("just real does not mention %q: it must search footstep*, door* and tree and want at least the spike's 167, 1281 and 1855 hits", want)
			}
		}
	})
	// the start screen's listing: burk search with no terms, every asset of
	// the collection, within the same 5 ms (an empty term in the list).
	t.Run("real_runs_a_no_terms_search_of_every_asset", func(t *testing.T) {
		out, err := just(t, ".", "--show", "real")
		if err != nil {
			t.Fatalf("just --show real: %v\n%s", err, out)
		}
		if !strings.Contains(out, " =118037") {
			t.Errorf("just real's BURK_REAL_SEARCHES holds no \" =118037\": it must search with no terms and want at least the spike's 118037 assets")
		}
	})
	t.Run("real_keeps_every_index_and_cache_in_its_temp_folder", func(t *testing.T) {
		out := showReal(t)
		for _, l := range strings.Split(out, "\n") {
			if strings.Contains(l, `"$tmp/burk" index`) && !strings.Contains(l, `XDG_CACHE_HOME="$tmp/cache"`) {
				t.Errorf("just real runs burk on the owner's cache: %q", l)
			}
		}
		if strings.Contains(out, ".cache/burk") {
			t.Errorf("just real names ~/.cache/burk")
		}
	})
	t.Run("real_finds_the_index_of_its_roots_for_BURK_REAL_INDEX", func(t *testing.T) {
		out := showReal(t)
		if strings.Contains(out, "burk/index.db") {
			t.Errorf("just real names burk/index.db: the index is named for its roots now")
		}
		if !strings.Contains(out, "BURK_REAL_INDEX=") || !strings.Contains(out, "$tmp/cache/burk") {
			t.Errorf("just real must give BURK_REAL_INDEX the index under $tmp/cache/burk")
		}
	})
	t.Run("real_holds_a_cold_full_index_to_8s_and_keeps_its_floors", func(t *testing.T) {
		out := showReal(t)
		if !regexp.MustCompile(`ms > 8000\b`).MatchString(out) || strings.Contains(out, "ms > 3000") {
			t.Errorf("just real must fail a cold full index over 8 s (ms > 8000), not 3 s")
		}
		for name, floor := range map[string]int{"packs": 95, "assets": 118037} {
			m := regexp.MustCompile(name + ` < (\d+)`).FindStringSubmatch(out)
			if m == nil {
				t.Errorf("just real has no %s floor", name)
			} else if n, _ := strconv.Atoi(m[1]); n < floor {
				t.Errorf("just real's %s floor is %d, want at least %d", name, n, floor)
			}
		}
	})
	t.Run("exports_GOWORK_off", func(t *testing.T) {
		out, err := just(t, ".", "--evaluate", "GOWORK")
		if err != nil || strings.TrimSpace(out) != "off" {
			t.Errorf("just --evaluate GOWORK = %q (%v), want off", out, err)
		}
		text, err := os.ReadFile("justfile")
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(text), "export") {
			t.Errorf("justfile does not export GOWORK")
		}
	})
}

// git runs git in dir with a fixed identity, failing the test on error.
func git(t *testing.T, dir string, args ...string) string {
	t.Helper()
	c := exec.Command("git", append([]string{"-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"}, args...)...)
	c.Dir = dir
	out, err := c.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func write(t *testing.T, dir, name, content string) {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// TestUntouched runs `just untouched <sha>` in a scratch repo whose <sha> is a
// tester's commit, after a builder has done each case's change.
func TestUntouched(t *testing.T) {
	justfile, err := os.ReadFile("justfile")
	if err != nil {
		t.Fatalf("read justfile: %v", err)
	}
	cases := []struct {
		name  string
		build func(t *testing.T, dir string)
		clean bool
	}{
		{"nothing_changed_is_clean", func(t *testing.T, dir string) {}, true},
		{"a_stub_replaced_by_the_builder_is_clean", func(t *testing.T, dir string) {
			write(t, dir, "foo.go", "package foo\n\nfunc Foo() int { return 1 }\n")
			git(t, dir, "commit", "-qam", "build")
		}, true},
		{"a_new_test_file_by_the_builder_is_clean", func(t *testing.T, dir string) {
			write(t, dir, "bar_test.go", "package foo\n")
			git(t, dir, "add", ".")
			git(t, dir, "commit", "-qm", "build")
		}, true},
		{"a_test_file_the_tester_did_not_touch_may_change", func(t *testing.T, dir string) {
			write(t, dir, "old_test.go", "package foo\n\n// changed\n")
			git(t, dir, "commit", "-qam", "build")
		}, true},
		{"a_changed_test_file_is_reported", func(t *testing.T, dir string) {
			write(t, dir, "foo_test.go", "package foo\n\n// weakened\n")
			git(t, dir, "commit", "-qam", "build")
		}, false},
		{"an_uncommitted_change_to_a_test_file_is_reported", func(t *testing.T, dir string) {
			write(t, dir, "foo_test.go", "package foo\n\n// weakened\n")
		}, false},
		{"a_deleted_test_file_is_reported", func(t *testing.T, dir string) {
			git(t, dir, "rm", "-q", "foo_test.go")
			git(t, dir, "commit", "-qm", "build")
		}, false},
		{"a_changed_testdata_file_is_reported", func(t *testing.T, dir string) {
			write(t, dir, "testdata/out.golden", "changed\n")
			git(t, dir, "commit", "-qam", "build")
		}, false},
		{"a_changed_ts_test_is_reported", func(t *testing.T, dir string) {
			write(t, dir, "view/ui/src/grid.test.ts", "// changed\n")
			git(t, dir, "commit", "-qam", "build")
		}, false},
		{"a_changed_e2e_file_is_reported", func(t *testing.T, dir string) {
			write(t, dir, "e2e/grid.ts", "// changed\n")
			git(t, dir, "commit", "-qam", "build")
		}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			git(t, dir, "init", "-q")
			write(t, dir, "justfile", string(justfile))
			write(t, dir, "old_test.go", "package foo\n")
			git(t, dir, "add", ".")
			git(t, dir, "commit", "-qm", "base")

			write(t, dir, "foo.go", "package foo\n\nfunc Foo() int { return 0 }\n")
			write(t, dir, "foo_test.go", "package foo\n")
			write(t, dir, "testdata/out.golden", "want\n")
			write(t, dir, "view/ui/src/grid.test.ts", "// test\n")
			write(t, dir, "e2e/grid.ts", "// e2e\n")
			git(t, dir, "add", ".")
			git(t, dir, "commit", "-qm", "m1: tests — foo")
			sha := git(t, dir, "rev-parse", "--short", "HEAD")

			c.build(t, dir)
			out, err := just(t, dir, "untouched", sha)
			if c.clean && err != nil {
				t.Errorf("just untouched %s failed, want clean: %v\n%s", sha, err, out)
			}
			if !c.clean && err == nil {
				t.Errorf("just untouched %s passed, want it to report the change\n%s", sha, out)
			}
		})
	}
}
