package store

import "burk/domain/model"

// kindTagList is the SQL list of the six file-type kind tags.
const kindTagList = `'image', 'audio', 'font', 'model', 'archive', 'other'`

// isKindTag reports whether tag is one of the six file-type kind tags.
func isKindTag(tag string) bool {
	switch model.Kind(tag) {
	case model.KindImage, model.KindAudio, model.KindFont, model.KindModel, model.KindArchive, model.KindOther:
		return true
	}
	return false
}

// searchStats returns kind-tab counts (ignoring q.Kind), non-kind tag counts
// (with q.Kind applied), and total matching assets for an FTS query.
func (s *Store) searchStats(q model.Query) (map[model.Kind]int, map[string]int, int, error) {
	noKind := q
	noKind.Kind = ""
	from, where, args := ftsBase(noKind)
	if q.Kind == "" {
		counts, tagCounts, err := s.splitTagCounts(
			`SELECT t.tag, count(*) FROM `+from+` JOIN asset_tags t ON t.seq = assets_fts.rowid WHERE `+where+` GROUP BY t.tag`,
			args...,
		)
		if err != nil {
			return nil, nil, 0, err
		}
		if len(counts) == 0 && len(tagCounts) == 0 {
			return counts, tagCounts, 0, nil
		}
		var total int
		if err := s.db.QueryRow(`SELECT count(*) FROM `+from+` WHERE `+where, args...).Scan(&total); err != nil {
			return nil, nil, 0, err
		}
		return counts, tagCounts, total, nil
	}
	counts, err := s.kindCounts(
		`SELECT t.tag, count(*) FROM `+from+` JOIN asset_tags t ON t.seq = assets_fts.rowid WHERE `+where+` AND t.tag IN (`+kindTagList+`) GROUP BY t.tag`,
		args...,
	)
	if err != nil {
		return nil, nil, 0, err
	}
	total := counts[q.Kind]
	if total == 0 {
		return counts, nil, 0, nil
	}
	tagArgs := append([]any{string(q.Kind)}, args...)
	tagCounts, err := s.tagCounts(
		`SELECT t.tag, count(*) FROM `+from+`
		JOIN asset_tags k ON k.seq = assets_fts.rowid AND k.tag = ?
		JOIN asset_tags t ON t.seq = assets_fts.rowid AND t.tag NOT IN (`+kindTagList+`)
		WHERE `+where+` GROUP BY t.tag`,
		tagArgs...,
	)
	return counts, tagCounts, total, err
}

// ftsBase returns the FROM, WHERE, and args for an FTS query without q.Kind,
// skipping the join to assets when q.Pack is empty so count queries stay index-only.
func ftsBase(q model.Query) (string, string, []any) {
	if q.Pack == "" {
		return `assets_fts`, `assets_fts MATCH ?`, []any{matchExpr(q)}
	}
	where, args := searchWhere(q)
	return ftsFrom, where, args
}

// splitTagCounts runs query returning (tag, count) rows and splits them into
// kind-tab counts and non-kind tag counts.
func (s *Store) splitTagCounts(query string, args ...any) (map[model.Kind]int, map[string]int, error) {
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	counts := map[model.Kind]int{}
	tagCounts := map[string]int{}
	for rows.Next() {
		var tag string
		var n int
		if err := rows.Scan(&tag, &n); err != nil {
			return nil, nil, err
		}
		if isKindTag(tag) {
			counts[model.Kind(tag)] = n
		} else {
			tagCounts[tag] = n
		}
	}
	return counts, tagCounts, rows.Err()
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

// tagCounts runs query, which gives a tag and a count a row, into a map.
func (s *Store) tagCounts(query string, args ...any) (map[string]int, error) {
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	counts := map[string]int{}
	for rows.Next() {
		var tag string
		var n int
		if err := rows.Scan(&tag, &n); err != nil {
			return nil, err
		}
		counts[tag] = n
	}
	return counts, rows.Err()
}
