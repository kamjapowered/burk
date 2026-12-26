package cmd

import (
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/adapter/conf"
	"burk/adapter/store"
	"burk/testkit"
	httpview "burk/view/http"
)

// dotRoot is a synthetic root, itself under a dot-directory, holding dotfiles
// and dot-directories loose, in folders, as zips, in zips and in nested zips.
type dotRoot struct {
	home, dir string
	visible   []string // `burk packs` lines when dotfiles are hidden
	assets    []string // pack/path of every asset when they are hidden
}

// dotAll is how many assets the root holds with dotfiles shown.
const dotAll = 29

func writeDotRoot(t *testing.T) dotRoot {
	t.Helper()
	home := isolate(t)
	dir := filepath.Join(home, ".stash", "assets")
	png := func(p string) testkit.File { return testkit.File{Path: p, Data: []byte("png " + p)} }
	zipped := func(p string, files ...testkit.File) testkit.File {
		return testkit.File{Path: p, Data: testkit.ZipBytes(t, files...)}
	}
	loose := png("loose.txt")
	testkit.WriteFiles(t, dir, loose, png("._loose.png"), png(".DS_Store"),
		png(".git/objects/blob.png"), png(".cache/nested/deep.png"),
		png("onlyhidden/.DS_Store"), png("__MACOSX/root.png"),
		testkit.File{Path: "._kit.zip", Data: []byte("appledouble, no zip")})
	keep := png("keep.png")
	testkit.WriteFiles(t, filepath.Join(dir, "folder"), keep, png(".hidden/a.png"), png("._a.png"), png("sub/__MACOSX/folder.png"))
	testkit.WriteZip(t, filepath.Join(dir, "folder", ".cache.zip"), png("c.png"))
	testkit.WriteZip(t, filepath.Join(dir, ".hidden.zip"), png("x.png"))
	all := testkit.WriteZip(t, filepath.Join(dir, "allhidden.zip"), png(".DS_Store"))
	inner := zipped("inner.zip", png("in.png"), png(".DS_Store"), png(".meta/x.png"), png("sub/__MACOSX/nested.png"))
	kit := testkit.WriteZip(t, filepath.Join(dir, "kit.zip"),
		png("keep.png"), png("sub/file.name.png"), png(".DS_Store"), png("__MACOSX/._keep.png"), png("__MACOSX/zip.png"),
		zipped("__MACOSX/metadata.zip", png("meta.png")),
		png(".meta/x.png"), png("deep/.hidden/y.png"),
		zipped(".hidden.zip", png("z.png")), zipped(".meta/inner.zip", png("w.png")),
		inner, zipped("sub/.again.zip", png("q.png")))
	return dotRoot{
		home: home, dir: dir,
		visible: []string{
			fmt.Sprintf("assets  assets  loose  %d  1", len(loose.Data)),
			fmt.Sprintf("assets/allhidden.zip  allhidden  zip  %d  0", all),
			fmt.Sprintf("assets/folder  folder  folder  %d  1", len(keep.Data)),
			fmt.Sprintf("assets/kit.zip  kit  zip  %d  2", kit),
			fmt.Sprintf("assets/kit.zip!/inner.zip  inner  zip  %d  1", len(inner.Data)),
		},
		assets: []string{
			"assets/folder/keep.png",
			"assets/kit.zip!/inner.zip/in.png",
			"assets/kit.zip/keep.png",
			"assets/kit.zip/sub/file.name.png",
			"assets/loose.txt",
		},
	}
}

// config writes config.json over the root, hide_dotfiles as given.
func (r dotRoot) config(t *testing.T, hide bool) {
	t.Helper()
	writeConfig(t, r.home, fmt.Sprintf(`{"roots": [%q], "games": "~/games", "hide_dotfiles": %t}`, r.dir, hide))
}

type dotSearch struct {
	Total     int            `json:"total"`
	Counts    map[string]int `json:"counts"`
	TagCounts map[string]int `json:"tag_counts"`
	Hits      []struct {
		Pack string `json:"pack"`
		Path string `json:"path"`
	} `json:"hits"`
}

func (s dotSearch) assets() []string {
	var out []string
	for _, h := range s.Hits {
		out = append(out, h.Pack+"/"+h.Path)
	}
	slices.Sort(out)
	return out
}

// search runs burk search --json with args and returns the page and stderr.
func dotSearchCLI(t *testing.T, args ...string) (dotSearch, string) {
	t.Helper()
	out, stderr, err := runBoth(t, append([]string{"search", "--json", "--limit", "100"}, args...)...)
	if err != nil {
		t.Fatalf("burk search: %v\n%s", err, stderr)
	}
	var s dotSearch
	if err := json.Unmarshal([]byte(out), &s); err != nil {
		t.Fatalf("burk search --json: %v: %s", err, out)
	}
	return s, stderr
}

// wantHidden checks what a search of every asset answers when dotfiles are
// hidden: its assets and its counts.
func (r dotRoot) wantHidden(t *testing.T, when string, s dotSearch) {
	t.Helper()
	if got := s.assets(); s.Total != len(r.assets) || !slices.Equal(got, r.assets) {
		t.Errorf("%s: %d assets %q, want %q", when, s.Total, got, r.assets)
	}
	if s.Counts["image"] != 4 || s.Counts["other"] != 1 {
		t.Errorf("%s: counts %v, want 4 image and 1 other", when, s.Counts)
	}
	// no visible path carries a content tag; hidden ones do.
	if len(s.TagCounts) != 0 {
		t.Errorf("%s: tag counts %v count hidden assets", when, s.TagCounts)
	}
}

