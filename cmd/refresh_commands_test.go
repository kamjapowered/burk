package cmd

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"burk/testkit"
)

// runBoth runs burk with args and returns stdout, stderr and the error.
func runBoth(t *testing.T, args ...string) (string, string, error) {
	t.Helper()
	var out, errOut bytes.Buffer
	err := Execute("test", args, &out, &errOut)
	return out.String(), errOut.String(), err
}

func TestEveryCommandRefreshes(t *testing.T) {
	t.Run("packs_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		if out, err := run(t, "packs", "--root", root); err != nil {
			t.Fatalf("burk packs: %v\n%s", err, out)
		}
		if _, err := os.Stat(cachedIndexPath(t, home)); err != nil {
			t.Fatalf("burk packs wrote no index: %v, want it to refresh the index first", err)
		}
		want := []string{"assets", "assets/kevin-macleod", "assets/kevin-macleod/bonus/extra.zip", "assets/psx-nature.zip"}
		if got := packKeys(t, home); !slices.Equal(got, want) {
			t.Errorf("after burk packs the index holds %q, want %q", got, want)
		}
	})
	t.Run("packs_adds_a_new_pack_and_removes_a_gone_one", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		testkit.WriteZip(t, filepath.Join(root, "new.zip"), testkit.File{Path: "n.png", Data: []byte("n")})
		if err := os.Remove(filepath.Join(root, "psx-nature.zip")); err != nil {
			t.Fatal(err)
		}
		if out, err := run(t, "packs", "--root", root); err != nil {
			t.Fatalf("burk packs: %v\n%s", err, out)
		}
		keys := packKeys(t, home)
		if !slices.Contains(keys, "assets/new.zip") || slices.Contains(keys, "assets/psx-nature.zip") {
			t.Errorf("after burk packs the index holds %q, want new.zip in and psx-nature.zip out", keys)
		}
	})
	t.Run("packs_prints_only_the_packs_on_stdout_when_it_refreshes", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		want := writeRoot(t, root)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		size := testkit.WriteZip(t, filepath.Join(root, "new.zip"), testkit.File{Path: "n.png", Data: []byte("n")})
		want = append(want, fmt.Sprintf("assets/new.zip  new  zip  %d  1", size))
		slices.Sort(want)
		out, err := run(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if got := lines(out); !slices.Equal(got, want) {
			t.Errorf("burk packs printed\n%q\nwant only the packs\n%q", got, want)
		}
	})
	t.Run("a_command_that_indexed_something_says_so_on_stderr", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		testkit.WriteZip(t, filepath.Join(root, "new.zip"), testkit.File{Path: "n.png", Data: []byte("n")})
		_, stderr, err := runBoth(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if !strings.Contains(stderr, "assets/new.zip") {
			t.Errorf("burk packs said %q on stderr, want it to name the pack it indexed, assets/new.zip (decisions/0004)", stderr)
		}
	})
	t.Run("an_unchanged_refresh_says_nothing_on_stderr", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		if _, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v", err)
		}
		_, stderr, err := runBoth(t, "packs", "--root", root)
		if err != nil {
			t.Fatalf("burk packs: %v", err)
		}
		if stderr != "" {
			t.Errorf("burk packs on an unchanged collection said %q on stderr, want nothing", stderr)
		}
		if got := packKeys(t, home); len(got) != 4 {
			t.Errorf("the index holds %q, want the 4 packs", got)
		}
	})
}

func TestCommandDuringRefresh(t *testing.T) {
	t.Run("a_command_during_a_refresh_waits_it_does_not_fail", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		writeRoot(t, root)
		var wg sync.WaitGroup
		errs := make([]error, 6)
		for i := range errs {
			cmd := []string{"index", "--root", root}
			if i%2 == 1 {
				cmd = []string{"packs", "--root", root}
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				var out, errOut bytes.Buffer
				if err := Execute("test", cmd, &out, &errOut); err != nil {
					errs[i] = fmt.Errorf("burk %s: %w", strings.Join(cmd, " "), err)
				}
			}()
		}
		wg.Wait()
		for _, err := range errs {
			if err != nil {
				t.Errorf("%v, want it to wait for the other refresh", err)
			}
		}
		if got := packKeys(t, home); len(got) != 4 {
			t.Errorf("after the concurrent commands the index holds %q, want the 4 packs", got)
		}
	})
}
