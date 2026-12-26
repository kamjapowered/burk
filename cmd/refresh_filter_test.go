package cmd

import (
	"fmt"
	"path/filepath"
	"testing"
	"time"

	"burk/domain/model"
	"burk/domain/service"
	"burk/testkit"
)

func TestWaitingRefreshReadsTheFilterAfterAcquiringItsLock(t *testing.T) {
	home := isolate(t)
	root := filepath.Join(home, "assets")
	testkit.WriteFiles(t, root, testkit.File{Path: "keep.png", Data: []byte("visible")}, testkit.File{Path: ".hidden.png", Data: []byte("hidden")})
	writeConfig(t, home, fmt.Sprintf(`{"roots":[%q],"hide_dotfiles":false}`, root))
	roots, err := model.NewRoots([]string{root})
	if err != nil {
		t.Fatal(err)
	}
	st, err := openIndex(roots)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	unlock, err := st.LockRefresh()
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if unlock != nil {
			unlock()
		}
	}()
	started := make(chan struct{})
	result := make(chan error, 1)
	go func() {
		result <- withIndex(roots, func(x *service.Index) error {
			close(started)
			done, err := x.Run(roots, false)
			if err == nil && done.Assets != 1 {
				return fmt.Errorf("indexed %d assets, want 1", done.Assets)
			}
			return err
		})
	}()
	select {
	case <-started:
	case err := <-result:
		t.Fatalf("refresh starting: %v", err)
	case <-time.After(5 * time.Second):
		t.Fatal("refresh did not start")
	}
	writeConfig(t, home, fmt.Sprintf(`{"roots":[%q],"hide_dotfiles":true}`, root))
	if err := unlock(); err != nil {
		t.Fatal(err)
	}
	unlock = nil
	select {
	case err := <-result:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("refresh did not finish")
	}
	stored, err := st.Stamps()
	if err != nil || !stored.HideDotfiles {
		t.Errorf("indexed hide_dotfiles = %t, %v, want true", stored.HideDotfiles, err)
	}
}
