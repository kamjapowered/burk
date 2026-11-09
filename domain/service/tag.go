package service

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"

	"burk/domain/model"
	"burk/domain/port"
)

// WithTags makes x read and write the owner's tags in tags. without it, x
// knows no tag.
func (x *Index) WithTags(tags port.Tags) *Index {
	x.tags = tags
	return x
}

// ErrBadTag is what Tag's errors about its words match: none given, one
// that is not a tag word, or one to remove that the key does not hold. the
// message is the one under it, unchanged.
var ErrBadTag = errors.New("bad tag")

// badTag is err, matching ErrBadTag too.
type badTag struct{ err error }

func (e badTag) Error() string   { return e.err.Error() }
func (e badTag) Unwrap() []error { return []error{e.err, ErrBadTag} }

// Tagged is what burk tag changed: an asset or a pack, the other nil, and
// the words its own key holds after the change, sorted.
type Tagged struct {
	Asset *model.Asset
	Pack  *model.Pack
	Tags  []string
}

// Tag adds words to the tags of the asset whose id is arg, or else of the
// pack whose key or name is arg; with remove, it removes them. every word
// must be a tag word and, with remove, one the key holds, or nothing is
// written. the index's search terms follow at once.
func (x *Index) Tag(arg string, words []string, remove bool) (Tagged, error) {
	if len(words) == 0 && remove {
		return Tagged{}, badTag{fmt.Errorf("burk tag --remove needs a word to remove: burk tag %s ui --remove", arg)}
	}
	if len(words) == 0 {
		return Tagged{}, badTag{fmt.Errorf("burk tag needs a word to add: burk tag %s ui", arg)}
	}
	norm := make([]string, len(words))
	for i, w := range words {
		t, err := model.TagWord(w)
		if err != nil {
			return Tagged{}, badTag{err}
		}
		norm[i] = t
	}
	var done Tagged
	var key string
	a, ok, err := x.index.Asset(arg)
	if err != nil {
		return Tagged{}, err
	}
	if ok {
		done.Asset, key = &a, a.Locator
	} else {
		p, ok, err := x.findPack(arg)
		if err != nil {
			return Tagged{}, err
		}
		if !ok {
			return Tagged{}, fmt.Errorf("no asset or pack %q: find an asset's id with burk search, a pack with burk packs", arg)
		}
		done.Pack, key = &p, p.Key
	}
	err = x.tags.Update(func(tags map[string][]string) error {
		var after []string
		if remove {
			if err := missingWord(tags, key, done.Asset, norm); err != nil {
				return badTag{err}
			}
			after = slices.DeleteFunc(slices.Clone(tags[key]), func(w string) bool { return slices.Contains(norm, w) })
		} else {
			after = sortedWords(tags[key], norm)
		}
		if len(after) == 0 {
			delete(tags, key)
		} else {
			tags[key] = after
		}
		done.Tags = after
		return nil
	})
	if err != nil {
		return Tagged{}, err
	}
	tags, err := x.tags.Read()
	if err != nil {
		return Tagged{}, err
	}
	return done, x.retag(tags)
}

// missingWord is an error naming the first of words the key's tags lack,
// nil when it holds them all. for an asset, a word of a pack around it says
// to remove it from that pack.
func missingWord(tags map[string][]string, key string, a *model.Asset, words []string) error {
	for _, w := range words {
		if slices.Contains(tags[key], w) {
			continue
		}
		if a != nil {
			for _, p := range packAndAncestors(a.Pack) {
				if slices.Contains(tags[p], w) {
					return fmt.Errorf("%q is a tag of the pack %s, not of the asset: burk tag %s %s --remove", w, p, p, w)
				}
			}
		}
		return fmt.Errorf("%q is not a tag of %s: run burk info %s to see its tags", w, key, key)
	}
	return nil
}

// readTags returns the owner's tags, none without WithTags.
func (x *Index) readTags() (map[string][]string, error) {
	if x.tags == nil {
		return map[string][]string{}, nil
	}
	return x.tags.Read()
}

// assetTags are the words of the asset a's locator and of its pack and the
// packs it is nested in, sorted and de-duplicated.
func assetTags(tags map[string][]string, a model.Asset) []string {
	words := slices.Clone(tags[a.Locator])
	for _, p := range packAndAncestors(a.Pack) {
		words = append(words, tags[p]...)
	}
	return sortedWords(words, nil)
}

