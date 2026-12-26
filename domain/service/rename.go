package service

import (
	"errors"

	"burk/domain/model"
)

// RenamePack moves what the owner recorded of the pack key oldKey, and of
// what is in it, to newKey. a dry run only counts.
func (x *Index) RenamePack(oldKey, newKey string, dryRun bool) (model.PackRename, error) {
	return model.PackRename{}, errors.New("not implemented")
}
