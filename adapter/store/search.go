package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"burk/domain/model"
)

// assetColumns are the columns scanAsset reads, of assets as a.
const assetColumns = `a.id, a.locator, a.pack, a.path, a.kind, a.size, a.crc32, a.width, a.height, a.duration_ms`

// Search returns the assets matching q, sorted by fts rank then path, at most
// q.Limit, and how many matched in all.
func (s *Store) Search(q model.Query) (model.Page, error) {
	var page model.Page
	where, args := searchWhere(q)
	// with no filter, the count reads the fts index alone, without assets.
	count := `SELECT count(*) FROM assets_fts WHERE assets_fts MATCH ?`
	if len(args) > 1 {
		count = `SELECT count(*) FROM assets_fts JOIN assets a ON a.seq = assets_fts.rowid WHERE ` + where
	}
	if err := s.db.QueryRow(count, args...).Scan(&page.Total); err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	if page.Total == 0 {
		return page, nil
	}
	rows, err := s.db.Query(`SELECT `+assetColumns+`, p.name FROM assets_fts
		JOIN assets a ON a.seq = assets_fts.rowid
		JOIN packs p ON p.key = a.pack
		WHERE `+where+` ORDER BY assets_fts.rank, a.path, a.id LIMIT ?`, append(args, q.Limit)...)
	if err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	defer rows.Close()
	for rows.Next() {
		var h model.Hit
		if err := scanAsset(rows, &h.Asset, &h.PackName); err != nil {
			return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
		}
		page.Hits = append(page.Hits, h)
	}
	if err := rows.Err(); err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	return page, nil
}

// searchWhere is the WHERE clause of q and its arguments.
func searchWhere(q model.Query) (string, []any) {
	where := []string{`assets_fts MATCH ?`}
	args := []any{matchExpr(q)}
	if q.Kind != "" {
		where = append(where, `a.kind = ?`)
		args = append(args, string(q.Kind))
	}
	if q.Pack != "" {
		// the pack, or a pack nested in it: a key in [key!/, key!0), as '0'
		// follows '/'. a range of bytes, not LIKE, so no _ or % in the key
		// is a wildcard, and assets_by_pack can serve it.
		where = append(where, `(a.pack = ? OR (a.pack >= ? AND a.pack < ?))`)
		args = append(args, q.Pack, q.Pack+"!/", q.Pack+"!0")
	}
	return strings.Join(where, " AND "), args
}

// matchExpr is the fts5 expression of q: each term's word quoted, so nothing
// in it is fts syntax, a prefix term followed by *, and q's tag as a whole
// word of the tags column, all joined by AND.
func matchExpr(q model.Query) string {
	parts := make([]string, 0, len(q.Terms)+1)
	for _, t := range q.Terms {
		p := quote(t.Word)
		if t.Prefix {
			p += "*"
		}
		parts = append(parts, p)
	}
	if q.Tag != "" {
		parts = append(parts, "tags : "+quote(q.Tag))
	}
	return strings.Join(parts, " AND ")
}

// quote is word as an fts5 string.
func quote(word string) string {
	return `"` + strings.ReplaceAll(word, `"`, `""`) + `"`
}

// Asset returns the asset with id; false when the index holds none.
func (s *Store) Asset(id string) (model.Asset, bool, error) {
	var a model.Asset
	row := s.db.QueryRow(`SELECT `+assetColumns+` FROM assets a WHERE a.id = ?`, id)
	err := scanAsset(row, &a)
	if errors.Is(err, sql.ErrNoRows) {
		return a, false, nil
	}
	if err != nil {
		return a, false, fmt.Errorf("read asset %s: %w", id, err)
	}
	return a, true, nil
}

// KindCounts returns how many assets of each kind the pack with key holds.
func (s *Store) KindCounts(key string) (map[model.Kind]int, error) {
	rows, err := s.db.Query(`SELECT kind, count(*) FROM assets WHERE pack = ? GROUP BY kind`, key)
	if err != nil {
		return nil, fmt.Errorf("count the kinds of %s: %w", key, err)
	}
	defer rows.Close()
	counts := map[model.Kind]int{}
	for rows.Next() {
		var kind string
		var n int
		if err := rows.Scan(&kind, &n); err != nil {
			return nil, fmt.Errorf("count the kinds of %s: %w", key, err)
		}
		counts[model.Kind(kind)] = n
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("count the kinds of %s: %w", key, err)
	}
	return counts, nil
}

// scanAsset reads assetColumns, then extra, from row into a.
func scanAsset(row interface{ Scan(...any) error }, a *model.Asset, extra ...any) error {
	var kind string
	var crc, width, height, ms sql.NullInt64
	dest := append([]any{&a.ID, &a.Locator, &a.Pack, &a.Path, &kind, &a.Size, &crc, &width, &height, &ms}, extra...)
	if err := row.Scan(dest...); err != nil {
		return err
	}
	a.Kind = model.Kind(kind)
	a.CRC32, a.HasCRC32 = uint32(crc.Int64), crc.Valid
	a.Meta = meta(width, height, ms)
	return nil
}
