// Package http is the browser's interface: the server, its routes and the
// json shapes the browser reads (api.go). It is the only package that
// imports net/http. It calls domain/service, never an adapter.
package http

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"path"
	"strings"
	"sync"
	"time"

	"burk/domain/model"
	"burk/domain/service"
)

// pageCSP is the app page's policy: its own script and style only, nothing
// inline, nothing from elsewhere, never framed and framing nothing: fonts,
// sounds and images come from burk's own /raw, and an svg is only ever an
// <img>.
const pageCSP = "default-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

// server holds what the routes answer from.
type server struct {
	x      *service.Index
	roots  []model.Root
	static fs.FS
	warn   io.Writer // where a refresh says which packs it could not read
	// refreshing lets one refresh run at a time: two requests at once would
	// read the same packs twice.
	refreshing sync.RWMutex
	// Settings reads and writes are short, even while the index is rebuilding.
	settingsMu  sync.RWMutex
	settings    SettingsStore
	clearThumbs func() (int, error)
	retireZips  func() error
}

// SettingsStore reads and writes the owner's settings.
type SettingsStore interface {
	Read() (Settings, error)
	Write(Settings) error
}

// NewHandler returns burk serve's handler: the api over x, /raw and /thumb
// out of the packs under roots, and the app's files from static (index.html, app.js,
// viewer3d.js, style.css, css/, fonts/, sprites/), every request guarded (decisions/0007).
func NewHandler(x *service.Index, roots []model.Root, static fs.FS) http.Handler {
	return NewSettingsHandler(x, roots, static, nil, nil)
}

// NewSettingsHandler adds settings and cache operations to the browser handler.
func NewSettingsHandler(x *service.Index, roots []model.Root, static fs.FS, settings SettingsStore, clearThumbs func() (int, error), retireZips ...func() error) http.Handler {
	s := &server{x: x, roots: roots, static: static, warn: os.Stderr, settings: settings, clearThumbs: clearThumbs}
	if x != nil && settings != nil {
		x.WithHideDotfiles(func() (bool, error) {
			v, err := s.readSettings()
			return v.HideDotfiles, err
		})
	}
	if len(retireZips) > 0 {
		s.retireZips = retireZips[0]
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/settings", s.getSettings)
	mux.HandleFunc("PUT /api/settings", s.putSettings)
	mux.HandleFunc("POST /api/cache/rebuild", s.rebuild)
	mux.HandleFunc("POST /api/cache/thumbs/clear", s.clearThumbnails)
	mux.HandleFunc("GET /api/search", s.search)
	mux.HandleFunc("GET /api/assets/{id}", s.asset)
	mux.HandleFunc("GET /api/packs", s.packs)
	mux.HandleFunc("PUT /api/tags", s.putTags)
	mux.HandleFunc("GET /api/packs/{key}", s.pack)
	mux.HandleFunc("PUT /api/packs/{key}/licence", s.putLicence)
	mux.HandleFunc("PUT /api/packs/{key}/tags", s.putPackTags)
	mux.HandleFunc("PUT /api/thumbs/{id}", s.putThumb)
	mux.HandleFunc("GET /api/shortlists", s.shortlists)
	mux.HandleFunc("GET /api/shortlists/{name}", s.shortlist)
	mux.HandleFunc("PUT /api/shortlists/{name}/decide", s.decideShortlist)
	mux.HandleFunc("POST /api/shortlists/{name}/close", s.closeShortlist)
	mux.HandleFunc("GET /api/games", s.games)
	mux.HandleFunc("POST /api/export", s.export)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, fmt.Errorf("no api %s %s", r.Method, r.URL.Path))
	})
	mux.HandleFunc("GET /raw/{id}", s.raw)
	mux.HandleFunc("/raw/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writeError(w, http.StatusMethodNotAllowed, fmt.Errorf("%s /raw: only GET", r.Method))
			return
		}
		writeError(w, http.StatusNotFound, fmt.Errorf("/raw needs an asset's id: /raw/<id>"))
	})
	mux.HandleFunc("GET /thumb/{id}", s.thumb)
	mux.HandleFunc("/thumb/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writeError(w, http.StatusMethodNotAllowed, fmt.Errorf("%s /thumb: only GET", r.Method))
			return
		}
		writeError(w, http.StatusNotFound, fmt.Errorf("/thumb needs an asset's id: /thumb/<id>"))
	})
	mux.HandleFunc("GET /app.js", s.file("app.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /static/viewer3d.js", s.file("viewer3d.js", "text/javascript; charset=utf-8"))
	mux.HandleFunc("GET /style.css", s.file("style.css", "text/css; charset=utf-8"))
	mux.HandleFunc("GET /fonts/{name}", s.font)
	mux.HandleFunc("GET /sprites/{name}", s.sprite)
	mux.HandleFunc("GET /css/{name}", s.css)
	mux.HandleFunc("/", s.page)
	return guard(mux)
}

