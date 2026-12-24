package conf

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"syscall"
	"testing"

	"burk/domain/model"
)

func TestShortlistFileUpdate(t *testing.T) {
	t.Run("concurrent_updates_all_end_up_in_the_file", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "burk", "shortlists.json")
		const n = 20
		var wg sync.WaitGroup
		errs := make([]error, n)
		for i := range n {
			wg.Go(func() {
				errs[i] = ShortlistFile(path).Update(func(l map[string]model.Shortlist) error {
					l[fmt.Sprintf("list-%02d", i)] = shortlists["rain"]
					return nil
				})
			})
		}
		wg.Wait()
		for i, err := range errs {
			if err != nil {
				t.Errorf("Update %d: %v", i, err)
			}
		}
		got, err := ReadShortlists(path)
		if err != nil || len(got) != n {
			t.Errorf("shortlists.json holds %d shortlists, %v; want %d", len(got), err, n)
		}
	})
	t.Run("update_holds_an_exclusive_flock_on_the_lock_file", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "shortlists.json")
		ran := false
		err := ShortlistFile(path).Update(func(map[string]model.Shortlist) error {
			ran = true
			f, err := os.Open(path + ".lock")
			if err != nil {
				t.Errorf("no lock file during Update: %v", err)
				return nil
			}
			defer f.Close()
			err = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
			if !errors.Is(err, syscall.EWOULDBLOCK) {
				t.Errorf("flock during Update = %v, want it held", err)
			}
			return nil
		})
		if err != nil || !ran {
			t.Errorf("Update = %v, change ran %v", err, ran)
		}
	})
	t.Run("a_failed_change_writes_nothing_and_returns_its_error", func(t *testing.T) {
		path := writtenShortlists(t)
		refused := errors.New("refused")
		err := ShortlistFile(path).Update(func(l map[string]model.Shortlist) error {
			delete(l, "rain")
			return refused
		})
		if !errors.Is(err, refused) {
			t.Errorf("Update = %v, want the change's error", err)
		}
		if got := fileText(t, path); got != shortlistsJSON {
			t.Errorf("shortlists.json after a failed change holds\n%s", got)
		}
	})
}
