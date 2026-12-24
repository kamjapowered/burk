package main

import (
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// m18.2: docs a fresh agent can trust (docs/roadmap.md).

func docText(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Errorf("%v", err)
	}
	return string(b)
}

// activeDocs is what says what is true now: not the frozen milestones or audits.
func activeDocs(t *testing.T) []string {
	t.Helper()
	docs := []string{"AGENTS.md", "README.md"}
	for _, p := range []string{"docs/*.md", "docs/decisions/*.md", "docs/issues/*.md"} {
		m, err := filepath.Glob(p)
		if err != nil {
			t.Fatal(err)
		}
		docs = append(docs, m...)
	}
	return docs
}

func TestDocsLayout(t *testing.T) {
	for _, p := range []string{
		"AGENTS.md", "CLAUDE.md", "docs/status.md", "docs/product.md", "docs/architecture.md",
		"docs/data.md", "docs/design.md", "docs/process.md", "docs/roadmap.md",
		"docs/audits/index-performance.md",
	} {
		if i, err := os.Stat(p); err != nil || i.IsDir() || i.Size() == 0 {
			t.Errorf("%s is missing or empty", p)
		}
	}
	if got := strings.TrimSpace(docText(t, "CLAUDE.md")); got != "@AGENTS.md" {
		t.Errorf("CLAUDE.md holds %q, want only @AGENTS.md", got)
	}
}

func TestDocsMilestones(t *testing.T) {
	ids := []string{"m0", "m1", "m2", "m3", "m4", "m4.1", "m4.2", "m5", "m6", "m7", "m7.1", "m7.2", "m7.3", "m7.4", "m18.1"}
	for i := 8; i <= 14; i++ {
		ids = append(ids, "m"+strconv.Itoa(i))
	}
	for i := 1; i <= 14; i++ {
		ids = append(ids, "m15."+strconv.Itoa(i))
	}
	for _, id := range ids {
		p := "docs/milestones/" + id + ".md"
		b, err := os.ReadFile(p)
		if err != nil {
			t.Errorf("%s is missing", p)
		} else if !strings.Contains(string(b), id) {
			t.Errorf("%s does not name %s", p, id)
		}
	}
}

func TestDocsOldFilesGone(t *testing.T) {
	for _, p := range []string{
		"docs/README.md", "docs/product/brief.md", "docs/engineering", "docs/history/milestones.md",
		"docs/design/ui.md", "docs/decisions/0008*", "docs/decisions/0014*",
	} {
		m, err := filepath.Glob(p)
		if err != nil {
			t.Fatal(err)
		}
		if len(m) > 0 {
			t.Errorf("%s must be removed", strings.Join(m, ", "))
		}
	}
}

func TestDocsLineLimits(t *testing.T) {
	for p, max := range map[string]int{"AGENTS.md": 150, "docs/status.md": 100} {
		text := docText(t, p)
		if n := len(strings.Split(strings.TrimSuffix(text, "\n"), "\n")); n > max {
			t.Errorf("%s has %d lines, want at most %d", p, n, max)
		}
	}
}

func TestDocsLawLinks(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	links := regexp.MustCompile(`(?:/Users/vistor|~)/piwa/hall/laws/[A-Za-z0-9_./-]*\.md`).FindAllString(docText(t, "AGENTS.md"), -1)
	for _, l := range links {
		p := l
		if rest, ok := strings.CutPrefix(l, "~/"); ok {
			p = filepath.Join(home, rest)
		}
		if _, err := os.Stat(p); err != nil {
			t.Errorf("AGENTS.md links %s, which does not exist", l)
		}
	}
	for _, topic := range []string{"/laws/repos/", "/laws/multi-agent/"} {
		if !strings.Contains(strings.Join(links, " "), topic) {
			t.Errorf("AGENTS.md links no law under %s by absolute path", topic)
		}
	}
}

func TestDocsStatus(t *testing.T) {
	s := docText(t, "docs/status.md")
	if !strings.Contains(s, "m18") {
		t.Error("docs/status.md does not name the active m18 slice")
	}
	if regexp.MustCompile("0001`?\\s*(?:–|-|to)\\s*`?0005").MatchString(s) {
		return
	}
	for _, n := range []string{"0001", "0002", "0003", "0004", "0005"} {
		if !strings.Contains(s, n) {
			t.Errorf("docs/status.md does not point at open issue %s", n)
		}
	}
}

func TestDocsM18Decisions(t *testing.T) {
	files, err := filepath.Glob("docs/decisions/*.md")
	if err != nil {
		t.Fatal(err)
	}
	var added []string
	seen := map[string]string{}
	for _, f := range files {
		num, _, _ := strings.Cut(filepath.Base(f), "-")
		if other, ok := seen[num]; ok {
			t.Errorf("%s and %s share a number", other, f)
		}
		seen[num] = f
		if n, err := strconv.Atoi(num); err == nil && n >= 26 && n <= 30 {
			added = append(added, strings.ToLower(docText(t, f)))
			if strings.Contains(added[len(added)-1], "(proposed") {
				t.Errorf("%s is marked proposed, but the owner agreed it", f)
			}
		}
	}
	// each topic: one new decision matches every pattern
	for topic, patterns := range map[string][]string{
		"Go + vanilla TS deviation": {`vanilla`, `\bgo\b`, `typescript|\bts\b`},
		"macOS XDG paths":           {`xdg`, `macos`},
		"locked package.json":       {`package\.json`, `bun\.lock`},
		"broken-zip policy":         {`broken|corrupt`, `\bzips?\b`},
		"desktop-first exception":   {`desktop`, `phone|viewport`},
	} {
		found := false
		for _, text := range added {
			all := true
			for _, p := range patterns {
				all = all && regexp.MustCompile(p).MatchString(text)
			}
			found = found || all
		}
		if !found {
			t.Errorf("no decision numbered above 0025 records the %s (want %q)", topic, patterns)
		}
	}
}

