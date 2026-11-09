package store_test

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"burk/adapter/store"
	"burk/domain/model"
)

// TestReadDuringRefresh opens the index twice, as a refreshing burk and a
// search started meanwhile would: the second waits, it does not fail.
func TestReadDuringRefresh(t *testing.T) {
	t.Run("a_reader_during_a_write_reads_the_last_committed_index", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		writer := open(t, path)
		rows := []model.Asset{asset(kenney, "a.png", model.KindImage, 1, 1)}
		if err := writer.ReplacePack(kenney, rows); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		ctx := context.Background()
		conn, err := raw(t, path).Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if _, err := conn.ExecContext(ctx, "BEGIN IMMEDIATE"); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.ExecContext(ctx, "DELETE FROM assets"); err != nil {
			t.Fatal(err)
		}
		reader := open(t, path)
		got, err := reader.Assets(kenney.Key)
		if err != nil {
			t.Errorf("Assets during another connection's write: %v, want the last committed rows", err)
		}
		if len(got) != 1 {
			t.Errorf("Assets during another connection's write returned %d rows, want the 1 committed", len(got))
		}
		if _, err := conn.ExecContext(ctx, "ROLLBACK"); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("a_reader_during_a_writers_refresh_never_fails", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		writer := open(t, path)
		reader := open(t, path)
		packs := make([]model.Pack, 8)
		for i := range packs {
			packs[i] = model.Pack{Key: fmt.Sprintf("assets/p%d.zip", i), Name: fmt.Sprintf("p%d", i), Kind: model.PackZip, Path: fmt.Sprintf("p%d.zip", i), Size: 1}
		}
		var done atomic.Bool
		var wg sync.WaitGroup
		var readErr error
		wg.Add(1)
		go func() {
			defer wg.Done()
			for !done.Load() {
				ps, err := reader.Packs()
				if err == nil && len(ps) > 0 {
					_, err = reader.Assets(ps[0].Key)
				}
				if err != nil {
					readErr = err
					return
				}
			}
		}()
		for round := range 20 {
			for _, p := range packs {
				var rows []model.Asset
				for j := range 50 {
					rows = append(rows, asset(p, fmt.Sprintf("r%d/%d.png", round, j), model.KindImage, 1, uint32(j)))
				}
				if err := writer.ReplacePack(p, rows); err != nil {
					t.Fatalf("ReplacePack: %v", err)
				}
			}
		}
		done.Store(true)
		wg.Wait()
		if readErr != nil {
			t.Errorf("a read during the refresh failed: %v, want it to wait", readErr)
		}
	})
	t.Run("a_store_opened_during_the_first_build_waits_for_it", func(t *testing.T) {
		// a first refresh builds the index while a search opens it: the search
		// must wait for the build, not take the half-built db for an old one
		// and delete it.
		schema, err := os.ReadFile("schema.sql")
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(t.TempDir(), "index.db")
		ctx := context.Background()
		conn, err := raw(t, path).Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		for _, q := range []string{
			"PRAGMA journal_mode = wal",
			"BEGIN IMMEDIATE",
			string(schema),
			fmt.Sprintf("PRAGMA user_version = %d", store.Version),
			`INSERT INTO packs (key, name, kind, path, size) VALUES ('assets/kenney.zip', 'kenney', 'zip', 'kenney.zip', 1)`,
		} {
			if _, err := conn.ExecContext(ctx, q); err != nil {
				t.Fatalf("the first build: %v", err)
			}
		}
		type opened struct {
			s   *store.Store
			err error
		}
		got := make(chan opened, 1)
		go func() {
			s, err := store.Open(path)
			got <- opened{s, err}
		}()
		time.Sleep(300 * time.Millisecond) // let Open meet the build mid-way
		if _, err := conn.ExecContext(ctx, "COMMIT"); err != nil {
			t.Errorf("the first build could not commit: %v, want the store opened meanwhile to leave it alone", err)
		}
		r := <-got
		if r.err != nil {
			t.Fatalf("store.Open during the first build: %v, want it to wait", r.err)
		}
		t.Cleanup(func() { r.s.Close() })
		ps, err := r.s.Packs()
		if err != nil {
			t.Fatalf("Packs: %v", err)
		}
		if len(ps) != 1 || ps[0].Key != "assets/kenney.zip" {
			t.Errorf("the store opened during the first build holds packs %+v, want the build's assets/kenney.zip", ps)
		}
	})
}
