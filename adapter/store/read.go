package store

import (
	"database/sql"
	"fmt"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// Packs returns every pack, sorted by key, each with the count of its own
// assets that its last write stored.
func (s *Store) Packs() ([]model.Pack, error) {
	rows, err := s.db.Query(`SELECT key, name, kind, path, size, assets, error FROM packs ORDER BY key`)
	if err != nil {
		return nil, fmt.Errorf("list packs: %w", err)
	}
	defer rows.Close()
	var out []model.Pack
	for rows.Next() {
		var p model.Pack
		var kind string
		if err := rows.Scan(&p.Key, &p.Name, &kind, &p.Path, &p.Size, &p.Assets, &p.Error); err != nil {
			return nil, fmt.Errorf("list packs: %w", err)
		}
		p.Kind = model.PackKind(kind)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list packs: %w", err)
	}
	return out, nil
}

// Assets returns the assets of the pack whose key is pack, sorted by path.
func (s *Store) Assets(pack string) ([]model.Asset, error) {
	return s.assetsOf(pack, `ORDER BY a.path`)
}

// Samples returns at most n assets of the pack whose key is pack, its images
// first, each part by path. each part is read off an index up to its limit:
// one sort by kind would read the whole pack.
func (s *Store) Samples(pack string, n int) ([]model.Asset, error) {
	out, err := s.assetsOf(pack, `AND a.kind = ? ORDER BY a.path LIMIT ?`, string(model.KindImage), n)
	if err != nil || len(out) == n {
		return out, err
	}
	rest, err := s.assetsOf(pack, `AND a.kind != ? ORDER BY a.path LIMIT ?`, string(model.KindImage), n-len(out))
	return append(out, rest...), err
}

// assetsOf returns the assets of the pack whose key is pack that rest, the
// sql after its condition, keeps, in the order it gives.
func (s *Store) assetsOf(pack, rest string, args ...any) ([]model.Asset, error) {
	rows, err := s.db.Query(`SELECT `+assetColumns+` FROM assets a WHERE a.pack = ? `+rest, append([]any{pack}, args...)...)
	if err != nil {
		return nil, fmt.Errorf("list assets of %s: %w", pack, err)
	}
	defer rows.Close()
	var out []model.Asset
	for rows.Next() {
		var a model.Asset
		if err := scanAsset(rows, &a); err != nil {
			return nil, fmt.Errorf("list assets of %s: %w", pack, err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list assets of %s: %w", pack, err)
	}
	return out, nil
}

// Paths returns the paths of the assets of the pack whose key is pack,
// sorted.
func (s *Store) Paths(pack string) ([]string, error) {
	rows, err := s.db.Query(`SELECT path FROM assets WHERE pack = ? ORDER BY path`, pack)
	if err != nil {
		return nil, fmt.Errorf("list paths of %s: %w", pack, err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, fmt.Errorf("list paths of %s: %w", pack, err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list paths of %s: %w", pack, err)
	}
	return out, nil
}

// Stamps returns every pack's key and stamp, and the files of the folders
// and loose packs.
func (s *Store) Stamps() (port.Stored, error) {
	st := port.Stored{Packs: map[string]port.Stamp{}, Files: map[string]map[string]port.StoredFile{}}
	if err := s.db.QueryRow(`SELECT hide_dotfiles FROM index_settings`).Scan(&st.HideDotfiles); err != nil {
		return st, fmt.Errorf("read the indexing settings: %w", err)
	}
	rows, err := s.db.Query(`SELECT key, size, mtime FROM packs`)
	if err != nil {
		return st, fmt.Errorf("read the stamps: %w", err)
	}
	for rows.Next() {
		var key string
		var size int64
		var mtime sql.NullInt64
		if err := rows.Scan(&key, &size, &mtime); err != nil {
			rows.Close()
			return st, fmt.Errorf("read the stamps: %w", err)
		}
		st.Packs[key] = port.Stamp{Size: size, ModTime: fromUnixNano(mtime)}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return st, fmt.Errorf("read the stamps: %w", err)
	}
	// IN, not a join: sqlite would scan every asset for the join.
	rows, err = s.db.Query(`SELECT pack, path, size, mtime, crc32, width, height, duration_ms, metadata FROM assets WHERE pack IN (SELECT key FROM packs WHERE kind != 'zip')`)
	if err != nil {
		return st, fmt.Errorf("read the stamps: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var pack, path string
		var f port.StoredFile
		var mtime, crc, width, height, ms sql.NullInt64
		var md string
		if err := rows.Scan(&pack, &path, &f.Size, &mtime, &crc, &width, &height, &ms, &md); err != nil {
			return st, fmt.Errorf("read the stamps: %w", err)
		}
		f.ModTime = fromUnixNano(mtime)
		f.CRC32, f.HasCRC32 = uint32(crc.Int64), crc.Valid
		if f.Meta, err = meta(width, height, ms, md); err != nil {
			return st, fmt.Errorf("read the stamps: %w", err)
		}
		if st.Files[pack] == nil {
			st.Files[pack] = map[string]port.StoredFile{}
		}
		st.Files[pack][path] = f
	}
	if err := rows.Err(); err != nil {
		return st, fmt.Errorf("read the stamps: %w", err)
	}
	return st, nil
}

// Counts returns how many packs and assets the index holds.
func (s *Store) Counts() (packs, assets int, err error) {
	if err := s.db.QueryRow(`SELECT count(*), coalesce(sum(assets), 0) FROM packs`).Scan(&packs, &assets); err != nil {
		return 0, 0, fmt.Errorf("count the index: %w", err)
	}
	return packs, assets, nil
}

// meta is the metadata a row holds: null and empty columns are unknown, zero.
func meta(width, height, ms sql.NullInt64, metadata string) (model.Meta, error) {
	md, err := decodeMetadata(metadata)
	return model.Meta{Width: int(width.Int64), Height: int(height.Int64), Duration: time.Duration(ms.Int64) * time.Millisecond, Metadata: md}, err
}

// fromUnixNano is the time n holds, or the zero time for null.
func fromUnixNano(n sql.NullInt64) time.Time {
	if !n.Valid {
		return time.Time{}
	}
	return time.Unix(0, n.Int64)
}