// A bare "~/piwa/kamja/" followed by a space or backtick only names the rule
// (the roadmap's frozen promises do); anything after the slash is a path.
func TestDocsNoKamjaPaths(t *testing.T) {
	stale := regexp.MustCompile("piwa/kamja/[^\\s`]")
	for _, f := range activeDocs(t) {
		for i, line := range strings.Split(docText(t, f), "\n") {
			if stale.MatchString(line) {
				t.Errorf("%s:%d has a stale ~/piwa/kamja/ path", f, i+1)
			}
		}
	}
}

func TestDocsNoDeadLinks(t *testing.T) {
	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	root, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	code := regexp.MustCompile("(?s)```.*?```|`[^`\n]*`")
	link := regexp.MustCompile(`\]\(<?([^)\s>]+)`)
	scheme := regexp.MustCompile(`^[a-z][a-z0-9+.-]*:`)
	for _, f := range activeDocs(t) {
		for _, m := range link.FindAllStringSubmatch(code.ReplaceAllString(docText(t, f), ""), -1) {
			target, _, _ := strings.Cut(m[1], "#")
			if target == "" || scheme.MatchString(target) {
				continue
			}
			var p string
			if rest, ok := strings.CutPrefix(target, "~/"); ok {
				p = filepath.Join(home, rest)
			} else if filepath.IsAbs(target) {
				p = target
			} else {
				p = filepath.Join(root, filepath.Dir(f), target)
				if rel, err := filepath.Rel(root, p); err != nil || !filepath.IsLocal(rel) {
					t.Errorf("%s: relative link %s leaves the repo", f, m[1])
					continue
				}
			}
			if _, err := os.Stat(p); err != nil {
				t.Errorf("%s: dead link %s", f, m[1])
			}
		}
	}
}

func TestDocsNoOldUIReferences(t *testing.T) {
	old := "design/" + "ui.md"
	err := filepath.WalkDir(".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if p != "." && (strings.HasPrefix(d.Name(), ".") || d.Name() == "node_modules") {
				return filepath.SkipDir
			}
			return nil
		}
		if ext := filepath.Ext(p); p != "docs_check_test.go" && (ext == ".go" || ext == ".ts") {
			if strings.Contains(docText(t, p), old) {
				t.Errorf("%s still cites %s, want docs/design.md", p, old)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// docsNested marks a `just docs-check` started by these tests, so a recipe
// built on `go test -run TestDocs` does not recurse.
const docsNested = "BURK_DOCS_CHECK_NESTED"

func docsCheck(dir string) (string, error) {
	c := exec.Command("just", "docs-check")
	c.Dir = dir
	c.Env = append(os.Environ(), docsNested+"=1")
	out, err := c.CombinedOutput()
	return string(out), err
}

// scratchRepo copies the repo's tracked and unignored files into a new repo.
func scratchRepo(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	list := git(t, ".", "ls-files", "-z", "--cached", "--others", "--exclude-standard")
	for _, f := range strings.Split(list, "\x00") {
		if f == "" {
			continue
		}
		b, err := os.ReadFile(f)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		write(t, dir, f, string(b))
	}
	git(t, dir, "init", "-q")
	git(t, dir, "add", ".")
	return dir
}

func TestDocsCheckRecipe(t *testing.T) {
	if os.Getenv(docsNested) != "" {
		t.Skip("inside just docs-check")
	}
	t.Run("is_part_of_check", func(t *testing.T) {
		out, err := just(t, ".", "--show", "check")
		if err != nil {
			t.Fatalf("just --show check: %v\n%s", err, out)
		}
		if !regexp.MustCompile(`(?m)^check:.*\bdocs-check\b`).MatchString(out) {
			t.Errorf("just check does not depend on docs-check:\n%s", out)
		}
	})
	t.Run("passes_on_the_repo", func(t *testing.T) {
		if out, err := docsCheck("."); err != nil {
			t.Errorf("just docs-check: %v\n%s", err, out)
		}
	})
	appendTo := func(name, more string) func(*testing.T, string) {
		return func(t *testing.T, dir string) {
			write(t, dir, name, docText(t, filepath.Join(dir, name))+more)
		}
	}
	for name, breakIt := range map[string]func(*testing.T, string){
		"a_long_agents_file": appendTo("AGENTS.md", strings.Repeat("- x\n", 151)),
		"a_long_status_file": appendTo("docs/status.md", strings.Repeat("- x\n", 101)),
		"a_dead_link":        appendTo("docs/status.md", "\n[x](no-such-file.md)\n"),
		"a_kamja_path":       appendTo("README.md", "\nsee ~/piwa/kamja/assets\n"),
		"a_missing_layout_file": func(t *testing.T, dir string) {
			if err := os.Rename(filepath.Join(dir, "docs/design.md"), filepath.Join(dir, "docs/design.bak")); err != nil {
				t.Fatal(err)
			}
		},
	} {
		t.Run("fails_on_"+name, func(t *testing.T) {
			if out, err := just(t, ".", "--show", "docs-check"); err != nil {
				t.Fatalf("no docs-check recipe: %s", out)
			}
			dir := scratchRepo(t)
			if out, err := docsCheck(dir); err != nil {
				t.Fatalf("docs-check fails on an unchanged copy: %v\n%s", err, out)
			}
			breakIt(t, dir)
			if out, err := docsCheck(dir); err == nil {
				t.Errorf("docs-check passed, want it to fail\n%s", out)
			}
		})
	}
}
