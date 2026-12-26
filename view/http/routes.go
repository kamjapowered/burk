package http

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/service"
)

// searchLimit is how many hits /api/search answers when limit is not given,
// as burk search prints. maxSearchLimit is the most one page answers: a
// larger limit is clamped to it, the grid's largest fetch (MAX_PAGE in
// grid.ts). the cli has no cap.
const (
	searchLimit    = 50
	maxSearchLimit = 2000
)

// rawCSP keeps a pack's file opened in a tab from running as burk: an svg or
// an html page is a document, and a sandbox gives it an opaque origin with
// no script.
const rawCSP = "sandbox; default-src 'none'"

// rawTypes are the content types /raw serves, by extension. a pdf and a
// file with none (LICENSE, COPYING) are licences the pack page links, which
// the browser shows. anything else, html included, is
// application/octet-stream: never run on burk's origin.
var rawTypes = map[string]string{
	"":       "text/plain; charset=utf-8",
	".pdf":   "application/pdf",
	".png":   "image/png",
	".jpg":   "image/jpeg",
	".jpeg":  "image/jpeg",
	".gif":   "image/gif",
	".webp":  "image/webp",
	".bmp":   "image/bmp",
	".svg":   "image/svg+xml",
	".ogg":   "audio/ogg",
	".wav":   "audio/wav",
	".mp3":   "audio/mpeg",
	".flac":  "audio/flac",
	".mp4":   "video/mp4",
	".webm":  "video/webm",
	".mov":   "video/quicktime",
	".ttf":   "font/ttf",
	".otf":   "font/otf",
	".woff":  "font/woff",
	".woff2": "font/woff2",
	".txt":   "text/plain; charset=utf-8",
	".md":    "text/plain; charset=utf-8",
}

// refresh brings the index in step with the packs, as every command does
// first (decisions/0004).
func (s *server) refresh() error {
	s.refreshing.Lock()
	defer s.refreshing.Unlock()
	return s.refreshIndex()
}

func (s *server) refreshIndex() error {
	done, err := s.x.Run(s.roots, false)
	for _, p := range done.Unreadable {
		fmt.Fprintf(s.warn, "warning: %s is unreadable: %s\n", p.Key, p.Error)
	}
	return err
}

