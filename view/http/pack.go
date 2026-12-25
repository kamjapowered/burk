package http

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"burk/domain/model"
	"burk/domain/service"
)

// packEditBytes caps a Licence's or a PackTagEdit's body: a path or a few
// words.
const packEditBytes = 64 << 10

// pack is GET /api/packs/{key}: burk info of a pack, as json. the key
// travels as one path segment, escaped: its / are %2F.
func (s *server) pack(w http.ResponseWriter, r *http.Request) {
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.answerPack(w, r.PathValue("key"))
}

// putLicence is PUT /api/packs/{key}/licence: a Licence, through the same
// service as burk licence, answered with the PackInfo after it.
func (s *server) putLicence(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	var l Licence
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, packEditBytes))
	dec.DisallowUnknownFields()
	if err := decodeOne(dec, &l); err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("PUT licence of %s: the body is not a json Licence: %w", key, err))
		return
	}
	switch {
	case l.File != "" && l.None:
		writeError(w, http.StatusBadRequest, fmt.Errorf(`PUT licence of %s: a file and none together: give one`, key))
		return
	case l.File == "" && !l.None:
		writeError(w, http.StatusBadRequest, fmt.Errorf(`PUT licence of %s: give {"file":"<path>"} or {"none":true}, with a label or not`, key))
		return
	}
	if !s.refreshedPack(w, key) {
		return
	}
	_, err := s.x.Confirm(key, model.Licence{File: l.File, Label: l.Label})
	switch {
	case errors.Is(err, service.ErrNoFile):
		writeError(w, http.StatusBadRequest, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.answerPack(w, key)
}

// putPackTags is PUT /api/packs/{key}/tags: a PackTagEdit, through the same
// service as burk tag, answered with the PackInfo after it.
func (s *server) putPackTags(w http.ResponseWriter, r *http.Request) {
	key := r.PathValue("key")
	var edit PackTagEdit
	if err := decodeOne(json.NewDecoder(http.MaxBytesReader(w, r.Body, packEditBytes)), &edit); err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("PUT tags of %s: the body is not a json PackTagEdit: %w", key, err))
		return
	}
	if !s.refreshedPack(w, key) {
		return
	}
	_, err := s.x.Tag(key, edit.Words, edit.Remove)
	switch {
	case errors.Is(err, service.ErrBadTag):
		writeError(w, http.StatusBadRequest, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.answerPack(w, key)
}

// refreshedPack refreshes the index and says whether it holds a pack with
// key, having answered the error when it does not: an edit is taken only
// for a pack's key, never a name or an asset's id.
func (s *server) refreshedPack(w http.ResponseWriter, key string) bool {
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return false
	}
	_, ok, err := s.x.PackInfo(key)
	switch {
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return false
	case !ok:
		writeError(w, http.StatusNotFound, noPack(key))
		return false
	}
	return true
}

// noPack is the error of a key no pack has.
func noPack(key string) error {
	return fmt.Errorf("no pack %q: GET /api/packs lists them", key)
}

// answerPack answers the pack with key as /api/packs/{key} does: burk info
// <key> --json's pack, and the ids of the files its licence and candidates
// name.
func (s *server) answerPack(w http.ResponseWriter, key string) {
	info, ok, err := s.x.PackInfo(key)
	switch {
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	case !ok:
		writeError(w, http.StatusNotFound, noPack(key))
		return
	}
	writeJSON(w, http.StatusOK, packInfoOf(info))
}

// packInfoOf is p's json shape, as text.PackInfoJSON writes it, with ids.
func packInfoOf(p model.PackInfo) PackInfo {
	out := PackInfo{
		Key: p.Key, Name: p.Name, Kind: string(p.Kind), Size: p.Size,
		Assets: p.Assets, Kinds: kindsOf(p.Kinds), Tags: append([]string{}, p.Tags...),
		IDs: map[string]string{}, Error: p.Error,
	}
	if p.Licence != nil {
		out.Licence = licenceOf(p.Licence)
		if p.Licence.File != "" {
			out.IDs[p.Licence.File] = model.NewAsset(p.Key, p.Licence.File, 0).ID
		}
		return out
	}
	candidates := append([]string{}, p.Candidates...)
	out.Candidates = &candidates
	for _, c := range candidates {
		out.IDs[c] = model.NewAsset(p.Key, c, 0).ID
	}
	return out
}

// packRowOf is p's json shape in /api/packs.
func packRowOf(p model.PackRow) PackRow {
	out := PackRow{
		Key: p.Key, Name: p.Name, Assets: p.Assets, Size: p.Size, Kinds: kindsOf(p.Kinds),
		Licence: licenceOf(p.Licence), Samples: make([]PackSample, 0, len(p.Samples)), Error: p.Error,
	}
	for _, a := range p.Samples {
		out.Samples = append(out.Samples, PackSample{ID: a.ID, Kind: string(a.Kind)})
	}
	return out
}

// kindsOf is counts by the kinds' json names.
func kindsOf(counts map[model.Kind]int) map[string]int {
	out := make(map[string]int, len(counts))
	for k, n := range counts {
		out[string(k)] = n
	}
	return out
}

// licenceOf is l's json shape, nil when the owner confirmed none.
func licenceOf(l *model.Licence) *Licence {
	if l == nil {
		return nil
	}
	return &Licence{File: l.File, None: l.File == "", Label: l.Label}
}
