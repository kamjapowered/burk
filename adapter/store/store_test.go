package store_test

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	_ "modernc.org/sqlite"

	"burk/adapter/store"
	"burk/domain/model"
)

// open opens the store at path, failing the test on error, and closes it at
// the end of the test.
func open(t *testing.T, path string) *store.Store {
	t.Helper()
	s, err := store.Open(path)
	if err != nil {
		t.Fatalf("store.Open(%s): %v", path, err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// raw opens a second connection to the db at path, as sqlite3 or another
// burk process would.
func raw(t *testing.T, path string) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

func scalar[T any](t *testing.T, db *sql.DB, query string) T {
	t.Helper()
	var v T
	if err := db.QueryRow(query).Scan(&v); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
	return v
}

var kenney = model.Pack{Key: "assets/kenney.zip", Name: "kenney", Kind: model.PackZip, Path: "kenney.zip", Size: 4096}

// asset builds a row of pack at p, its locator and id as the design says.
func asset(pack model.Pack, p string, kind model.Kind, size int64, crc uint32) model.Asset {
	loc := pack.Key + "!/" + p
	return model.Asset{ID: model.AssetID(loc), Locator: loc, Pack: pack.Key, Path: p, Kind: kind, Size: size, CRC32: crc, HasCRC32: true}
}

func TestOpen(t *testing.T) {
	t.Run("schema_sql_is_embedded_not_read_from_the_working_folder", func(t *testing.T) {
		if _, err := os.Stat("schema.sql"); err != nil {
			t.Fatalf("adapter/store has no schema.sql: %v", err)
		}
		path := filepath.Join(t.TempDir(), "index.db")
		t.Chdir(t.TempDir())
		open(t, path)
	})
	t.Run("the_schema_has_an_fts5_table", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		open(t, path)
		n := scalar[int](t, raw(t, path), `SELECT count(*) FROM sqlite_master WHERE sql LIKE '%USING fts5%'`)
		if n == 0 {
			t.Error("no table in the schema is a virtual table using fts5")
		}
	})
	t.Run("the_fts5_table_splits_names_at_underscores", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "Audio/footstep_grass.ogg", model.KindAudio, 10, 1)}); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		db := raw(t, path)
		name := scalar[string](t, db, `SELECT name FROM sqlite_master WHERE sql LIKE '%USING fts5%' LIMIT 1`)
		n := scalar[int](t, db, `SELECT count(*) FROM "`+name+`" WHERE "`+name+`" MATCH 'footstep'`)
		if n != 1 {
			t.Errorf("fts table %s matches footstep %d times, want 1 (footstep_grass.ogg)", name, n)
		}
	})
	t.Run("the_db_runs_in_wal", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		open(t, path)
		if mode := scalar[string](t, raw(t, path), `PRAGMA journal_mode`); mode != "wal" {
			t.Errorf("journal_mode = %q, want wal", mode)
		}
	})
	t.Run("a_write_waits_for_a_busy_db_instead_of_failing", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s := open(t, path)
		ctx := context.Background()
		conn, err := raw(t, path).Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if _, err := conn.ExecContext(ctx, "BEGIN IMMEDIATE"); err != nil {
			t.Fatalf("hold the write lock: %v", err)
		}
		released := make(chan error, 1)
		go func() {
			time.Sleep(300 * time.Millisecond)
			_, err := conn.ExecContext(ctx, "COMMIT")
			released <- err
		}()
		err = s.ReplacePack(kenney, []model.Asset{asset(kenney, "a.png", model.KindImage, 1, 1)})
		if rerr := <-released; rerr != nil {
			t.Fatalf("release the write lock: %v", rerr)
		}
		if err != nil {
			t.Errorf("ReplacePack while another connection writes: %v, want it to wait (busy timeout)", err)
		}
	})
	t.Run("a_fresh_db_gets_the_schema_version", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		open(t, path)
		if v := scalar[int](t, raw(t, path), `PRAGMA user_version`); v != store.Version || v == 0 {
			t.Errorf("user_version = %d, want store.Version (%d), not 0", v, store.Version)
		}
	})
	t.Run("a_db_with_another_user_version_is_rebuilt", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		db := raw(t, path)
		for _, q := range []string{
			`CREATE TABLE stale (x)`,
			`INSERT INTO stale VALUES (1)`,
			`PRAGMA user_version = ` + strconv.Itoa(store.Version+1),
		} {
			if _, err := db.Exec(q); err != nil {
				t.Fatalf("%s: %v", q, err)
			}
		}
		db.Close()
		s := open(t, path)
		check := raw(t, path)
		if v := scalar[int](t, check, `PRAGMA user_version`); v != store.Version {
			t.Errorf("user_version = %d after Open, want %d", v, store.Version)
		}
		if n := scalar[int](t, check, `SELECT count(*) FROM sqlite_master WHERE name = 'stale'`); n != 0 {
			t.Error("the old db's table survived Open, want the db rebuilt")
		}
		if err := s.ReplacePack(kenney, []model.Asset{asset(kenney, "a.png", model.KindImage, 1, 1)}); err != nil {
			t.Errorf("ReplacePack on the rebuilt db: %v", err)
		}
	})
	t.Run("a_db_with_the_same_version_keeps_its_rows", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "index.db")
		s, err := store.Open(path)
		if err != nil {
			t.Fatal(err)
		}
		want := []model.Asset{asset(kenney, "a.png", model.KindImage, 1, 1)}
		if err := s.ReplacePack(kenney, want); err != nil {
			t.Fatalf("ReplacePack: %v", err)
		}
		if err := s.Close(); err != nil {
			t.Fatalf("Close: %v", err)
		}
		got, err := open(t, path).Assets(kenney.Key)
		if err != nil {
			t.Fatalf("Assets: %v", err)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("after reopening, Assets = %+v, want %+v", got, want)
		}
	})
}

