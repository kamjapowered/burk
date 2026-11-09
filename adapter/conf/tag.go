package conf

import (
	"errors"

	"burk/domain/port"
)

// ReadTags reads the tags.json at path: the owner's words by locator or
// pack key. a missing file is no tag.
func ReadTags(path string) (map[string][]string, error) {
	return nil, errors.New("todo")
}

// WriteTags writes tags as the tags.json at path, creating its folder.
func WriteTags(path string, tags map[string][]string) error {
	return errors.New("todo")
}

// TagFile is tags.json at its path, as the domain's port.Tags.
type TagFile string

var _ port.Tags = TagFile("")

// Read reads the tags, none when the file is missing.
func (f TagFile) Read() (map[string][]string, error) {
	return ReadTags(string(f))
}

// Update reads the tags, lets change edit them, and writes them back,
// holding an exclusive lock on tags.json.lock the whole time.
func (f TagFile) Update(change func(map[string][]string) error) error {
	return errors.New("todo")
}
