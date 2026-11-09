package http

import (
	"errors"
	"net/http"
)

// games is GET /api/games: the games in the config's games folder, for
// the export tray's picker.
func (s *server) games(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}

// export is POST /api/export: burk export of the tray's items into a game
// by name, through the same service, or its plan when dry_run.
func (s *server) export(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotImplemented, errors.New("todo"))
}
