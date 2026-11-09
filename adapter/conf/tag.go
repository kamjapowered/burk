package conf

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"syscall"

	"burk/domain/model"
	"burk/domain/port"
)

// ReadTags reads the tags.json at path: the owner's words by locator or
// pack key. a missing file is no tag. each word must be a tag word as burk
// tag writes it, so a hand edit the index would read otherwise is refused.
func ReadTags(path string) (map[string][]string, error) {
	tags := map[string][]string{}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return tags, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read tags: %w", err)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("read tags %s: %w: fix or delete it", path, err)
	}
	for key, r := range raw {
		var words []string
		if err := json.Unmarshal(r, &words); err != nil || words == nil {
			return nil, fmt.Errorf("read tags %s: %s: want a list of words, not %s: fix or delete it", path, key, r)
		}
		for _, w := range words {
			if t, err := model.TagWord(w); err != nil || t != w {
				return nil, fmt.Errorf("read tags %s: %s: %q is not a tag, one lower-case word of letters and digits: fix or delete it", path, key, w)
			}
		}
		tags[key] = words
	}
	return tags, nil
}

// WriteTags writes tags as the tags.json at path, creating its folder. it
// writes a temp file and renames it, so a failed write leaves the last
// tags.json whole.
func WriteTags(path string, tags map[string][]string) error {
	data, err := json.MarshalIndent(tags, "", "  ")
	if err != nil {
		return fmt.Errorf("write tags %s: %w", path, err)
	}
	if err := replaceFile(path, append(data, '\n')); err != nil {
		return fmt.Errorf("write tags %s: %w", path, err)
	}
	return nil
}

// TagFile is tags.json at its path, as the domain's port.Tags.
type TagFile string

var _ port.Tags = TagFile("")

// Read reads the tags, none when the file is missing.
func (f TagFile) Read() (map[string][]string, error) {
	return ReadTags(string(f))
}

// Update reads the tags, lets change edit them, and writes them back,
// holding an exclusive lock on tags.json.lock the whole time, so two burk
// tag runs at once both land. a change that fails writes nothing.
func (f TagFile) Update(change func(map[string][]string) error) (err error) {
	path := string(f)
	unlock, err := lockFile(path)
	if err != nil {
		return fmt.Errorf("lock tags %s: %w", path, err)
	}
	defer func() { err = errors.Join(err, unlock()) }()
	tags, err := ReadTags(path)
	if err != nil {
		return err
	}
	if err := change(tags); err != nil {
		return err
	}
	return WriteTags(path, tags)
}

// lockFile takes an exclusive lock on path.lock, creating path's folder,
// and returns what releases it.
func lockFile(path string) (func() error, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	lock, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX); err != nil {
		return nil, errors.Join(err, lock.Close())
	}
	return lock.Close, nil
}

// replaceFile writes data to a temp file next to path and renames it over
// path, creating the folder: a reader sees the old file or the new, whole.
func replaceFile(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+"-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Chmod(tmp.Name(), 0o644)
	}
	if err == nil {
		err = os.Rename(tmp.Name(), path)
	}
	return err
}
