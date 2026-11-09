package http

import (
	"errors"
	"net/http"
)

// putTags is PUT /api/tags: a TagEdit, through the same service as burk
// tag, answered with the asset after it.
func (s *server) putTags(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}
