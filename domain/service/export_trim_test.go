package service_test

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"testing"

	"burk/adapter/conf"
	"burk/adapter/gamedir"
	"burk/adapter/packfs"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
)

// halver is an AudioTrimmer that keeps the first half of a .wav and leaves
// every other file, and records what it was given.
type halver struct{ saw *[]string }

func (h halver) Trim(name string, data []byte, thresholdDB int) ([]byte, error) {
	*h.saw = append(*h.saw, path.Base(name))
	if path.Ext(name) != ".wav" {
		return data, nil
	}
	return data[:len(data)/2], nil
}

var (
	hit     = []byte("RIFF hit, then silence")
	door    = []byte("png door")
	hitID   = model.AssetID("assets/sfx!/hit.wav")
	doorID  = model.AssetID("assets/sfx!/door.png")
	stepID  = model.AssetID("assets/sfx!/step.wav")
	trimmed = string(hit[:len(hit)/2])
)

type trimGame struct {
	x     *service.Index
	roots []model.Root
	pack  string // the loose pack's folder
	out   string // the game's assets folder
	saw   *[]string
}

func newTrimGame(t *testing.T) trimGame {
	t.Helper()
	root := filepath.Join(t.TempDir(), "assets")
	pack := filepath.Join(root, "sfx")
	testkit.WriteFiles(t, pack,
		testkit.File{Path: "hit.wav", Data: hit},
		testkit.File{Path: "door.png", Data: door},
		testkit.File{Path: "step.wav", Data: []byte("RIFF step, then silence")})
	st, err := store.Open(filepath.Join(t.TempDir(), "index.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	games := t.TempDir()
	if err := os.Mkdir(filepath.Join(games, "demo"), 0o755); err != nil {
		t.Fatal(err)
	}
	saw := &[]string{}
	x := service.NewIndex(packfs.Opener{}, st).
		WithLicences(conf.LicenceFile(filepath.Join(t.TempDir(), "licences.json"))).
		WithGames(gamedir.Games(games)).
		WithTrimmer(halver{saw})
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := x.Run(roots, false); err != nil {
		t.Fatal(err)
	}
	return trimGame{x: x, roots: roots, pack: pack, out: filepath.Join(games, "demo", "assets"), saw: saw}
}

func (g trimGame) export(trim, dryRun bool, ids ...string) ([]service.Step, error) {
	return g.x.Export(g.roots, service.ExportRequest{Game: "demo", IDs: ids, Trim: trim, DryRun: dryRun})
}

func (g trimGame) file(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(g.out, filepath.FromSlash(name)))
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		t.Fatal(err)
	}
	return string(data)
}

type entry struct {
	File    string `json:"file"`
	CRC32   string `json:"crc32"`
	Size    int64  `json:"size"`
	Trimmed *bool  `json:"trimmed"`
}

// entry is burk.manifest.json's entry for file, read as json.
func (g trimGame) entry(t *testing.T, file string) entry {
	t.Helper()
	var doc struct{ Files []entry }
	if err := json.Unmarshal([]byte(g.file(t, "burk.json")), &doc); err != nil {
		t.Fatalf("burk.json: %v", err)
	}
	i := slices.IndexFunc(doc.Files, func(e entry) bool { return e.File == file })
	if i < 0 {
		t.Fatalf("burk.json has no %s: %+v", file, doc.Files)
	}
	return doc.Files[i]
}

func (g trimGame) wantEntry(t *testing.T, file, data string, isTrimmed bool) {
	t.Helper()
	e := g.entry(t, file)
	crc := crc32.ChecksumIEEE([]byte(data))
	if e.Size != int64(len(data)) || e.CRC32 != fmt.Sprintf("%08x", crc) {
		t.Errorf("%s: size %d crc32 %s, want %d %s", file, e.Size, e.CRC32, len(data), fmt.Sprintf("%08x", crc))
	}
	// trimmed is omitempty: absent unless true.
	if isTrimmed != (e.Trimmed != nil && *e.Trimmed) || !isTrimmed && e.Trimmed != nil {
		t.Errorf("%s: trimmed %v, want %v", file, e.Trimmed, isTrimmed)
	}
}

func outcomes(steps []service.Step) []string {
	var out []string
	for _, s := range steps {
		out = append(out, string(s.Outcome)+" "+s.File)
	}
	return out
}

