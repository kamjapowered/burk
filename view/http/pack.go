package http

import (
	"errors"
	"net/http"
)

// pack is GET /api/packs/{key}: burk info of a pack, as json. the key
// travels as one path segment, escaped: its / are %2F.
func (s *server) pack(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}

// putLicence is PUT /api/packs/{key}/licence: a Licence, through the same
// service as burk licence, answered with the PackInfo after it.
func (s *server) putLicence(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}

// putPackTags is PUT /api/packs/{key}/tags: a PackTagEdit, through the same
// service as burk tag, answered with the PackInfo after it.
func (s *server) putPackTags(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}
