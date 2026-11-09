package main

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// TestBinary builds burk with the system go, as go install would, and runs it.
func TestBinary(t *testing.T) {
	bin := filepath.Join(t.TempDir(), "burk")
	build := exec.Command("go", "build", "-o", bin, ".")
	build.Env = append(os.Environ(), "GOWORK=off")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("go build: %v\n%s", err, out)
	}

	t.Run("version_flag_prints_the_version", func(t *testing.T) {
		out, err := exec.Command(bin, "--version").Output()
		if err != nil {
			t.Fatalf("burk --version: %v", err)
		}
		if !regexp.MustCompile(`^burk \S.*\n$`).Match(out) {
			t.Errorf("burk --version printed %q, want one line naming burk and its version", out)
		}
	})
	t.Run("burk_alone_prints_help", func(t *testing.T) {
		out, err := exec.Command(bin).Output()
		if err != nil {
			t.Fatalf("burk: %v", err)
		}
		if !strings.Contains(string(out), "Usage:") {
			t.Errorf("burk printed %q, want help", out)
		}
	})
	t.Run("an_error_goes_to_stderr_with_a_non_zero_exit_saying_what_to_run_next", func(t *testing.T) {
		home := t.TempDir()
		root := filepath.Join(home, "assets")
		if err := os.MkdirAll(root, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, "door.png"), []byte("png"), 0o644); err != nil {
			t.Fatal(err)
		}
		for _, c := range []struct {
			args []string
			next string
		}{
			{[]string{"info", "zzzzzzzzzz"}, "burk search"},
			{[]string{"search", "door", "--pack", "dragons"}, "burk packs"},
		} {
			cmd := exec.Command(bin, append(c.args, "--root", root)...)
			// no test touches ~/.config/burk or ~/.cache/burk
			cmd.Env = append(os.Environ(), "HOME="+home, "XDG_CONFIG_HOME="+filepath.Join(home, ".config"), "XDG_CACHE_HOME="+filepath.Join(home, ".cache"))
			var stdout, stderr bytes.Buffer
			cmd.Stdout, cmd.Stderr = &stdout, &stderr
			err := cmd.Run()
			var exit *exec.ExitError
			if !errors.As(err, &exit) || exit.ExitCode() == 0 {
				t.Errorf("burk %s exited with %v, want a non-zero exit", strings.Join(c.args, " "), err)
			}
			if stdout.Len() != 0 {
				t.Errorf("burk %s printed %q on stdout, want nothing", strings.Join(c.args, " "), stdout.String())
			}
			if !strings.Contains(stderr.String(), c.next) {
				t.Errorf("burk %s said %q on stderr, want it to say what to run next: %s", strings.Join(c.args, " "), stderr.String(), c.next)
			}
		}
	})
}
