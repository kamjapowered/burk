package domain

import (
	"go/parser"
	"go/token"
	"io/fs"
	"os"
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

// homes are the dependencies docs/architecture.md gives one home: an import
// of the key, or of anything under it, is allowed only in these folders.
// testkit builds the synthetic packs, so it writes zips and images.
var homes = []struct {
	dep  string
	dirs []string
}{
	{"github.com/spf13/cobra", []string{"cmd"}},
	{"modernc.org/sqlite", []string{"adapter/store"}},
	{"database/sql", []string{"adapter/store"}},
	{"archive/zip", []string{"adapter/packfs", "testkit"}},
	{"image", []string{"adapter/probe", "adapter/thumb", "testkit"}},
	{"net/http", []string{"view/http"}},
}

// under says whether path is dir or below it.
func under(path, dir string) bool { return path == dir || strings.HasPrefix(path, dir+"/") }

// archViolation says why the package in dir (from the repo's root) may not
// import path, or "" when it may (decisions/0001).
func archViolation(dir, path string) string {
	if under(dir, "domain") {
		return importViolation(path)
	}
	for _, layer := range []struct{ from, to string }{
		{"view", "adapter"}, {"view", "cmd"}, {"adapter", "view"}, {"adapter", "cmd"},
	} {
		if under(dir, layer.from) && under(path, "burk/"+layer.to) {
			return layer.from + "/ never imports " + layer.to + "/"
		}
	}
	// e2e/gen writes the browser checks' packs: test tooling, as testkit is.
	if under(path, "burk/testkit") && !under(dir, "testkit") && dir != "e2e/gen" {
		return "testkit is for tests"
	}
	for _, h := range homes {
		if !under(path, h.dep) {
			continue
		}
		for _, d := range h.dirs {
			if under(dir, d) {
				return ""
			}
		}
		return h.dep + " lives only in " + strings.Join(h.dirs, ", ")
	}
	if first, _, _ := strings.Cut(path, "/"); strings.Contains(first, ".") {
		return "a module with no home: not in docs/architecture.md"
	}
	return ""
}

func TestArchViolation(t *testing.T) {
	cases := []struct {
		dir, path string
		allowed   bool
	}{
		{"domain/service", "burk/adapter/store", false},
		{"view/http", "burk/adapter/store", false},
		{"view/text", "burk/cmd", false},
		{"adapter/store", "burk/view/http", false},
		{"adapter/conf", "burk/cmd", false},
		{"adapter/conf", "github.com/spf13/cobra", false},
		{"view/text", "github.com/spf13/cobra", false},
		{".", "github.com/spf13/cobra", false},
		{"cmd", "modernc.org/sqlite", false},
		{"adapter/conf", "modernc.org/sqlite/lib", false},
		{"cmd", "database/sql", false},
		{"view/http", "archive/zip", false},
		{"view/http", "image/png", false},
		{"cmd", "net/http", false},
		{"cmd", "burk/testkit", false},
		{"adapter/store", "github.com/google/uuid", false},
		{"cmd", "github.com/spf13/cobra", true},
		{"cmd", "burk/adapter/store", true},
		{"cmd", "burk/view/http", true},
		{"adapter/store", "modernc.org/sqlite/lib", true},
		{"adapter/packfs", "archive/zip", true},
		{"view/http", "net/http", true},
		{"view/http", "burk/domain/service", true},
		{"adapter/store", "burk/domain/port", true},
		{"e2e/gen", "burk/testkit", true},
		{"view/http", "encoding/json", true},
	}
	for _, c := range cases {
		t.Run(c.dir+" imports "+c.path, func(t *testing.T) {
			got := archViolation(c.dir, c.path)
			if c.allowed != (got == "") {
				t.Errorf("archViolation(%q, %q) = %q, want allowed %v", c.dir, c.path, got, c.allowed)
			}
		})
	}
}

// violations are the imports of the non-test go files under root that
// archViolation refuses, "file imports path: why", and the folders it read.
// test files are skipped: they may read real files.
func violations(t *testing.T, root string) (found []string, dirs map[string]bool) {
	t.Helper()
	dirs = map[string]bool{}
	fset := token.NewFileSet()
	err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if p != root && (d.Name() == "node_modules" || d.Name() == "testdata" || strings.HasPrefix(d.Name(), ".")) {
				return fs.SkipDir
			}
			return nil
		}
		if filepath.Ext(p) != ".go" || strings.HasSuffix(p, "_test.go") {
			return nil
		}
		f, err := parser.ParseFile(fset, p, nil, parser.ImportsOnly)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(root, p)
		if err != nil {
			return err
		}
		dir := filepath.ToSlash(filepath.Dir(rel))
		dirs[dir] = true
		for _, imp := range f.Imports {
			path, _ := strconv.Unquote(imp.Path.Value)
			if why := archViolation(dir, path); why != "" {
				found = append(found, filepath.ToSlash(rel)+" imports "+strconv.Quote(path)+": "+why)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return found, dirs
}

// TestArchFindsPlantedViolations walks a planted tree: every folder is read,
// test files are not.
func TestArchFindsPlantedViolations(t *testing.T) {
	root := t.TempDir()
	plant := func(name, imp string) {
		p := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("package x\nimport _ \""+imp+"\"\n"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	plant("view/http/a.go", "burk/adapter/store")
	plant("adapter/store/b.go", "burk/view/text")
	plant("cmd/c.go", "modernc.org/sqlite")
	plant("view/http/a_test.go", "burk/cmd")
	found, _ := violations(t, root)
	if len(found) != 3 {
		t.Errorf("found %d violations, want the 3 planted outside tests: %q", len(found), found)
	}
}

// TestArch fails when any non-test file of the repo imports what its package
// may not.
func TestArch(t *testing.T) {
	found, dirs := violations(t, "..")
	for _, v := range found {
		t.Error(v)
	}
	for _, d := range []string{".", "cmd", "domain/service", "view/http", "adapter/store"} {
		if !dirs[d] {
			t.Errorf("TestArch did not read %s", d)
		}
	}
}

// TestEveryModuleHasAHome: a direct requirement of go.mod has one in homes.
func TestEveryModuleHasAHome(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "go.mod"))
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range strings.Split(string(b), "\n") {
		fields := strings.Fields(strings.TrimPrefix(strings.TrimSpace(line), "require "))
		if len(fields) != 2 || !strings.Contains(fields[0], ".") || !strings.HasPrefix(fields[1], "v") {
			continue
		}
		homed := false
		for _, h := range homes {
			homed = homed || h.dep == fields[0]
		}
		if !homed {
			t.Errorf("go.mod requires %s, which has no home", fields[0])
		}
	}
}
