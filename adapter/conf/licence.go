package conf

import (
	"errors"

	"burk/domain/model"
)

// ReadLicences reads the licences.json at path: the owner's confirmations by
// pack key. a missing file is no confirmation.
func ReadLicences(path string) (map[string]model.Licence, error) {
	return nil, errors.New("todo")
}

// WriteLicences writes licences as the licences.json at path, creating its
// folder.
func WriteLicences(path string, licences map[string]model.Licence) error {
	return errors.New("todo")
}
