package store

import (
	"strings"

	"burk/domain/model"
)

// a query with no word and no tag is every asset of its kind and pack. it
// never reads the fts index: a page walks assets_by_pack, or assets_by_kind
// for a kind, in their order and stops at the limit, and the counts are
// sums of pack_kinds, which every write of a pack keeps. so listing the
// whole collection costs what a page and a hundred packs cost, not a scan.

// everyPage is the query of a page of every asset of q's kind and pack, by
// pack key, then path, which no two assets share, after the cursor when there is one, and its
// arguments but the limit.
func everyPage(q model.Query, after *cursor) (string, []any) {
	conds := []string{`1`}
	var args []any
	if q.Kind != "" {
		conds = append(conds, `a.kind = ?`)
		args = append(args, string(q.Kind))
	}
	if q.Pack != "" {
		cond, more := inPack(`a.pack`, q.Pack)
		conds = append(conds, cond)
		args = append(args, more...)
	}
	if after != nil {
		conds = append(conds, `(a.pack, a.path) > (?, ?)`)
		args = append(args, after.Pack, after.Path)
	}
	return `SELECT ` + assetColumns + `, p.name, 0.0 FROM assets a JOIN packs p ON p.key = a.pack
		WHERE ` + strings.Join(conds, " AND ") + ` ORDER BY a.pack, a.path LIMIT ?`, args
}

// everyCounts is how many assets of q's pack there are, by kind, its kind
// ignored: the pack's and its nested packs' counts of pack_kinds, summed.
// a kind with none is absent.
func (s *Store) everyCounts(q model.Query) (map[model.Kind]int, error) {
	where, args := `1`, []any(nil)
	if q.Pack != "" {
		where, args = inPack(`pack`, q.Pack)
	}
	return s.kindCounts(`SELECT kind, sum(assets) FROM pack_kinds WHERE `+where+` GROUP BY kind`, args...)
}
