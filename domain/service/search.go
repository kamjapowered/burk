package service

import (
	"errors"
	"fmt"
	"strings"
	"unicode"

	"burk/domain/model"
)

// NewQuery returns the query of burk search's arguments: terms split into
// words wherever the index splits them, a trailing * making a word's last
// part a prefix, nothing else read as fts syntax. kind "" is every kind,
// tag "" every asset. a tag alone, with no term, is a query.
func NewQuery(terms []string, kind, tag string, limit int) (model.Query, error) {
	q := model.Query{Terms: parseTerms(terms), Limit: limit}
	if len(q.Terms) == 0 && tag == "" {
		return q, errors.New("search needs a word to look for: burk search door*, or burk search --tag ui")
	}
	if tag != "" {
		t, err := model.TagWord(tag)
		if err != nil {
			return q, fmt.Errorf("--tag: %w", err)
		}
		q.Tag = t
	}
	if limit < 1 {
		return q, fmt.Errorf("--limit %d: want at least 1", limit)
	}
	if kind != "" {
		k, err := parseKind(kind)
		if err != nil {
			return q, fmt.Errorf("--type: %w", err)
		}
		q.Kind = k
	}
	return q, nil
}

// parseTerms splits each of terms at spaces and at what is not a letter or
// a digit, as the index's tokenizer does, so that _, - and quotes split
// words and no fts syntax gets through. a field ending in * makes its last
// word a prefix.
func parseTerms(terms []string) []model.Term {
	var out []model.Term
	for _, field := range strings.Fields(strings.Join(terms, " ")) {
		words := strings.FieldsFunc(field, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsNumber(r) && !unicode.IsMark(r)
		})
		for i, w := range words {
			out = append(out, model.Term{Word: w, Prefix: i == len(words)-1 && strings.HasSuffix(field, "*")})
		}
	}
	return out
}

// parseKind returns the kind called name, or an error listing the kinds.
func parseKind(name string) (model.Kind, error) {
	var names []string
	for _, k := range model.Kinds() {
		if string(k) == name {
			return k, nil
		}
		names = append(names, string(k))
	}
	return "", fmt.Errorf("unknown kind %q: want one of %s", name, strings.Join(names, ", "))
}

// ErrNoPack is Search's error when no pack has the name or key asked for:
// the asker's mistake, not the index's.
var ErrNoPack = errors.New("no pack")

// Search returns the assets matching q in the pack whose name or key is
// pack and in every zip nested in it, at any depth, or in every pack when
// pack is "". a zip inside a folder is not nested: its key has no !/.
func (x *Index) Search(q model.Query, pack string) (model.Page, error) {
	if pack != "" {
		p, ok, err := x.findPack(pack)
		if err != nil {
			return model.Page{}, fmt.Errorf("--pack: %w", err)
		}
		if !ok {
			return model.Page{}, fmt.Errorf("--pack: %w %q: run burk packs to list them", ErrNoPack, pack)
		}
		q.Pack = p.Key
	}
	return x.index.Search(q)
}

// Found is what burk info found: an asset or a pack, the other nil.
type Found struct {
	Asset *model.AssetInfo
	Pack  *model.PackInfo
}

// Info returns the asset whose id is arg, or else the pack whose key or name
// is arg, with its assets counted by kind, its tags, and its licence: the
// confirmed one, or else the candidates. an asset's tags are its own and
// those of the packs around it; a pack's, its own.
func (x *Index) Info(arg string) (Found, error) {
	a, ok, err := x.AssetInfo(arg)
	if err != nil {
		return Found{}, err
	}
	if ok {
		return Found{Asset: &a}, nil
	}
	tags, err := x.readTags()
	if err != nil {
		return Found{}, err
	}
	p, ok, err := x.findPack(arg)
	if err != nil {
		return Found{}, err
	}
	if !ok {
		return Found{}, fmt.Errorf("no asset or pack %q: find an asset's id with burk search, a pack with burk packs", arg)
	}
	kinds, err := x.index.KindCounts(p.Key)
	if err != nil {
		return Found{}, err
	}
	info := model.PackInfo{Pack: p, Kinds: kinds, Tags: sortedWords(tags[p.Key], nil)}
	for _, n := range kinds {
		info.Assets += n
	}
	if err := x.addLicence(&info); err != nil {
		return Found{}, err
	}
	return Found{Pack: &info}, nil
}

// findPack returns the pack whose key or name is exactly nameOrKey, false
// when none is. a name several packs share is an error listing their keys,
// even when one of them is nested in another.
func (x *Index) findPack(nameOrKey string) (model.Pack, bool, error) {
	packs, err := x.index.Packs()
	if err != nil {
		return model.Pack{}, false, err
	}
	var named []model.Pack
	for _, p := range packs {
		if p.Key == nameOrKey {
			return p, true, nil
		}
		if p.Name == nameOrKey {
			named = append(named, p)
		}
	}
	switch len(named) {
	case 0:
		return model.Pack{}, false, nil
	case 1:
		return named[0], true, nil
	}
	keys := make([]string, len(named))
	for i, p := range named {
		keys[i] = p.Key
	}
	return model.Pack{}, false, fmt.Errorf("pack %q matches %d: %s: give one's key", nameOrKey, len(named), strings.Join(keys, ", "))
}
