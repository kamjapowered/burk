package conf

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"

	"burk/domain/model"
	"burk/domain/port"
)

// licenceJSON is one pack's entry in licences.json: the file, or none, and
// an optional label.
type licenceJSON struct {
	File  string `json:"file,omitempty"`
	None  bool   `json:"none,omitempty"`
	Label string `json:"label,omitempty"`
}

// ReadLicences reads the licences.json at path: the owner's confirmations by
// pack key. a missing file is no confirmation.
func ReadLicences(path string) (map[string]model.Licence, error) {
	licences := map[string]model.Licence{}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return licences, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read licences: %w", err)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("read licences %s: %w: fix or delete it", path, err)
	}
	for key, r := range raw {
		var e licenceJSON
		dec := json.NewDecoder(bytes.NewReader(r))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&e); err != nil {
			return nil, fmt.Errorf("read licences %s: %s: %w: fix or delete it", path, key, err)
		}
		switch {
		case e.File == "" && !e.None:
			return nil, fmt.Errorf("read licences %s: %s has neither \"file\" nor \"none\": fix or delete it", path, key)
		case e.File != "" && e.None:
			return nil, fmt.Errorf("read licences %s: %s has both \"file\" and \"none\": keep one", path, key)
		}
		licences[key] = model.Licence{File: e.File, Label: e.Label}
	}
	return licences, nil
}

// WriteLicences writes licences as the licences.json at path, creating its
// folder. it writes a temp file and renames it, so a failed write leaves the
// last licences.json whole.
func WriteLicences(path string, licences map[string]model.Licence) error {
	entries := make(map[string]licenceJSON, len(licences))
	for key, l := range licences {
		entries[key] = licenceJSON{File: l.File, None: l.File == "", Label: l.Label}
	}
	data, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return fmt.Errorf("write licences %s: %w", path, err)
	}
	if err := replaceFile(path, append(data, '\n')); err != nil {
		return fmt.Errorf("write licences %s: %w", path, err)
	}
	return nil
}

// LicenceFile is licences.json at its path, as the domain's port.Licences.
type LicenceFile string

var _ port.Licences = LicenceFile("")

// Read reads the confirmations, none when the file is missing.
func (f LicenceFile) Read() (map[string]model.Licence, error) {
	return ReadLicences(string(f))
}

// Update reads the confirmations, lets change edit them, and writes them
// back, holding an exclusive lock on licences.json.lock next to the file
// the whole time, so two burk licence runs at once both land. a change that
// fails writes nothing.
func (f LicenceFile) Update(change func(map[string]model.Licence) error) (err error) {
	path := string(f)
	unlock, err := lockFile(path)
	if err != nil {
		return fmt.Errorf("lock licences %s: %w", path, err)
	}
	defer func() { err = errors.Join(err, unlock()) }()
	licences, err := ReadLicences(path)
	if err != nil {
		return err
	}
	if err := change(licences); err != nil {
		return err
	}
	return WriteLicences(path, licences)
}
