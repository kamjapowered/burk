package service

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"burk/domain/model"
)

// RenamePack moves what the owner recorded of the pack key oldKey, and of
// what is in it, to newKey. a dry run only counts.
func (x *Index) RenamePack(oldKey, newKey string, dryRun bool) (model.PackRename, error) {
	r := model.PackRename{Old: oldKey, New: newKey, DryRun: dryRun}
	if oldKey == "" || newKey == "" {
		return r, errors.New("rename a pack: a key is empty: give the old key and the new one, as burk packs prints them")
	}
	if oldKey == newKey {
		return r, fmt.Errorf("rename %s: the new key is the old one: give the key burk packs prints for the new pack", oldKey)
	}
	// all three are read before any is written, so a file that cannot be read
	// or a taken key stops the rename with nothing moved.
	licences, err := x.licences.Read()
	if err != nil {
		return r, err
	}
	tags, err := x.tags.Read()
	if err != nil {
		return r, err
	}
	shortlists, err := x.shortlists.Read()
	if err != nil {
		return r, err
	}
	if err := free(licences, "licences.json", oldKey, newKey); err != nil {
		return r, err
	}
	if err := free(tags, "tags.json", oldKey, newKey); err != nil {
		return r, err
	}
	r.Licences = moveKeys(licences, oldKey, newKey)
	r.Tags = moveKeys(tags, oldKey, newKey)
	r.Shortlists = moveItems(shortlists, oldKey, newKey)
	if dryRun {
		return r, nil
	}
	if r.Licences+r.Tags > 0 {
		// tags are locked inside licences so both are checked again and
		// written, or neither, whatever else runs meanwhile.
		err := x.licences.Update(func(licences map[string]model.Licence) error {
			if err := free(licences, "licences.json", oldKey, newKey); err != nil {
				return err
			}
			r.Licences = moveKeys(licences, oldKey, newKey)
			return x.tags.Update(func(tags map[string][]string) error {
				if err := free(tags, "tags.json", oldKey, newKey); err != nil {
					return err
				}
				r.Tags = moveKeys(tags, oldKey, newKey)
				return nil
			})
		})
		if err != nil {
			return r, err
		}
	}
	if r.Shortlists > 0 {
		err = x.shortlists.Update(func(shortlists map[string]model.Shortlist) error {
			r.Shortlists = moveItems(shortlists, oldKey, newKey)
			return nil
		})
	}
	return r, err
}

// ofPack says whether k is the pack key itself or something in that pack.
func ofPack(k, key string) bool {
	return k == key || strings.HasPrefix(k, key+"!/")
}

// free refuses the rename when file already records something of newKey.
func free[V any](m map[string]V, file, oldKey, newKey string) error {
	for k := range m {
		if ofPack(k, newKey) {
			return fmt.Errorf("rename %s to %s: %s already has %s: choose another key, or remove that entry from %s and run it again", oldKey, newKey, file, k, file)
		}
	}
	return nil
}

// moveKeys renames the keys of m that are of the pack oldKey, and counts them.
func moveKeys[V any](m map[string]V, oldKey, newKey string) int {
	moved := map[string]V{}
	for k, v := range m {
		if ofPack(k, oldKey) {
			moved[newKey+strings.TrimPrefix(k, oldKey)] = v
			delete(m, k)
		}
	}
	for k, v := range moved {
		m[k] = v
	}
	return len(moved)
}

// moveItems renames the items of every shortlist that are files of the pack
// oldKey, and counts them.
func moveItems(shortlists map[string]model.Shortlist, oldKey, newKey string) int {
	n := 0
	for name, l := range shortlists {
		// a copy: what was read may share the items with its store.
		items := slices.Clone(l.Items)
		for i, it := range items {
			if rest, ok := strings.CutPrefix(it.Locator, oldKey+"!/"); ok {
				items[i].Locator = newKey + "!/" + rest
				n++
			}
		}
		l.Items = items
		shortlists[name] = l
	}
	return n
}
