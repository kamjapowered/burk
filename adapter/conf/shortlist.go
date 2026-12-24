package conf

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// shortlistJSON is one shortlist in shortlists.json.
type shortlistJSON struct {
	Note      string    `json:"note,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	// a pointer tells a missing closed from false.
	Closed *bool               `json:"closed"`
	Items  []shortlistItemJSON `json:"items"`
}

type shortlistItemJSON struct {
	Locator string                `json:"locator"`
	Status  model.ShortlistStatus `json:"status"`
}

// ReadShortlists reads the shortlists.json at path: the shortlists by name.
// a missing file is no shortlist. a hand edit burk would not write is
// refused, so the next write cannot drop or keep it unnoticed.
func ReadShortlists(path string) (map[string]model.Shortlist, error) {
	shortlists := map[string]model.Shortlist{}
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return shortlists, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read shortlists: %w", err)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return nil, fmt.Errorf("read shortlists %s: %w: fix or delete it", path, err)
	}
	// null decodes without an error, and leaves no map.
	if raw == nil {
		return nil, fmt.Errorf("read shortlists %s: want an object, not null: fix or delete it", path)
	}
	for name, r := range raw {
		l, err := readShortlist(name, r)
		if err != nil {
			return nil, fmt.Errorf("read shortlists %s: %s: %w: fix or delete it", path, name, err)
		}
		shortlists[name] = l
	}
	return shortlists, nil
}

// readShortlist decodes and checks the entry of the shortlist name.
func readShortlist(name string, data []byte) (model.Shortlist, error) {
	var e *shortlistJSON
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&e); err != nil {
		return model.Shortlist{}, err
	}
	if e == nil {
		return model.Shortlist{}, errors.New("want a shortlist, not null")
	}
	// the name first: a bad name is what to say, whatever else is missing.
	if err := model.ShortlistName(name); err != nil {
		return model.Shortlist{}, err
	}
	l := model.Shortlist{Note: e.Note, CreatedAt: e.CreatedAt.UTC()}
	if e.Closed != nil {
		l.Closed = *e.Closed
	}
	for _, it := range e.Items {
		l.Items = append(l.Items, model.ShortlistItem{Locator: it.Locator, Status: it.Status})
	}
	if err := checkShortlist(name, l); err != nil {
		return model.Shortlist{}, err
	}
	if e.Closed == nil {
		return model.Shortlist{}, errors.New("closed is missing")
	}
	if e.Items == nil {
		return model.Shortlist{}, errors.New("items is missing or null")
	}
	return l, nil
}

// checkShortlist checks what reading and writing both refuse.
func checkShortlist(name string, l model.Shortlist) error {
	if err := model.ShortlistName(name); err != nil {
		return err
	}
	for _, it := range l.Items {
		if !isLocator(it.Locator) {
			return fmt.Errorf("an item has the locator %q, not <pack>!/<path>", it.Locator)
		}
		if !it.Status.Valid() {
			return fmt.Errorf("%s has the status %q, not %s, %s or %s",
				it.Locator, it.Status, model.StatusPending, model.StatusPicked, model.StatusRejected)
		}
	}
	if l.CreatedAt.IsZero() {
		return errors.New("created_at is missing")
	}
	return nil
}

// isLocator says whether s is <pack>!/<path>. a pack inside a pack has more
// than one !/, and the last part is the path of a file.
func isLocator(s string) bool {
	pack, path, found := strings.Cut(s, "!/")
	return found && pack != "" && path != "" && !strings.HasSuffix(path, "!/")
}

// WriteShortlists writes shortlists as the shortlists.json at path, creating
// its folder. every one is checked first, and the file is replaced whole, so
// a refused or failed write leaves the last shortlists.json as it was.
func WriteShortlists(path string, shortlists map[string]model.Shortlist) error {
	entries := make(map[string]shortlistJSON, len(shortlists))
	for name, l := range shortlists {
		if err := checkShortlist(name, l); err != nil {
			return fmt.Errorf("write shortlists %s: %w", path, err)
		}
		e := shortlistJSON{Note: l.Note, CreatedAt: l.CreatedAt.UTC(), Closed: &l.Closed, Items: []shortlistItemJSON{}}
		for _, it := range l.Items {
			e.Items = append(e.Items, shortlistItemJSON{Locator: it.Locator, Status: it.Status})
		}
		entries[name] = e
	}
	data, err := json.MarshalIndent(entries, "", "  ")
	if err != nil {
		return fmt.Errorf("write shortlists %s: %w", path, err)
	}
	if err := replaceFile(path, append(data, '\n')); err != nil {
		return fmt.Errorf("write shortlists %s: %w", path, err)
	}
	return nil
}

// ShortlistFile is shortlists.json at its path, as the domain's
// port.Shortlists.
type ShortlistFile string

var _ port.Shortlists = ShortlistFile("")

// Read reads the shortlists.
func (f ShortlistFile) Read() (map[string]model.Shortlist, error) {
	return ReadShortlists(string(f))
}

// Update reads the shortlists, lets change edit them, and writes them back,
// holding an exclusive lock on shortlists.json.lock the whole time, so two
// burk shortlist runs at once both land. a change that fails writes nothing.
func (f ShortlistFile) Update(change func(map[string]model.Shortlist) error) (err error) {
	path := string(f)
	unlock, err := lockFile(path)
	if err != nil {
		return fmt.Errorf("lock shortlists %s: %w", path, err)
	}
	defer func() { err = errors.Join(err, unlock()) }()
	shortlists, err := ReadShortlists(path)
	if err != nil {
		return err
	}
	if err := change(shortlists); err != nil {
		return err
	}
	return WriteShortlists(path, shortlists)
}
