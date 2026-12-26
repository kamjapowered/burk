package store

import (
	"strings"

	"burk/domain/model"
)

// a query with no word and no tag is every asset of its kind tag and pack. it
// never reads the fts index: a page walks assets_by_pack (or asset_tags_by_tag
// for a rare kind tag) in pack, path order and stops at the limit, and counts
// sum pack_tags, which every write and retag keeps.

// smallTagLimit is the threshold below which driving an every-asset kind-tag
// page from asset_tags_by_tag is faster than scanning assets_by_pack.
const smallTagLimit = 5000

// everyPage is the query of a page of every asset of q's kind tag and pack,
// by pack key, then path, which no two assets share, after the cursor when
// there is one, and its arguments but the limit.
func everyPage(q model.Query, after *cursor, total int) (string, []any) {
	if q.Kind != "" && q.Pack == "" && total <= smallTagLimit {
		conds := []string{`t.tag = ?`}
		args := []any{string(q.Kind)}
		if after != nil {
			conds = append(conds, `(a.pack, a.path) > (?, ?)`)
			args = append(args, after.Pack, after.Path)
		}
		return `SELECT ` + assetColumns + `, p.name, 0.0
			FROM asset_tags t
			JOIN assets a ON a.seq = t.seq
			JOIN packs p ON p.key = a.pack
			WHERE ` + strings.Join(conds, " AND ") + ` ORDER BY a.pack, a.path LIMIT ?`, args
	}
	conds := []string{`1`}
	var args []any
	if q.Kind != "" {
		conds = append(conds, `EXISTS (SELECT 1 FROM asset_tags t WHERE t.seq = a.seq AND t.tag = ?)`)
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

// everyStats returns kind-tab counts (ignoring q.Kind), non-kind tag counts
// (with q.Kind applied), and total matching assets for an every-asset query.
func (s *Store) everyStats(q model.Query) (map[model.Kind]int, map[string]int, int, error) {
	if q.Kind == "" {
		where, args := `1`, []any(nil)
		if q.Pack != "" {
			where, args = inPack(`pack`, q.Pack)
		}
		counts, tagCounts, err := s.splitTagCounts(`SELECT tag, sum(assets) FROM pack_tags WHERE `+where+` GROUP BY tag`, args...)
		if err != nil {
			return nil, nil, 0, err
		}
		packWhere, packArgs := `1`, []any(nil)
		if q.Pack != "" {
			packWhere, packArgs = inPack(`key`, q.Pack)
		}
		var total int
		if err := s.db.QueryRow(`SELECT coalesce(sum(assets), 0) FROM packs WHERE `+packWhere, packArgs...).Scan(&total); err != nil {
			return nil, nil, 0, err
		}
		return counts, tagCounts, total, nil
	}
	where, args := `tag IN (`+kindTagList+`)`, []any(nil)
	if q.Pack != "" {
		cond, more := inPack(`pack`, q.Pack)
		where += ` AND ` + cond
		args = append(args, more...)
	}
	counts, err := s.kindCounts(`SELECT tag, sum(assets) FROM pack_tags WHERE `+where+` GROUP BY tag`, args...)
	if err != nil {
		return nil, nil, 0, err
	}
	total := counts[q.Kind]
	if total == 0 && isKindTag(string(q.Kind)) {
		return counts, nil, 0, nil
	}
	tagCounts, err := s.everyKindTagCounts(q)
	if !isKindTag(string(q.Kind)) {
		total = tagCounts[string(q.Kind)]
	}
	return counts, tagCounts, total, err
}

// everyKindTagCounts returns non-kind tag counts for every-asset queries
// filtered by q.Kind (and q.Pack when set).
func (s *Store) everyKindTagCounts(q model.Query) (map[string]int, error) {
	if q.Pack == "" {
		return s.tagCounts(
			`SELECT t2.tag, count(*)
			FROM asset_tags t1
			JOIN asset_tags t2 ON t2.seq = t1.seq
			WHERE t1.tag = ? AND t2.tag NOT IN (`+kindTagList+`)
			GROUP BY t2.tag`,
			string(q.Kind),
		)
	}
	cond, more := inPack(`a.pack`, q.Pack)
	args := append([]any{string(q.Kind)}, more...)
	return s.tagCounts(
		`SELECT t2.tag, count(*)
		FROM assets a
		JOIN asset_tags t1 ON t1.seq = a.seq AND t1.tag = ?
		JOIN asset_tags t2 ON t2.seq = a.seq AND t2.tag NOT IN (`+kindTagList+`)
		WHERE `+cond+`
		GROUP BY t2.tag`,
		args...,
	)
}
