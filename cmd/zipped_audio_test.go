package cmd

import (
	"path/filepath"
	"testing"
	"time"

	"burk/testkit"
)

func TestZippedAudio(t *testing.T) {
	t.Run("a_deflated_ogg_in_a_zip_gets_its_length_in_the_index", func(t *testing.T) {
		home := isolate(t)
		root := filepath.Join(home, "assets")
		testkit.WriteZip(t, filepath.Join(root, "sounds.zip"),
			testkit.File{Path: "Audio/step.ogg", Data: testkit.OggVorbis(44100, 2, 110250)})
		if out, err := run(t, "index", "--root", root); err != nil {
			t.Fatalf("burk index: %v\n%s", err, out)
		}
		got := assetAt(t, home, "assets/sounds.zip", "Audio/step.ogg").Duration
		if d := got - 2500*time.Millisecond; d < -50*time.Millisecond || d > 50*time.Millisecond {
			t.Errorf("step.ogg has a length of %v, want 2.5s within 50ms", got)
		}
	})
}