func wantPackLines(t *testing.T, when string, want []string) {
	t.Helper()
	out, stderr, err := runBoth(t, "packs")
	if err != nil {
		t.Fatalf("burk packs: %v\n%s", err, stderr)
	}
	if got := lines(out); !slices.Equal(got, want) {
		t.Errorf("%s: burk packs printed\n%q\nwant\n%q", when, got, want)
	}
}

func TestDotfilesAreLeftOutOfAFreshIndex(t *testing.T) {
	r := writeDotRoot(t)
	r.config(t, true)
	s, stderr := dotSearchCLI(t)
	r.wantHidden(t, "a first search", s)
	if strings.Contains(stderr, "._kit.zip") {
		t.Errorf("a hidden zip was read: stderr %q", stderr)
	}
	wantPackLines(t, "a first index", r.visible)
	if got, _ := dotSearchCLI(t, "--tag", "image"); got.Total != 4 {
		t.Errorf("--tag image: %d assets %q, want 4", got.Total, got.assets())
	}
}

func TestDotfilesSettingRebuildsOnTheNextCommand(t *testing.T) {
	r := writeDotRoot(t)
	r.config(t, false)
	shown, _ := dotSearchCLI(t)
	if shown.Total != dotAll {
		t.Fatalf("shown with false: %d assets %q, want %d", shown.Total, shown.assets(), dotAll)
	}

	r.config(t, true)
	s, _ := dotSearchCLI(t)
	r.wantHidden(t, "the search after false to true", s)
	if _, stderr, err := runBoth(t, "packs"); err != nil || stderr != "" {
		t.Errorf("a second command after the flip: err %v, stderr %q, want nothing indexed again", err, stderr)
	}
	wantPackLines(t, "after false to true", r.visible)

	testkit.WriteFiles(t, filepath.Join(r.dir, "folder"), testkit.File{Path: ".new", Data: []byte("n")})
	if _, stderr, err := runBoth(t, "packs"); err != nil || stderr != "" {
		t.Errorf("a new dotfile while hidden: err %v, stderr %q, want nothing indexed again", err, stderr)
	}

	r.config(t, false)
	back, _ := dotSearchCLI(t)
	if back.Total != dotAll+1 {
		t.Errorf("after true to false: %d assets, want %d", back.Total, dotAll+1)
	}
}

func TestDotfilesSettingAppliesWithARootFlag(t *testing.T) {
	r := writeDotRoot(t)
	r.config(t, false)
	if s, _ := dotSearchCLI(t, "--root", r.dir); s.Total != dotAll {
		t.Fatalf("shown: %d assets, want %d", s.Total, dotAll)
	}
	r.config(t, true)
	s, _ := dotSearchCLI(t, "--root", r.dir)
	r.wantHidden(t, "--root", s)
}

func TestDotfilesSettingIsKeptInConfigJSON(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	for _, hide := range []bool{true, false} {
		if err := settingsFile(path).Write(httpview.Settings{Roots: []string{"~/a"}, Theme: "system", HideDotfiles: hide}); err != nil {
			t.Fatal(err)
		}
		c, err := conf.ReadConfig(path)
		if err != nil {
			t.Fatal(err)
		}
		v, err := settingsFile(path).Read()
		if err != nil {
			t.Fatal(err)
		}
		if c.HideDotfiles != hide || v.HideDotfiles != hide {
			t.Errorf("saved %t: config.json holds %t, settings read %t", hide, c.HideDotfiles, v.HideDotfiles)
		}
	}
}

func TestDotfilesIndexVersionIsBumped(t *testing.T) {
	if store.Version != 15 {
		t.Errorf("store.Version = %d, want 15: the index records hide_dotfiles", store.Version)
	}
}

// TestDotfilesServeRebuildsWhenTheSettingIsSaved is the running binary: PUT
// /api/settings changes what search and packs answer with no restart.
func TestDotfilesServeRebuildsWhenTheSettingIsSaved(t *testing.T) {
	bin := buildBurk(t)
	r := writeDotRoot(t)
	r.config(t, false)
	base := startServe(t, bin, r.dir)
	search := func() (s dotSearch) {
		t.Helper()
		status, body := apiDo(t, base, http.MethodGet, "/api/search?limit=100", "")
		if status != http.StatusOK || json.Unmarshal(body, &s) != nil {
			t.Fatalf("search: status %d: %s", status, body)
		}
		return s
	}
	put := func(hide bool) {
		t.Helper()
		status, body := apiDo(t, base, http.MethodPut, "/api/settings",
			fmt.Sprintf(`{"roots": [%q], "games": "~/games", "hide_dotfiles": %t}`, r.dir, hide))
		if status != http.StatusOK || !strings.Contains(string(body), fmt.Sprintf(`"hide_dotfiles":%t`, hide)) {
			t.Fatalf("PUT: status %d: %s", status, body)
		}
	}
	if got := search(); got.Total != dotAll {
		t.Fatalf("shown: %d assets, want %d", got.Total, dotAll)
	}
	put(true)
	r.wantHidden(t, "after PUT true", search())
	status, body := apiDo(t, base, http.MethodGet, "/api/settings", "")
	if status != http.StatusOK || !strings.Contains(string(body), `"hide_dotfiles":true`) {
		t.Errorf("GET after PUT true: status %d: %s", status, body)
	}
	put(false)
	if got := search(); got.Total != dotAll {
		t.Errorf("after PUT false: %d assets, want %d", got.Total, dotAll)
	}
}

func TestDotfilesAreHiddenByDefault(t *testing.T) {
	r := writeDotRoot(t)
	s, _ := dotSearchCLI(t, "--root", r.dir)
	r.wantHidden(t, "no config.json", s)
	writeConfig(t, r.home, fmt.Sprintf(`{"roots":[%q]}`, r.dir))
	s, _ = dotSearchCLI(t)
	r.wantHidden(t, "omitted hide_dotfiles", s)
}