func TestReplacePack(t *testing.T) {
	loose := model.Pack{Key: "assets", Name: "assets", Kind: model.PackLoose, Size: 30}
	t.Run("each_row_keeps_id_locator_kind_size_and_crc32", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		zipped := []model.Asset{
			asset(kenney, "Audio/footstep_grass.ogg", model.KindAudio, 2048, 0xdeadbeef),
			asset(kenney, "Sprites/tree.png", model.KindImage, 64, 0),
			asset(kenney, "Unity/kit.unitypackage", model.KindArchive, 12, 7),
		}
		unknown := asset(loose, "coupon-codes.txt", model.KindOther, 30, 0)
		unknown.HasCRC32 = false
		if err := s.ReplacePack(kenney, zipped); err != nil {
			t.Fatalf("ReplacePack(kenney): %v", err)
		}
		if err := s.ReplacePack(loose, []model.Asset{unknown}); err != nil {
			t.Fatalf("ReplacePack(loose): %v", err)
		}
		for key, want := range map[string][]model.Asset{kenney.Key: zipped, loose.Key: {unknown}} {
			got, err := s.Assets(key)
			if err != nil {
				t.Fatalf("Assets(%s): %v", key, err)
			}
			if !reflect.DeepEqual(got, want) {
				t.Errorf("Assets(%s) =\n%+v\nwant\n%+v", key, got, want)
			}
		}
	})
	t.Run("packs_keep_key_name_kind_path_and_size", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		nested := model.Pack{Key: "assets/kenney.zip!/2D assets/Foo Bar.zip", Name: "Foo Bar", Kind: model.PackZip, Path: "kenney.zip!/2D assets/Foo Bar.zip", Size: 512}
		for _, p := range []model.Pack{nested, kenney, loose} {
			if err := s.ReplacePack(p, nil); err != nil {
				t.Fatalf("ReplacePack(%s): %v", p.Key, err)
			}
		}
		got, err := s.Packs()
		if err != nil {
			t.Fatalf("Packs: %v", err)
		}
		want := []model.Pack{loose, kenney, nested}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("Packs =\n%+v\nwant, sorted by key,\n%+v", got, want)
		}
	})
	t.Run("replacing_a_pack_replaces_all_its_rows", func(t *testing.T) {
		s := open(t, filepath.Join(t.TempDir(), "index.db"))
		a := asset(kenney, "a.png", model.KindImage, 1, 1)
		b := asset(kenney, "b.png", model.KindImage, 2, 2)
		if err := s.ReplacePack(kenney, []model.Asset{a, b}); err != nil {
			t.Fatalf("first ReplacePack: %v", err)
		}
		bigger := kenney
		bigger.Size = 8192
		a.Size = 3
		if err := s.ReplacePack(bigger, []model.Asset{a}); err != nil {
			t.Fatalf("second ReplacePack, with an id the pack already held: %v", err)
		}
		got, err := s.Assets(kenney.Key)
		if err != nil {
			t.Fatalf("Assets: %v", err)
		}
		if want := []model.Asset{a}; !reflect.DeepEqual(got, want) {
			t.Errorf("Assets = %+v, want only %+v", got, want)
		}
		packs, err := s.Packs()
		if err != nil {
			t.Fatalf("Packs: %v", err)
		}
		bigger.Assets = 1 // the count of the assets written, not the field's
		if want := []model.Pack{bigger}; !reflect.DeepEqual(packs, want) {
			t.Errorf("Packs = %+v, want %+v", packs, want)
		}
	})
}

