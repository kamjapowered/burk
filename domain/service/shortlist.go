package service

import (
	"errors"

	"burk/domain/model"
	"burk/domain/port"
)

var errShortlistStub = errors.New("not implemented")

// WithShortlists makes x read and write the owner's shortlists.
func (x *Index) WithShortlists(shortlists port.Shortlists) *Index {
	x.shortlists = shortlists
	return x
}

// CreateShortlist creates the shortlist name of the assets with ids.
func (x *Index) CreateShortlist(name string, ids []string, note string) error {
	return errShortlistStub
}

// Shortlists returns the open shortlists, or all of them, sorted by name.
func (x *Index) Shortlists(includeClosed bool) ([]model.ShortlistSummary, error) {
	return nil, errShortlistStub
}

// Shortlist returns the shortlist name with its items resolved.
func (x *Index) Shortlist(name string) (model.ShortlistDetail, error) {
	return model.ShortlistDetail{}, errShortlistStub
}

// DecideShortlist sets the status of items of the shortlist name.
func (x *Index) DecideShortlist(name string, d model.Decisions) error {
	return errShortlistStub
}

// CloseShortlist closes the shortlist name to further decisions.
func (x *Index) CloseShortlist(name string) error {
	return errShortlistStub
}
