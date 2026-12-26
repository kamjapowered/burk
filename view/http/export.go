package http

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"burk/domain/model"
	"burk/domain/service"
)

// exportBytes caps an ExportRequest's body: a game and a tray of ids and
// folders.
const exportBytes = 1 << 20

// games is GET /api/games: the games in the config's games folder, for
// the export tray's picker.
func (s *server) games(w http.ResponseWriter, r *http.Request) {
	games, err := s.x.Games()
	switch {
	case errors.Is(err, service.ErrNoGames):
		writeError(w, http.StatusNotFound, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, Games{Folder: s.x.GamesFolder(), Games: append([]string{}, games...)})
}

// export is POST /api/export: burk export of the tray's items into a game
// by name, through the same service, or its plan when dry_run.
func (s *server) export(w http.ResponseWriter, r *http.Request) {
	var req ExportRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, exportBytes))
	dec.DisallowUnknownFields()
	if err := decodeOne(dec, &req); err != nil {
		writeError(w, http.StatusBadRequest, fmt.Errorf("POST /api/export: the body is not a json ExportRequest: %w", err))
		return
	}
	if strings.Contains(req.Game, "/") || req.Game == "." || req.Game == ".." {
		writeError(w, http.StatusBadRequest, fmt.Errorf("game %q is a path: the tray exports into a game of the games folder, by name; for a game elsewhere run burk export <path> <id>...", req.Game))
		return
	}
	if len(req.Items) == 0 {
		writeError(w, http.StatusBadRequest, errors.New(`POST /api/export needs items: {"game":"<game>","items":[{"id":"<id>"}]}; burk export <game> restores a manifest`))
		return
	}
	sreq := service.ExportRequest{Game: req.Game, DryRun: req.DryRun, Trim: req.Trim, Folders: map[string]string{}}
	if req.TrimDB != nil {
		if err := model.CheckAudioTrimDB(*req.TrimDB); err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		sreq.TrimDB = *req.TrimDB
	} else if req.Trim {
		db, err := s.audioTrimDB()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		sreq.TrimDB = db
	}
	for _, it := range req.Items {
		sreq.IDs = append(sreq.IDs, it.ID)
		if it.To != "" {
			sreq.Folders[it.ID] = it.To
		}
	}
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	steps, err := s.x.Export(s.roots, sreq)
	if err != nil && !(req.DryRun && len(steps) > 0) {
		writeError(w, exportStatus(err), err)
		return
	}
	plan := ExportPlan{Game: req.Game, DryRun: req.DryRun, Steps: []ExportStep{}}
	for _, st := range steps {
		plan.Steps = append(plan.Steps, ExportStep{
			Outcome: string(st.Outcome), File: st.File, ID: st.Asset.ID,
			Pack: st.Asset.Pack, Path: st.Asset.Path, Owner: st.Owner,
		})
	}
	writeJSON(w, http.StatusOK, plan)
}

// exportStatus is the status of Export's err: what is missing 404, a
// conflict 409, what the rules refuse 400.
func exportStatus(err error) int {
	switch {
	case errors.Is(err, service.ErrNoGames), errors.Is(err, service.ErrNoGame), errors.Is(err, service.ErrNoAsset):
		return http.StatusNotFound
	case errors.Is(err, service.ErrConflicted):
		return http.StatusConflict
	case errors.Is(err, service.ErrRefused):
		return http.StatusBadRequest
	}
	return http.StatusInternalServerError
}
