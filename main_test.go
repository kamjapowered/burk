package main

import (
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
}