func TestDuplicateID(t *testing.T) {
	other := model.Pack{Key: "assets/other.zip", Name: "other", Kind: model.PackZip, Path: "other.zip", Size: 10}
	a := asset(kenney, "a.png", model.KindImage, 1, 1)
	// twin collides with a, as two locators whose hashes share 10 characters.
	twin := func(pack model.Pack, p string) model.Asset {
		x := asset(pack, p, model.KindImage, 2, 2)
		x.ID = a.ID
		return x
	}
	cases := []struct {
		name   string
		before []model.Asset // written to kenney first
		pack   model.Pack
		write  []model.Asset // then written to pack, and must fail whole
	}{
		{"a_duplicate_id_in_one_pack_fails_naming_both_locators",
			nil, kenney, []model.Asset{a, twin(kenney, "twin.png")}},
		{"a_duplicate_id_across_packs_fails_naming_both_locators",
			[]model.Asset{a}, other, []model.Asset{asset(other, "fine.png", model.KindImage, 4, 4), twin(other, "b.png")}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := open(t, filepath.Join(t.TempDir(), "index.db"))
			if c.before != nil {
				if err := s.ReplacePack(kenney, c.before); err != nil {
					t.Fatalf("ReplacePack(%s): %v", kenney.Key, err)
				}
			}
			err := s.ReplacePack(c.pack, c.write)
			if err == nil {
				t.Fatal("ReplacePack with a duplicate id succeeded, want an error")
			}
			for _, loc := range []string{a.Locator, c.write[len(c.write)-1].Locator} {
				if !strings.Contains(err.Error(), loc) {
					t.Errorf("the error %q does not name %s", err, loc)
				}
			}
			got, err := s.Assets(c.pack.Key)
			if err != nil {
				t.Fatalf("Assets(%s): %v", c.pack.Key, err)
			}
			if len(got) != 0 {
				t.Errorf("Assets(%s) = %+v after the failed write, want none: a pack is written in one transaction", c.pack.Key, got)
			}
		})
	}
}

func TestFreshIndexHidesDotfiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "index.db")
	open(t, path)
	if got := scalar[int](t, raw(t, path), `SELECT hide_dotfiles FROM index_settings`); got != 1 {
		t.Errorf("fresh index_settings.hide_dotfiles = %d, want 1", got)
	}
}