func TestExportTrim(t *testing.T) {
	t.Run("audio_is_trimmed_and_recorded_and_other_assets_are_copied_as_they_are", func(t *testing.T) {
		g := newTrimGame(t)
		if _, err := g.export(true, false, hitID, doorID); err != nil {
			t.Fatal(err)
		}
		if got := g.file(t, "audio/hit.wav"); got != trimmed {
			t.Errorf("audio/hit.wav holds %q, want %q", got, trimmed)
		}
		if got := g.file(t, "images/door.png"); got != string(door) {
			t.Errorf("images/door.png holds %q, want %q", got, door)
		}
		g.wantEntry(t, "audio/hit.wav", trimmed, true)
		g.wantEntry(t, "images/door.png", string(door), false)
	})

	t.Run("the_same_mode_again_is_already_there_and_rewrites_nothing", func(t *testing.T) {
		g := newTrimGame(t)
		if _, err := g.export(true, false, hitID, doorID); err != nil {
			t.Fatal(err)
		}
		before, err := os.Stat(filepath.Join(g.out, "audio", "hit.wav"))
		if err != nil {
			t.Fatal(err)
		}
		steps, err := g.export(true, false, hitID, doorID)
		if err != nil {
			t.Fatal(err)
		}
		want := []string{"already there audio/hit.wav", "already there images/door.png"}
		if got := outcomes(steps); !slices.Equal(got, want) {
			t.Errorf("plan %q, want %q", got, want)
		}
		after, err := os.Stat(filepath.Join(g.out, "audio", "hit.wav"))
		if err != nil || !os.SameFile(before, after) || g.file(t, "audio/hit.wav") != trimmed {
			t.Errorf("audio/hit.wav was rewritten: %v", err)
		}
		g.wantEntry(t, "audio/hit.wav", trimmed, true)
		// another export keeps the entry's mode.
		if _, err := g.export(true, false, stepID); err != nil {
			t.Fatal(err)
		}
		g.wantEntry(t, "audio/hit.wav", trimmed, true)
	})

	for _, first := range []bool{false, true} {
		name, held := "trimming_over_an_untrimmed_export_is_a_conflict", string(hit)
		if first {
			name, held = "not_trimming_over_a_trimmed_export_is_a_conflict", trimmed
		}
		t.Run(name, func(t *testing.T) {
			g := newTrimGame(t)
			if _, err := g.export(first, false, hitID); err != nil {
				t.Fatal(err)
			}
			manifest := g.file(t, "burk.json")
			steps, err := g.export(!first, true, hitID)
			if !errors.Is(err, service.ErrConflicted) {
				t.Errorf("dry run error %v, want a conflict", err)
			}
			if got, want := outcomes(steps), []string{"conflict audio/hit.wav"}; !slices.Equal(got, want) {
				t.Errorf("plan %q, want %q", got, want)
			}
			if _, err := g.export(!first, false, hitID); !errors.Is(err, service.ErrConflicted) {
				t.Errorf("export error %v, want a conflict", err)
			}
			if g.file(t, "audio/hit.wav") != held || g.file(t, "burk.json") != manifest {
				t.Errorf("a conflict wrote to the game: hit.wav holds %q", g.file(t, "audio/hit.wav"))
			}
		})
	}

	t.Run("a_source_that_does_not_match_the_index_is_refused_before_trimming", func(t *testing.T) {
		g := newTrimGame(t)
		changed := bytes.Repeat([]byte("x"), len(hit))
		if err := os.WriteFile(filepath.Join(g.pack, "hit.wav"), changed, 0o644); err != nil {
			t.Fatal(err)
		}
		_, err := g.export(true, false, hitID)
		if err == nil || !bytes.Contains([]byte(err.Error()), []byte("the pack changed")) {
			t.Errorf("error %v, want one saying the pack changed", err)
		}
		if len(*g.saw) != 0 || g.file(t, "audio/hit.wav") != "" {
			t.Errorf("trimmer saw %q, the game holds %q, want neither", *g.saw, g.file(t, "audio/hit.wav"))
		}
		// the trimmer is what a good source goes through.
		if _, err := g.export(true, false, stepID); err != nil || !slices.Contains(*g.saw, "step.wav") {
			t.Errorf("error %v, trimmer saw %q, want step.wav", err, *g.saw)
		}
	})
}

func TestTrimmedRaw(t *testing.T) {
	t.Run("the_trimmed_preview_is_the_trimmer's_bytes_and_raw_stays_the_pack's", func(t *testing.T) {
		g := newTrimGame(t)
		a, ok, err := g.x.LookupAsset(hitID)
		if err != nil || !ok {
			t.Fatal(ok, err)
		}
		read := func(raw service.Raw, err error) string {
			t.Helper()
			if err != nil {
				t.Fatal(err)
			}
			defer raw.Close()
			var src io.Reader = raw.Stream
			if raw.Content != nil {
				src = raw.Content
			}
			data, err := io.ReadAll(src)
			if err != nil {
				t.Fatal(err)
			}
			return string(data)
		}
		if got := read(g.x.TrimmedRaw(g.roots, a)); got != trimmed {
			t.Errorf("TrimmedRaw reads %q, want %q", got, trimmed)
		}
		if got := read(g.x.RawAsset(g.roots, a)); got != string(hit) {
			t.Errorf("RawAsset reads %q, want %q", got, hit)
		}
	})
}
