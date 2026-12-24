package service

import (
	"errors"
	"fmt"
	"maps"
	"slices"
	"time"

	"burk/domain/model"
	"burk/domain/port"
)

// Shortlist errors identify expected failures for callers.
var (
	ErrShortlistNotFound = errors.New("shortlist not found")
	ErrShortlistClosed   = errors.New("shortlist closed")
	ErrShortlistInvalid  = errors.New("invalid shortlist request")
)

// WithShortlists makes x read and write the owner's shortlists.
func (x *Index) WithShortlists(shortlists port.Shortlists) *Index {
	x.shortlists = shortlists
	return x
}

// CreateShortlist creates the shortlist name of the assets with ids, each
// once, in the order first given, all pending.
func (x *Index) CreateShortlist(name string, ids []string, note string) error {
	if err := model.ShortlistName(name); err != nil {
		return err
	}
	if len(ids) == 0 {
		return fmt.Errorf("shortlist %q needs an asset id: find ids with burk search", name)
	}
	var items []model.ShortlistItem
	seen := map[string]bool{}
	for _, id := range ids {
		a, ok, err := x.index.Asset(id)
		if err != nil {
			return err
		}
		if !ok {
			return fmt.Errorf("no asset %q: find ids with burk search", id)
		}
		if !seen[a.Locator] {
			seen[a.Locator] = true
			items = append(items, model.ShortlistItem{Locator: a.Locator, Status: model.StatusPending})
		}
	}
	return x.shortlists.Update(func(lists map[string]model.Shortlist) error {
		if _, ok := lists[name]; ok {
			return fmt.Errorf("shortlist %q already exists: pick another name, or run burk shortlist show %s", name, name)
		}
		// whole seconds: shortlists.json is read by people too.
		lists[name] = model.Shortlist{Note: note, CreatedAt: time.Now().UTC().Truncate(time.Second), Items: items}
		return nil
	})
}

// Shortlists returns the open shortlists, or all of them, sorted by name.
func (x *Index) Shortlists(includeClosed bool) ([]model.ShortlistSummary, error) {
	lists, err := x.shortlists.Read()
	if err != nil {
		return nil, err
	}
	var out []model.ShortlistSummary
	for _, name := range slices.Sorted(maps.Keys(lists)) {
		l := lists[name]
		if l.Closed && !includeClosed {
			continue
		}
		s := model.ShortlistSummary{Name: name, Note: l.Note, CreatedAt: l.CreatedAt, Closed: l.Closed}
		for _, it := range l.Items {
			switch it.Status {
			case model.StatusPicked:
				s.Picked++
			case model.StatusRejected:
				s.Rejected++
			default:
				s.Pending++
			}
		}
		out = append(out, s)
	}
	return out, nil
}

// Shortlist returns the shortlist name with its items resolved. an item the
// index does not hold keeps its id and has no asset.
func (x *Index) Shortlist(name string) (model.ShortlistDetail, error) {
	lists, err := x.shortlists.Read()
	if err != nil {
		return model.ShortlistDetail{}, err
	}
	l, ok := lists[name]
	if !ok {
		return model.ShortlistDetail{}, noShortlist(name)
	}
	d := model.ShortlistDetail{Name: name, Note: l.Note, CreatedAt: l.CreatedAt, Closed: l.Closed}
	for _, it := range l.Items {
		e := model.ShortlistEntry{ShortlistItem: it, ID: model.AssetID(it.Locator)}
		a, found, err := x.index.Asset(e.ID)
		if err != nil {
			return model.ShortlistDetail{}, err
		}
		if found {
			e.Asset = &a
		}
		d.Entries = append(d.Entries, e)
	}
	return d, nil
}

// DecideShortlist sets the status of items of the shortlist name. it needs
// no index, and changes nothing unless every id is one of the items.
func (x *Index) DecideShortlist(name string, d model.Decisions) error {
	want, err := statusByID(name, d)
	if err != nil {
		return err
	}
	return x.shortlists.Update(func(lists map[string]model.Shortlist) error {
		l, ok := lists[name]
		if !ok {
			return noShortlist(name)
		}
		if l.Closed {
			return fmt.Errorf("shortlist %q is closed: start another with burk shortlist create: %w", name, ErrShortlistClosed)
		}
		held := map[string]bool{}
		for i, it := range l.Items {
			id := model.AssetID(it.Locator)
			held[id] = true
			if status, ok := want[id]; ok {
				l.Items[i].Status = status
			}
		}
		for _, id := range slices.Sorted(maps.Keys(want)) {
			if !held[id] {
				return fmt.Errorf("shortlist %q has no item %q: run burk shortlist show %s: %w", name, id, name, ErrShortlistInvalid)
			}
		}
		return nil
	})
}

// statusByID is the status d asks for each id of the shortlist name. d must
// ask for something, and for one status per id.
func statusByID(name string, d model.Decisions) (map[string]model.ShortlistStatus, error) {
	want := map[string]model.ShortlistStatus{}
	var errs []error
	for _, set := range []struct {
		ids    []string
		status model.ShortlistStatus
	}{{d.Pick, model.StatusPicked}, {d.Reject, model.StatusRejected}, {d.Reset, model.StatusPending}} {
		for _, id := range set.ids {
			if old, ok := want[id]; ok && old != set.status {
				errs = append(errs, fmt.Errorf("%q is given two statuses: pass it to one of --pick, --reject and --reset", id))
			}
			want[id] = set.status
		}
	}
	if len(want) == 0 {
		errs = append(errs, fmt.Errorf("nothing to decide: pass --pick, --reject or --reset with ids of burk shortlist show %s", name))
	}
	if len(errs) > 0 {
		errs = append(errs, ErrShortlistInvalid)
	}
	return want, errors.Join(errs...)
}

// CloseShortlist closes the shortlist name to further decisions.
func (x *Index) CloseShortlist(name string) error {
	return x.shortlists.Update(func(lists map[string]model.Shortlist) error {
		l, ok := lists[name]
		if !ok {
			return noShortlist(name)
		}
		l.Closed = true
		lists[name] = l
		return nil
	})
}

func noShortlist(name string) error {
	return fmt.Errorf("no shortlist %q: run burk shortlist list --all: %w", name, ErrShortlistNotFound)
}
