package http

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"burk/domain/model"
)

func normalizeSettings(v Settings) Settings {
	if v.Roots == nil {
		v.Roots = []string{}
	}
	if v.Theme == "" {
		v.Theme = "system"
	}
	return v
}

func (s *server) getSettings(w http.ResponseWriter, r *http.Request) {
	if s.settings == nil {
		writeError(w, 500, fmt.Errorf("settings unavailable"))
		return
	}
	v, err := s.settings.Read()
	if err != nil {
		writeError(w, 500, err)
		return
	}
	writeJSON(w, 200, normalizeSettings(v))
}

func (s *server) putSettings(w http.ResponseWriter, r *http.Request) {
	var v Settings
	if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
		writeError(w, 400, err)
		return
	}
	v = normalizeSettings(v)
	for _, root := range v.Roots {
		if strings.TrimSpace(root) == "" {
			writeError(w, 400, fmt.Errorf("root must not be empty"))
			return
		}
	}
	if _, err := model.NewRoots(v.Roots); err != nil {
		writeError(w, 400, err)
		return
	}
	if v.Theme != "system" && v.Theme != "dark" && v.Theme != "light" {
		writeError(w, 400, fmt.Errorf("unknown theme %q", v.Theme))
		return
	}
	if s.settings == nil {
		writeError(w, 500, fmt.Errorf("settings unavailable"))
		return
	}
	if err := s.settings.Write(v); err != nil {
		writeError(w, 500, err)
		return
	}
	writeJSON(w, 200, v)
}

func (s *server) rebuild(w http.ResponseWriter, r *http.Request) {
	s.refreshing.Lock()
	defer s.refreshing.Unlock()
	if s.retireZips != nil {
		if err := s.retireZips(); err != nil {
			writeError(w, 500, err)
			return
		}
	}
	done, err := s.x.Run(s.roots, true)
	if err != nil {
		writeError(w, 500, err)
		return
	}
	writeJSON(w, 200, CacheRebuild{Packs: done.Packs, Assets: done.Assets})
}

func (s *server) clearThumbnails(w http.ResponseWriter, r *http.Request) {
	if s.clearThumbs == nil {
		writeError(w, 500, fmt.Errorf("thumbnails unavailable"))
		return
	}
	n, err := s.clearThumbs()
	if err != nil {
		writeError(w, 500, err)
		return
	}
	writeJSON(w, 200, ThumbsCleared{Removed: n})
}
