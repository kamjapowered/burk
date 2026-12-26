package service

import (
	"errors"
	"fmt"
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
	// or a taken key, as these reads see it, stops the rename with nothing moved.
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
		// tags are locked inside licences so both are checked again under both
		// locks. the two writes are not one: tags.json is written first, and if a
		// later write fails, running the rename again moves what is left.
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

// free refuses the rename when file has something to move and already records
// something of newKey. a file with nothing to move is not checked: it may have
// been moved by a run that failed further on, which must be able to finish.
func free[V any](m map[string]V, file, oldKey, newKey string) error {
	moving := false
	for k := range m {
		moving = moving || ofPack(k, oldKey)
	}
	if !moving {
		return nil
	}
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
// oldKey, and counts them. a file a list then holds twice stays once.
func moveItems(shortlists map[string]model.Shortlist, oldKey, newKey string) int {
	n := 0
	for name, l := range shortlists {
		renamed := map[string]bool{}
		for _, it := range l.Items {
			if rest, ok := strings.CutPrefix(it.Locator, oldKey+"!/"); ok {
				renamed[newKey+"!/"+rest] = true
				n++
			}
		}
		if len(renamed) == 0 {
			continue
		}
		// a new slice: what was read may share the items with its store.
		var items []model.ShortlistItem
		at := map[string]int{}
		for _, it := range l.Items {
			rest, moved := strings.CutPrefix(it.Locator, oldKey+"!/")
			if moved {
				it.Locator = newKey + "!/" + rest
			}
			i, seen := at[it.Locator]
			if !seen || !renamed[it.Locator] {
				at[it.Locator] = len(items)
				items = append(items, it)
				continue
			}
			// a decision beats pending, and the one made under the new key
			// beats the one made under the old.
			if it.Status != model.StatusPending && (!moved || items[i].Status == model.StatusPending) {
				items[i].Status = it.Status
			}
		}
		l.Items = items
		shortlists[name] = l
	}
	return n
}