// inheritedTags are the words a has from its pack and the packs it is
// nested in, each once with the closest pack holding it, sorted by word.
func inheritedTags(tags map[string][]string, a model.Asset) []model.PackTag {
	var out []model.PackTag
	for _, p := range packAndAncestors(a.Pack) {
		for _, w := range tags[p] {
			if !slices.ContainsFunc(out, func(t model.PackTag) bool { return t.Word == w }) {
				out = append(out, model.PackTag{Word: w, Pack: p})
			}
		}
	}
	slices.SortFunc(out, func(x, y model.PackTag) int { return strings.Compare(x.Word, y.Word) })
	return out
}

// packAndAncestors is key, then the keys of the zips it is nested in, from
// the closest out: each prefix of key ending before a !/.
func packAndAncestors(key string) []string {
	out := []string{key}
	for i := strings.LastIndex(key, "!/"); i > 0; i = strings.LastIndex(key[:i], "!/") {
		out = append(out, key[:i])
	}
	return out
}

// sortedWords is a and b in one list, sorted, each word once.
func sortedWords(a, b []string) []string {
	out := slices.Concat(a, b)
	slices.Sort(out)
	return slices.Compact(out)
}

// retag brings the index's search terms in step with tags: it rewrites the
// terms of each pack whose applying entries differ from those it was last
// written with, by their fingerprint, so a hand edit of tags.json takes
// effect on the next command and an unchanged one costs one read.
func (x *Index) retag(tags map[string][]string) error {
	held, err := x.index.TagFingerprints()
	if err != nil {
		return err
	}
	want := packTags(tags, held)
	var errs []error
	for key, fp := range held {
		t, ok := want[key]
		if !ok {
			t = &port.PackTags{Key: key}
		}
		if t.Fingerprint == fp {
			continue
		}
		errs = append(errs, x.index.Retag(*t))
	}
	return errors.Join(errs...)
}

// packTags are the tags that apply to each pack of packs that has any, by
// key: a pack key's to that pack and to every zip nested in it, a locator's
// to the pack holding it. an entry of a pack or locator not there applies
// to nothing.
func packTags(tags map[string][]string, packs map[string]string) map[string]*port.PackTags {
	entries := map[string][]string{} // the tags.json keys applying to each pack
	out := map[string]*port.PackTags{}
	get := func(key string) *port.PackTags {
		if t, ok := out[key]; ok {
			return t
		}
		t := &port.PackTags{Key: key, Assets: map[string][]string{}}
		out[key] = t
		return t
	}
	for k, words := range tags {
		if len(words) == 0 {
			continue
		}
		if _, ok := packs[k]; ok {
			for p := range packs {
				if p == k || strings.HasPrefix(p, k+"!/") {
					t := get(p)
					t.Pack = append(t.Pack, words...)
					entries[p] = append(entries[p], k)
				}
			}
			continue
		}
		for i := strings.LastIndex(k, "!/"); i > 0; i = strings.LastIndex(k[:i], "!/") {
			if _, ok := packs[k[:i]]; ok {
				get(k[:i]).Assets[k] = words
				entries[k[:i]] = append(entries[k[:i]], k)
				break
			}
		}
	}
	for key, t := range out {
		t.Pack = sortedWords(t.Pack, nil)
		t.Fingerprint = fingerprint(tags, entries[key])
	}
	return out
}

// stampedTags are the tags that apply to the pack s writes: its own and
// those of the zips it is nested in, and its assets' by locator, with the
// fingerprint packTags gives it once it is in the index.
func stampedTags(tags map[string][]string, s port.Stamped) port.PackTags {
	t := port.PackTags{Key: s.Pack.Key}
	if len(tags) == 0 {
		return t
	}
	var keys []string
	for _, k := range packAndAncestors(s.Pack.Key) {
		if w := tags[k]; len(w) > 0 {
			t.Pack = append(t.Pack, w...)
			keys = append(keys, k)
		}
	}
	for _, a := range s.Assets {
		if w := tags[a.Locator]; len(w) > 0 {
			if t.Assets == nil {
				t.Assets = map[string][]string{}
			}
			t.Assets[a.Locator] = w
			keys = append(keys, a.Locator)
		}
	}
	if len(keys) > 0 {
		t.Pack = sortedWords(t.Pack, nil)
		t.Fingerprint = fingerprint(tags, keys)
	}
	return t
}

// fingerprint is a hash of the entries of tags with keys: each key with its
// words, sorted, so any change to one changes it.
func fingerprint(tags map[string][]string, keys []string) string {
	slices.Sort(keys)
	h := sha256.New()
	for _, k := range keys {
		fmt.Fprintf(h, "%s\x00%s\n", k, strings.Join(sortedWords(tags[k], nil), " "))
	}
	return hex.EncodeToString(h.Sum(nil)[:16])
}
