package domain

import (
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// forbidden are the stdlib packages domain must not import, nor anything under
// them (decisions/0001): domain sees packs only as io/fs.FS.
var forbidden = []string{"net/http", "database/sql", "archive/zip", "os", "os/exec"}

// importViolation says why domain may not import path, or "" when it may.
// domain imports the stdlib and itself, minus the forbidden packages.
func importViolation(path string) string {
	for _, f := range forbidden {
		if path == f || strings.HasPrefix(path, f+"/") {
			return "forbidden in domain: " + f
		}
	}
	if path == "burk/domain" || strings.HasPrefix(path, "burk/domain/") {
		return ""
	}
	first, _, _ := strings.Cut(path, "/")
	if strings.Contains(first, ".") || first == "burk" {
		return "not the stdlib nor domain"
	}
	return ""
}

func TestImportViolation(t *testing.T) {
	cases := []struct {
		name    string
		path    string
		allowed bool
	}{
		{"net_http_is_forbidden", "net/http", false},
		{"net_http_httptest_is_forbidden", "net/http/httptest", false},
		{"database_sql_is_forbidden", "database/sql", false},
		{"database_sql_driver_is_forbidden", "database/sql/driver", false},
		{"archive_zip_is_forbidden", "archive/zip", false},
		{"os_is_forbidden", "os", false},
		{"os_exec_is_forbidden", "os/exec", false},
		{"an_adapter_is_forbidden", "burk/adapter/store", false},
		{"a_view_is_forbidden", "burk/view/http", false},
		{"cmd_is_forbidden", "burk/cmd", false},
		{"cobra_is_forbidden", "github.com/spf13/cobra", false},
		{"sqlite_is_forbidden", "modernc.org/sqlite", false},
		{"io_fs_is_allowed", "io/fs", true},
		{"testing_fstest_is_allowed", "testing/fstest", true},
		{"net_url_is_allowed", "net/url", true},
		{"a_name_starting_with_os_is_not_os", "oscar", true},
		{"domain_itself_is_allowed", "burk/domain/model", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := importViolation(c.path)
			if c.allowed && got != "" {
				t.Errorf("importViolation(%q) = %q, want allowed", c.path, got)
			}
			if !c.allowed && got == "" {
				t.Errorf("importViolation(%q) allowed, want a violation", c.path)
			}
		})
	}
}

// TestArch fails when a non-test file under domain/ imports something domain
// may not. test files are skipped: they may read real files.
func TestArch(t *testing.T) {
	fset := token.NewFileSet()
	err := filepath.WalkDir(".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() || filepath.Ext(p) != ".go" || strings.HasSuffix(p, "_test.go") {
			return nil
		}
		f, err := parser.ParseFile(fset, p, nil, parser.ImportsOnly)
		if err != nil {
			return err
		}
		for _, imp := range f.Imports {
			path, _ := strconv.Unquote(imp.Path.Value)
			if why := importViolation(path); why != "" {
				t.Errorf("domain/%s imports %q: %s", filepath.ToSlash(p), path, why)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