// Serve serves h on l until it fails.
func Serve(l net.Listener, h http.Handler) error {
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 10 * time.Second}
	return srv.Serve(l)
}

// guard answers only the browser on this machine (decisions/0007): a Host
// other than localhost or 127.0.0.1 is a dns-rebinding page, refused; a
// request that may write must be json, which a cross-site form cannot send.
// nothing is sniffed.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !loopbackHost(r.Host) {
			writeError(w, http.StatusForbidden, fmt.Errorf("host %q refused: burk answers only localhost and 127.0.0.1", r.Host))
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if err != nil || mt != "application/json" {
				writeError(w, http.StatusUnsupportedMediaType, fmt.Errorf("%s %s: send application/json", r.Method, r.URL.Path))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// loopbackHost says whether host, a Host header with or without its port,
// names this machine as burk binds it.
func loopbackHost(host string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	return host == "localhost" || host == "127.0.0.1"
}

// page serves index.html for every path the app routes.
func (s *server) page(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		writeError(w, http.StatusMethodNotAllowed, fmt.Errorf("%s %s: the app's pages are GET only", r.Method, r.URL.Path))
		return
	}
	w.Header().Set("Content-Security-Policy", pageCSP)
	b, err := fs.ReadFile(s.static, "index.html")
	if err != nil {
		writeError(w, http.StatusInternalServerError, fmt.Errorf("the app's index.html: %w", err))
		return
	}
	if s.settings != nil {
		if v, err := s.readSettings(); err == nil && (v.Theme == "dark" || v.Theme == "light") {
			b = bytes.Replace(b, []byte("<html lang=\"en\">"), []byte("<html lang=\"en\" data-theme=\""+v.Theme+"\">"), 1)
		}
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write(b)
}

// file serves the app's file called name as contentType.
func (s *server) file(name, contentType string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		b, err := fs.ReadFile(s.static, name)
		if err != nil {
			writeError(w, http.StatusInternalServerError, fmt.Errorf("the app's %s: %w", name, err))
			return
		}
		w.Header().Set("Content-Type", contentType)
		w.Write(b)
	}
}

// font serves one of the ui's fonts from static/fonts: burk's own origin,
// so the page's csp needs no font-src of its own.
func (s *server) font(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	b, err := fs.ReadFile(s.static, "fonts/"+name)
	kind := ""
	switch path.Ext(name) {
	case ".ttf":
		kind = "font/ttf"
	case ".woff2":
		kind = "font/woff2"
	}
	if err != nil || kind == "" {
		writeError(w, http.StatusNotFound, fmt.Errorf("no font /fonts/%s in the ui", name))
		return
	}
	w.Header().Set("Content-Type", kind)
	w.Write(b)
}

// sprite serves one of the ui's pixel svgs from static/sprites: the
// placeholder sprites drawn in figma (decisions/0013, 0015), shown by the
// page as css images from burk's own origin. one opened as a page runs
// nothing: its own policy allows no script.
func (s *server) sprite(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	b, err := fs.ReadFile(s.static, "sprites/"+name)
	if err != nil || !strings.HasSuffix(name, ".svg") {
		writeError(w, http.StatusNotFound, fmt.Errorf("no sprite /sprites/%s in the ui", name))
		return
	}
	w.Header().Set("Content-Type", "image/svg+xml")
	w.Header().Set("Content-Security-Policy", "default-src 'none'")
	w.Write(b)
}

// css serves one of the screens' stylesheets from static/css, loaded by
// index.html after style.css.
func (s *server) css(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	b, err := fs.ReadFile(s.static, "css/"+name)
	if err != nil || !strings.HasSuffix(name, ".css") {
		writeError(w, http.StatusNotFound, fmt.Errorf("no stylesheet /css/%s in the ui", name))
		return
	}
	w.Header().Set("Content-Type", "text/css; charset=utf-8")
	w.Write(b)
}

// shape is a json shape of api.go.
type shape interface {
	ShortlistsResponse | ShortlistResponse | Asset | SearchResult | []PackRow | PackInfo | Games | ExportPlan | ErrorBody | Settings | CacheRebuild | ThumbsCleared
}

// writeJSON answers v as json with status.
func writeJSON[T shape](w http.ResponseWriter, status int, v T) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

// writeError answers err as an ErrorBody with status.
func writeError(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, ErrorBody{Error: err.Error()})
}
