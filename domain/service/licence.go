package service

import (
	"errors"
	"fmt"
	"slices"

	"burk/domain/model"
	"burk/domain/pack"
)

// ErrNoFile is what Confirm's error matches when the file it is given is
// not one of the pack's: the asker's mistake. the message is the one under
// it, unchanged.
var ErrNoFile = errors.New("no such file in the pack")

// noFile is err, matching ErrNoFile too.
type noFile struct{ err error }

func (e noFile) Error() string   { return e.err.Error() }
func (e noFile) Unwrap() []error { return []error{e.err, ErrNoFile} }

// Confirm records l as the licence of the pack whose key or name is
// nameOrKey, replacing what was confirmed for it before, and returns the
// pack. l.File must be a file of that pack, any file, not only a candidate;
// "" confirms it has none.
func (x *Index) Confirm(nameOrKey string, l model.Licence) (model.Pack, error) {
	p, ok, err := x.findPack(nameOrKey)
	if err != nil {
		return model.Pack{}, err
	}
	if !ok {
		return model.Pack{}, fmt.Errorf("no pack %q: run burk packs to list them", nameOrKey)
	}
	if l.File != "" {
		paths, err := x.index.Paths(p.Key)
		if err != nil {
			return model.Pack{}, err
		}
		if _, found := slices.BinarySearch(paths, l.File); !found {
			return model.Pack{}, noFile{fmt.Errorf("pack %s holds no file %q: run burk info %s to see its candidates", p.Key, l.File, p.Key)}
		}
	}
	return p, x.licences.Update(func(licences map[string]model.Licence) error {
		licences[p.Key] = l
		return nil
	})
}

// Unlicensed returns the packs the index holds whose licence the owner has
// not confirmed, sorted by key. a confirmation of a pack no longer there
// changes nothing.
func (x *Index) Unlicensed() ([]model.Pack, error) {
	licences, err := x.licences.Read()
	if err != nil {
		return nil, err
	}
	packs, err := x.index.Packs()
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(packs, func(p model.Pack) bool {
		_, ok := licences[p.Key]
		return ok
	}), nil
}

// addLicence fills info's licence when the owner confirmed one, else its
// candidates, ranked from the files the index lists: no zip is opened.
func (x *Index) addLicence(info *model.PackInfo) error {
	licences, err := x.licences.Read()
	if err != nil {
		return err
	}
	if l, ok := licences[info.Key]; ok {
		info.Licence = &l
		return nil
	}
	paths, err := x.index.Paths(info.Key)
	if err != nil {
		return err
	}
	info.Candidates = pack.LicenceCandidates(paths)
	return nil
}
