package http

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"burk/domain/model"
	"burk/domain/service"
)

func (s *server) shortlists(w http.ResponseWriter, r *http.Request) {
	lists, err := s.x.Shortlists(r.URL.Query().Get("all") == "1")
	if err != nil {
		writeError(w, 500, err)
		return
	}
	out := ShortlistsResponse{Shortlists: []ShortlistSummary{}}
	for _, l := range lists {
		out.Shortlists = append(out.Shortlists, ShortlistSummary{Name: l.Name, Note: l.Note, CreatedAt: l.CreatedAt.Format(time.RFC3339), Closed: l.Closed, Picked: l.Picked, Rejected: l.Rejected, Pending: l.Pending})
	}
	writeJSON(w, 200, out)
}

func (s *server) shortlist(w http.ResponseWriter, r *http.Request) {
	if err := s.refresh(); err != nil {
		writeError(w, 500, err)
		return
	}
	d, err := s.x.Shortlist(r.PathValue("name"))
	if err != nil {
		shortlistError(w, err)
		return
	}
	out := ShortlistDetail{Name: d.Name, Note: d.Note, CreatedAt: d.CreatedAt.Format(time.RFC3339), Closed: d.Closed, Items: []ShortlistItem{}}
	for _, e := range d.Entries {
		item := ShortlistItem{ID: e.ID, Locator: e.Locator, Status: string(e.Status), Missing: e.Asset == nil}
		if e.Asset != nil {
			a := assetOf(*e.Asset)
			item.Asset = &a
		}
		out.Items = append(out.Items, item)
	}
	writeJSON(w, 200, ShortlistResponse{Shortlist: out})
}

func (s *server) decideShortlist(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	var req ShortlistDecision
	if err := decodeOne(json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)), &req); err != nil {
		writeError(w, 400, err)
		return
	}
	if err := s.x.DecideShortlist(name, model.Decisions{Pick: req.Pick, Reject: req.Reject, Reset: req.Reset}); err != nil {
		shortlistError(w, err)
		return
	}
	s.shortlist(w, r)
}

func (s *server) closeShortlist(w http.ResponseWriter, r *http.Request) {
	if err := s.x.CloseShortlist(r.PathValue("name")); err != nil {
		shortlistError(w, err)
		return
	}
	s.shortlist(w, r)
}

func shortlistError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	switch {
	case errors.Is(err, service.ErrShortlistNotFound):
		status = http.StatusNotFound
	case errors.Is(err, service.ErrShortlistClosed):
		status = http.StatusConflict
	case errors.Is(err, service.ErrShortlistInvalid):
		status = http.StatusBadRequest
	}
	writeError(w, status, err)
}
