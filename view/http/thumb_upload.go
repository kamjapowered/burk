package http

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"burk/domain/model"
)

// thumbUploadBytes caps a ThumbUpload's body: the largest thumbnail as
// base64, and the json around it.
var thumbUploadBytes = int64(base64.StdEncoding.EncodedLen(model.ThumbUploadBytes) + 1024)

// putThumb is PUT /api/thumbs/{id}: keeps a ThumbUpload as the thumbnail of
// a .glb, .fbx or .obj, and answers 204.
func (s *server) putThumb(w http.ResponseWriter, r *http.Request) {
	var up ThumbUpload
	if err := decodeOne(json.NewDecoder(http.MaxBytesReader(w, r.Body, thumbUploadBytes)), &up); err != nil {
		status := http.StatusBadRequest
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			status = http.StatusRequestEntityTooLarge
		}
		writeError(w, status, fmt.Errorf("PUT /api/thumbs: the body is not a json ThumbUpload: %w", err))
		return
	}
	png, err := base64.StdEncoding.DecodeString(up.PNG)
	if err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("PUT /api/thumbs: png is not base64: %w", err))
		return
	}
	id := r.PathValue("id")
	ok, err := s.x.PutThumb(r.Context(), s.roots, id, png)
	switch {
	case r.Context().Err() != nil:
		return // the browser went away: nobody reads an answer
	case errors.Is(err, model.ErrThumbTooBig):
		writeError(w, http.StatusRequestEntityTooLarge, err)
	case errors.Is(err, model.ErrNoThumb), errors.Is(err, model.ErrBadThumb):
		writeError(w, http.StatusBadRequest, err)
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
	case !ok:
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", id))
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
