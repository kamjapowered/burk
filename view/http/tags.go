package http

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"burk/domain/service"
)

// tagEditBytes caps a TagEdit's body: an id and a few words.
const tagEditBytes = 64 << 10

// putTags is PUT /api/tags: a TagEdit, through the same service as burk
// tag, answered with the asset after it. only an asset's id is taken here:
// a pack's tags are the pack page's.
func (s *server) putTags(w http.ResponseWriter, r *http.Request) {
	var edit TagEdit
	if err := decodeOne(json.NewDecoder(http.MaxBytesReader(w, r.Body, tagEditBytes)), &edit); err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("PUT /api/tags: the body is not a json TagEdit: %w", err))
		return
	}
	if edit.ID == "" {
		writeError(w, http.StatusBadRequest, errors.New(`PUT /api/tags needs the asset's id: {"id":"<id>","words":["ui"]}`))
		return
	}
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	if _, ok, err := s.x.AssetInfo(edit.ID); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	} else if !ok {
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", edit.ID))
		return
	}
	_, err := s.x.Tag(edit.ID, edit.Words, edit.Remove)
	switch {
	case errors.Is(err, service.ErrBadTag):
		writeError(w, http.StatusBadRequest, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.answerAsset(w, edit.ID)
}
