package service_test

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
)

func TestExportTrimAdoption(t *testing.T) {
	// what newTrimGame's hit.wav holds, and what its trimmer makes of it.
	const source = "RIFF hit, then silence"
	cut := source[:len(source)/2]
	id := model.AssetID("assets/sfx!/hit.wav")

	t.Run("an_identical_trimmed_file_not_in_the_manifest_is_adopted", func(t *testing.T) {
		g := newTrimGame(t)
		testkit.WriteFiles(t, g.out, testkit.File{Path: "audio/hit.wav", Data: []byte(cut)})
		file := filepath.Join(g.out, "audio", "hit.wav")
		before, err := os.Stat(file)
		if err != nil {
			t.Fatal(err)
		}
		want := []string{"already there audio/hit.wav"}
		steps, err := g.export(true, true, id)
		if err != nil || !slices.Equal(outcomes(steps), want) {
			t.Fatalf("dry run %q, %v, want %q", outcomes(steps), err, want)
		}
		if g.file(t, "burk.json") != "" {
			t.Error("a dry run wrote burk.json")
		}
		for range 2 { // the second finds it in the manifest
			steps, err = g.export(true, false, id)
			if err != nil || !slices.Equal(outcomes(steps), want) {
				t.Fatalf("export %q, %v, want %q", outcomes(steps), err, want)
			}
			g.wantEntry(t, "audio/hit.wav", cut, true)
		}
		after, err := os.Stat(file)
		if err != nil || !os.SameFile(before, after) {
			t.Errorf("audio/hit.wav was rewritten: %v", err)
		}
	})

	for name, held := range map[string]string{
		"the_untrimmed_file": source,
		"a_different_file":   "something else",
	} {
		t.Run(name+"_not_in_the_manifest_is_a_conflict_for_a_trimmed_export", func(t *testing.T) {
			g := newTrimGame(t)
			testkit.WriteFiles(t, g.out, testkit.File{Path: "audio/hit.wav", Data: []byte(held)})
			if _, err := g.export(true, false, id); !errors.Is(err, service.ErrConflicted) {
				t.Errorf("error %v, want a conflict", err)
			}
			if g.file(t, "audio/hit.wav") != held || g.file(t, "burk.json") != "" {
				t.Error("a conflict wrote to the game")
			}
		})
	}
}

func TestRestoreTrim(t *testing.T) {
	for _, flag := range []bool{false, true} {
		name := "without_the_flag"
		if flag {
			name = "with_the_flag"
		}
		t.Run("a_restore_"+name+"_gives_each_file_the_mode_of_its_entry", func(t *testing.T) {
			const hitSource, stepSource = "RIFF hit, then silence", "RIFF step, then silence"
			g := newTrimGame(t)
			if _, err := g.export(true, false, model.AssetID("assets/sfx!/hit.wav")); err != nil {
				t.Fatal(err)
			}
			if _, err := g.export(false, false, model.AssetID("assets/sfx!/step.wav")); err != nil {
				t.Fatal(err)
			}
			manifest := g.file(t, "burk.json")
			for _, f := range []string{"hit.wav", "step.wav"} {
				if err := os.Remove(filepath.Join(g.out, "audio", f)); err != nil {
					t.Fatal(err)
				}
			}
			steps, err := g.export(flag, false)
			want := []string{"new audio/hit.wav", "new audio/step.wav"}
			if err != nil || !slices.Equal(outcomes(steps), want) {
				t.Fatalf("restore %q, %v, want %q", outcomes(steps), err, want)
			}
			if got, want := g.file(t, "audio/hit.wav"), hitSource[:len(hitSource)/2]; got != want {
				t.Errorf("hit.wav holds %q, want it trimmed, %q", got, want)
			}
			if got := g.file(t, "audio/step.wav"); got != stepSource {
				t.Errorf("step.wav holds %q, want it untrimmed, %q", got, stepSource)
			}
			if got := g.file(t, "burk.json"); got != manifest {
				t.Errorf("burk.json is now %s, want it as it was, %s", got, manifest)
			}
		})
	}
}
