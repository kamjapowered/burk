package text

import (
	"fmt"
	"io"
	"time"

	"burk/domain/model"
	"burk/domain/service"
)

// Index writes what a refresh did: packs, assets and the time it took to the
// millisecond on one line, then one line per pack it added, indexed again or
// removed. a first index lists none: every pack would be new.
func Index(w io.Writer, r service.Indexed, took time.Duration) error {
	if _, err := fmt.Fprintf(w, "indexed %d packs, %d assets in %s\n", r.Packs, r.Assets, took.Round(time.Millisecond)); err != nil {
		return err
	}
	if r.First {
		return nil
	}
	for _, change := range []struct {
		word string
		keys []string
	}{{"new", r.New}, {"changed", r.Changed}, {"removed", r.Removed}} {
		for _, k := range change.keys {
			if _, err := fmt.Fprintf(w, "%s  %s\n", change.word, k); err != nil {
				return err
			}
		}
	}
	return nil
}

// Unprobed writes how many files a refresh kept without metadata because the
// probe could not read them, on one line, or nothing when there are none.
func Unprobed(w io.Writer, n int) error {
	switch n {
	case 0:
		return nil
	case 1:
		_, err := fmt.Fprintln(w, "kept 1 file without metadata: the probe could not read it")
		return err
	}
	_, err := fmt.Fprintf(w, "kept %d files without metadata: the probe could not read them\n", n)
	return err
}

// Unreadable writes a warning per pack a refresh could not read.
func Unreadable(w io.Writer, packs []model.Pack) error {
	for _, p := range packs {
		if _, err := fmt.Fprintf(w, "warning: %s is unreadable: %s\n", p.Key, p.Error); err != nil {
			return err
		}
	}
	return nil
}