// search is GET /api/search?q=&kind=&pack=&tag=&limit=&after=: burk
// search, as json; after= is the next of the page before. a pack or a tag
// alone, with no word, is a search.
func (s *server) search(w http.ResponseWriter, r *http.Request) {
	v := r.URL.Query()
	limit := searchLimit
	if l := v.Get("limit"); l != "" {
		n, err := strconv.Atoi(l)
		if err != nil {
			writeError(w, http.StatusBadRequest, fmt.Errorf("limit %q: want a whole number", l))
			return
		}
		limit = min(n, maxSearchLimit)
	}
	q, err := service.NewQuery([]string{v.Get("q")}, v.Get("kind"), v["tag"], limit)
	if err != nil {
		writeError(w, http.StatusBadRequest, err)
		return
	}
	q.After = v.Get("after")
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	page, err := s.x.Search(q, v.Get("pack"))
	switch {
	case errors.Is(err, service.ErrNoPack), errors.Is(err, model.ErrBadCursor):
		writeError(w, http.StatusBadRequest, err)
		return
	case errors.Is(err, model.ErrStaleCursor):
		writeError(w, http.StatusConflict, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	out := SearchResult{
		Total:     page.Total,
		Counts:    map[string]int{},
		TagCounts: page.TagCounts,
		Hits:      make([]Asset, 0, len(page.Hits)),
		Next:      page.Next,
	}
	for _, k := range model.TabKinds() {
		out.Counts[string(k)] = page.Counts[k]
	}
	for _, h := range page.Hits {
		a := assetOf(h.Asset)
		a.PackName = h.PackName
		out.Hits = append(out.Hits, a)
	}
	writeJSON(w, http.StatusOK, out)
}

// packs is GET /api/packs: every pack, nested zips included, by key, each
// with all a row of the packs view shows.
func (s *server) packs(w http.ResponseWriter, r *http.Request) {
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	rows, err := s.x.PackRows()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	out := make([]PackRow, 0, len(rows))
	for _, p := range rows {
		out = append(out, packRowOf(p))
	}
	writeJSON(w, http.StatusOK, out)
}

// asset is GET /api/assets/{id}: burk info of an asset, as json.
func (s *server) asset(w http.ResponseWriter, r *http.Request) {
	if err := s.refresh(); err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	s.answerAsset(w, r.PathValue("id"))
}

// answerAsset answers the asset with id as /api/assets/{id} does: its
// facts, with its own tags and its packs'.
func (s *server) answerAsset(w http.ResponseWriter, id string) {
	info, ok, err := s.x.AssetInfo(id)
	switch {
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	case !ok:
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", id))
		return
	}
	a := assetOf(info.Asset)
	a.Tags = info.Tags
	a.DerivedTags = info.DerivedTags
	for _, t := range info.PackTags {
		a.PackTags = append(a.PackTags, PackTag{Tag: t.Word, Pack: t.Pack})
	}
	writeJSON(w, http.StatusOK, a)
}

// raw is GET /raw/{id}?trim=: the asset's bytes, with range requests; an
// audio asset's with its silence cut when trim is 1.
func (s *server) raw(w http.ResponseWriter, r *http.Request) {
	s.refreshing.RLock()
	id := r.PathValue("id")
	a, ok, err := s.x.LookupAsset(id)
	s.refreshing.RUnlock()
	switch {
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	case !ok:
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", id))
		return
	}
	query := r.URL.Query()
	db := 0
	if query.Has("db") {
		db, err = strconv.Atoi(query.Get("db"))
		if err != nil || model.CheckAudioTrimDB(db) != nil {
			writeError(w, http.StatusBadRequest, fmt.Errorf("db %q: choose -50, -40, -36 or -30", query.Get("db")))
			return
		}
	}
	var raw service.Raw
	if query.Get("trim") == "1" {
		if db == 0 {
			db, err = s.audioTrimDB()
			if err != nil {
				writeError(w, http.StatusInternalServerError, err)
				return
			}
		}
		raw, err = s.x.TrimmedRaw(s.roots, a, db)
	} else {
		raw, err = s.x.RawAsset(s.roots, a)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	defer raw.Close()
	serveRaw(w, r, raw)
}

// serveRaw answers raw's bytes as /raw does: sandboxed, by extension's
// content type, with range requests when they seek.
func serveRaw(w http.ResponseWriter, r *http.Request, raw service.Raw) {
	ct, known := rawTypes[strings.ToLower(path.Ext(raw.Asset.Path))]
	if !known {
		ct = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Content-Security-Policy", rawCSP)
	if raw.Content != nil {
		http.ServeContent(w, r, path.Base(raw.Asset.Path), time.Time{}, raw.Content)
		return
	}
	// a deflated entry over the cache's budget cannot seek: whole, once.
	w.Header().Set("Accept-Ranges", "none")
	w.Header().Set("Content-Length", strconv.FormatInt(raw.Asset.Size, 10))
	if r.Method != http.MethodHead {
		io.Copy(w, raw.Stream)
	}
}

// thumb is GET /thumb/{id}: what a tile shows of an image or a model, a
// model's once the browser has put it. a small image or
// an svg is served as /raw serves it; a larger one is its png thumbnail,
// sandboxed the same. what has no thumbnail is a 404, so the tile draws its
// own face.
func (s *server) thumb(w http.ResponseWriter, r *http.Request) {
	s.refreshing.RLock()
	id := r.PathValue("id")
	a, ok, err := s.x.LookupAsset(id)
	s.refreshing.RUnlock()
	if err != nil {
		writeError(w, http.StatusInternalServerError, err)
		return
	}
	if !ok {
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", id))
		return
	}
	th, ok, err := s.x.ThumbAsset(r.Context(), s.roots, a)
	switch {
	case r.Context().Err() != nil:
		return // the browser went away: nobody reads an answer
	case errors.Is(err, model.ErrNoThumb):
		writeError(w, http.StatusNotFound, err)
		return
	case err != nil:
		writeError(w, http.StatusInternalServerError, err)
		return
	case !ok:
		writeError(w, http.StatusNotFound, fmt.Errorf("no asset %q", id))
		return
	}
	defer th.Close()
	if th.PNG == nil {
		serveRaw(w, r, th.Raw)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Security-Policy", rawCSP)
	http.ServeContent(w, r, "thumb.png", time.Time{}, bytes.NewReader(th.PNG))
}

// assetOf is a's json shape, what is unknown left out.
func assetOf(a model.Asset) Asset {
	out := Asset{
		ID:         a.ID,
		Kind:       string(a.Kind),
		Pack:       a.Pack,
		Path:       a.Path,
		Size:       a.Size,
		Width:      a.Width,
		Height:     a.Height,
		DurationMS: a.Duration.Milliseconds(),
	}
	if a.HasCRC32 {
		out.CRC32 = fmt.Sprintf("%08x", a.CRC32)
	}
	return out
}
