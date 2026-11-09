package cmd

import (
	"bytes"
	"strings"
	"testing"
)

func TestRoot(t *testing.T) {
	t.Run("version_flag_prints_the_version", func(t *testing.T) {
		var out, errOut bytes.Buffer
		if err := Execute("1.2.3-test", []string{"--version"}, &out, &errOut); err != nil {
			t.Fatalf("burk --version: %v (stderr %q)", err, errOut.String())
		}
		got := out.String()
		if !strings.Contains(got, "1.2.3-test") {
			t.Errorf("burk --version printed %q, want the version 1.2.3-test", got)
		}
		if strings.Count(strings.TrimSpace(got), "\n") != 0 {
			t.Errorf("burk --version printed %q, want one line", got)
		}
	})
	t.Run("burk_alone_prints_help", func(t *testing.T) {
		var out, errOut bytes.Buffer
		if err := Execute("1.2.3-test", nil, &out, &errOut); err != nil {
			t.Fatalf("burk: %v (stderr %q)", err, errOut.String())
		}
		got := out.String()
		for _, want := range []string{"Usage:", "burk", "--version"} {
			if !strings.Contains(got, want) {
				t.Errorf("burk printed %q, want help containing %q", got, want)
			}
		}
	})
}
