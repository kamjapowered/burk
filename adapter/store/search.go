package store

import (
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"burk/domain/model"
)

// assetColumns are the columns scanAsset reads, of assets as a.
const assetColumns = `a.id, a.locator, a.pack, a.path, a.kind, a.size, a.crc32, a.width, a.height, a.duration_ms, a.metadata`

// Search returns the assets matching q, at most q.Limit of them, starting
// after q.After, how many matched in all, and how many of each kind matched
// with q.Kind ignored. a query with words or a tag is sorted by fts rank,
// then path, then id; one with neither is every asset of its kind and pack,
// sorted by pack key, then path (every.go). pages are keyset on
// that order: Next holds the last hit's rank, pack, path and id, and the
// index's generation, and is "" when no hit follows. a cursor of another
// generation is model.ErrStaleCursor: a write since moved every rank, so
// paging on would skip or repeat hits.
func (s *Store) Search(q model.Query) (model.Page, error) {
	var page model.Page
	every := matchExpr(q) == ""
	gen, err := s.generation()
	if err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	var after *cursor
	if q.After != "" {
		c, err := decodeCursor(q.After, every)
		if err != nil {
			return page, err
		}
		if c.Gen != gen {
			return page, staleCursor(q.After)
		}
		after = &c
	}
	if every {
		page.Counts, err = s.everyCounts(q)
	} else {
		page.Counts, err = s.searchCounts(q)
	}
	if err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	for k, n := range page.Counts {
		if q.Kind == "" || k == q.Kind {
			page.Total += n
		}
	}
	if page.Total == 0 {
		return page, nil
	}
	query, args := searchPage(q, after)
	if every {
		query, args = everyPage(q, after)
	}
	// one hit more than the page holds says whether a page follows it.
	rows, err := s.db.Query(query, append(args, q.Limit+1)...)
	if err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	defer rows.Close()
	var last cursor
	for rows.Next() {
		var h model.Hit
		var rank float64
		if err := scanAsset(rows, &h.Asset, &h.PackName, &rank); err != nil {
			return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
		}
		if len(page.Hits) == q.Limit {
			page.Next = last.encode()
			break
		}
		page.Hits = append(page.Hits, h)
		last = cursor{Gen: gen, Rank: rank, Pack: h.Pack, Path: h.Path, ID: h.ID}
	}
	if err := rows.Err(); err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	// a write between the generation's read and the page's: the page may
	// mix the two, so a cursor fails as stale; a first page stands, its
	// next already stale.
	now, err := s.generation()
	if err != nil {
		return page, fmt.Errorf("search %s: %w", matchExpr(q), err)
	}
	if after != nil && now != gen {
		return model.Page{}, staleCursor(q.After)
	}
	return page, nil
}

// searchPage is the query of a page of q's hits, by rank, path and id,
// after the cursor when there is one, and its arguments but the limit.
func searchPage(q model.Query, after *cursor) (string, []any) {
	where, args := searchWhere(q)
	keyset := ""
	if after != nil {
		keyset = `WHERE (r, path, id) > (?, ?, ?)`
		args = append(args, after.Rank, after.Path, after.ID)
	}
	return `SELECT * FROM (SELECT ` + assetColumns + `, p.name, assets_fts.rank AS r FROM ` + ftsFrom + `
		JOIN packs p ON p.key = a.pack
		WHERE ` + where + `) ` + keyset + ` ORDER BY r, path, id LIMIT ?`, args
}

// searchCounts is how many assets match q, by kind, its kind ignored: one
// grouped count over the match, so the total and every kind tab cost one
// query. a kind none matched is absent.
func (s *Store) searchCounts(q model.Query) (map[model.Kind]int, error) {
	q.Kind = ""
	where, args := searchWhere(q)
	return s.kindCounts(`SELECT a.kind, count(*) FROM `+ftsFrom+` WHERE `+where+` GROUP BY a.kind`, args...)
}

// kindCounts runs query, which gives a kind and a count a row, into a map.
func (s *Store) kindCounts(query string, args ...any) (map[model.Kind]int, error) {
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := map[model.Kind]int{}
	for rows.Next() {
		var kind string
		var n int
		if err := rows.Scan(&kind, &n); err != nil {
			return nil, err
		}
		counts[model.Kind(kind)] = n
	}
	return counts, rows.Err()
}

