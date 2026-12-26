package http

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"burk/domain/model"
)

// MarshalJSON writes strip_audio_silence when false too: only a request may
// leave it out.
func (v Settings) MarshalJSON() ([]byte, error) {
	type fields Settings // without this method
	return json.Marshal(struct {
		fields
		StripAudioSilence bool `json:"strip_audio_silence"`
	}{fields(v), v.StripAudioSilence})
}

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
	s.refreshing.RLock()
	defer s.refreshing.RUnlock()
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
	home, err := os.UserHomeDir()
	if err != nil {
		writeError(w, 500, fmt.Errorf("find the home folder: %w", err))
		return
	}
	paths := make([]string, 0, len(v.Roots))
	for _, root := range v.Roots {
		if strings.TrimSpace(root) == "" {
			writeError(w, 400, fmt.Errorf("root must not be empty"))
			return
		}
		if root == "~" {
			root = home
		} else if rest, ok := strings.CutPrefix(root, "~/"); ok {
			root = filepath.Join(home, rest)
		}
		abs, err := filepath.Abs(root)
		if err != nil {
			writeError(w, 400, fmt.Errorf("resolve root %s: %w", root, err))
			return
		}
		paths = append(paths, abs)
	}
	if _, err := model.NewRoots(paths); err != nil {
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
	s.refreshing.Lock()
	defer s.refreshing.Unlock()
	previous, err := s.settings.Read()
	if err != nil {
		writeError(w, 500, err)
		return
	}
	changed := previous.HideDotfiles != v.HideDotfiles && s.x != nil
	if changed && s.retireZips != nil {
		if err := s.retireZips(); err != nil {
			writeError(w, 500, err)
			return
		}
	}
	if err := s.settings.Write(v); err != nil {
		writeError(w, 500, err)
		return
	}
	if changed {
		s.x.WithHideDotfiles(v.HideDotfiles)
		if err := s.refreshIndex(); err != nil {
			s.x.WithHideDotfiles(previous.HideDotfiles)
			// A failed rebuild still holds the old index, so keep its setting.
			writeError(w, 500, errors.Join(err, s.settings.Write(previous)))
			return
		}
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
	if err := s.applyIndexSettings(); err != nil {
		writeError(w, 500, err)
		return
	}
	done, err := s.x.Run(s.roots, true)
	if err != nil {
		writeError(w, 500, err)
		return
	}
	writeJSON(w, 200, CacheRebuild{Packs: done.Packs, Assets: done.Assets})
}

// applyIndexSettings follows hand edits to the config when a refresh runs.
// The caller holds refreshing so the filter cannot change during a scan.
func (s *server) applyIndexSettings() error {
	if s.settings == nil {
		return nil
	}
	v, err := s.settings.Read()
	if err != nil {
		return err
	}
	s.x.WithHideDotfiles(v.HideDotfiles)
	return nil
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
