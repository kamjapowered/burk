package conf

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

// ReadShortlists reads the shortlists.json at path.
func ReadShortlists(path string) (map[string]model.Shortlist, error) {
	return nil, errors.New("not implemented")
}

// WriteShortlists writes shortlists as the shortlists.json at path.
func WriteShortlists(path string, shortlists map[string]model.Shortlist) error {
	return errors.New("not implemented")
}

// ShortlistFile is shortlists.json at its path, as the domain's
// port.Shortlists.
type ShortlistFile string

var _ port.Shortlists = ShortlistFile("")

// Read reads the shortlists.
func (f ShortlistFile) Read() (map[string]model.Shortlist, error) {
	return ReadShortlists(string(f))
}

// Update reads the shortlists, lets change edit them, and writes them back.
func (f ShortlistFile) Update(change func(map[string]model.Shortlist) error) error {
	return errors.New("not implemented")
}