// generation is the index's generation now.
func (s *Store) generation() (int64, error) {
	var n int64
	if err := s.db.QueryRow(`SELECT n FROM generation`).Scan(&n); err != nil {
		return 0, fmt.Errorf("read the index's generation: %w", err)
	}
	return n, nil
}

// staleCursor is the error of an After from an older generation.
func staleCursor(after string) error {
	return fmt.Errorf("after %q: %w: the index changed since that page: search again from the first page", after, model.ErrStaleCursor)
}

// cursor is where a page ends: its last hit's rank, pack, path and id, the
// search's orders, in the index's generation then. it travels as base64 of
// its json, opaque to the asker.
type cursor struct {
	Gen  int64   `json:"g"`
	Rank float64 `json:"r"`
	Pack string  `json:"k"`
	Path string  `json:"p"`
	ID   string  `json:"i"`
}

// encode is c as the Next of a page.
func (c cursor) encode() string {
	b, _ := json.Marshal(c) // numbers and strings always marshal
	return base64.RawURLEncoding.EncodeToString(b)
}

// decodeCursor reads an After back into its cursor: model.ErrBadCursor
// when it is no Next a page gave, or, for every asset, one with no pack.
func decodeCursor(after string, every bool) (cursor, error) {
	var c cursor
	b, err := base64.RawURLEncoding.DecodeString(after)
	if err == nil {
		err = json.Unmarshal(b, &c)
	}
	if err != nil || c.ID == "" || (every && c.Pack == "") {
		return c, fmt.Errorf("after %q: %w: pass the next of the page before", after, model.ErrBadCursor)
	}
	return c, nil
}

// ftsFrom is what a search with words or a tag reads: the fts index, and
// the assets it ranks.
const ftsFrom = `assets_fts JOIN assets a ON a.seq = assets_fts.rowid`

// searchWhere is the WHERE clause of a search with words or a tag, and its
// arguments. the match leads: the + on kind and pack keeps sqlite from
// walking assets_by_kind or assets_by_pack instead, which for a large pack
// reads every one of its assets to find a dozen.
func searchWhere(q model.Query) (string, []any) {
	conds := []string{`assets_fts MATCH ?`}
	args := []any{matchExpr(q)}
	if q.Kind != "" {
		conds = append(conds, `+a.kind = ?`)
		args = append(args, string(q.Kind))
	}
	if q.Pack != "" {
		cond, more := inPack(`+a.pack`, q.Pack)
		conds = append(conds, cond)
		args = append(args, more...)
	}
	return strings.Join(conds, " AND "), args
}

// inPack is the condition that column is the pack key or a pack nested in
// it, and its arguments. a nested key is in [key!/, key!0), as '0' follows
// '/'; the bounds [key, key!0) hold both, so an index on column serves the
// condition in its order. a range of bytes, not LIKE, so no _ or % in the
// key is a wildcard.
func inPack(column, key string) (string, []any) {
	return `(` + column + ` >= ? AND ` + column + ` < ? AND (` + column + ` = ? OR ` + column + ` >= ?))`,
		[]any{key, key + "!0", key, key + "!/"}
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
	if len(q.Tags) > 0 {
		parts = append(parts, "tags : "+quote(q.Tags[0]))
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
	counts, err := s.kindCounts(`SELECT kind, assets FROM pack_kinds WHERE pack = ?`, key)
	if err != nil {
		return nil, fmt.Errorf("count the kinds of %s: %w", key, err)
	}
	return counts, nil
}

// scanAsset reads assetColumns, then extra, from row into a.
func scanAsset(row interface{ Scan(...any) error }, a *model.Asset, extra ...any) error {
	var kind string
	var crc, width, height, ms sql.NullInt64
	var md string
	dest := append([]any{&a.ID, &a.Locator, &a.Pack, &a.Path, &kind, &a.Size, &crc, &width, &height, &ms, &md}, extra...)
	if err := row.Scan(dest...); err != nil {
		return err
	}
	a.Kind = model.Kind(kind)
	a.CRC32, a.HasCRC32 = uint32(crc.Int64), crc.Valid
	var err error
	a.Meta, err = meta(width, height, ms, md)
	return err
}
