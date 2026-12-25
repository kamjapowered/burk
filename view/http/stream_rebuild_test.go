package http_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
)

type pausedResponse struct {
	http.ResponseWriter
	started chan struct{}
	resume  chan struct{}
	once    sync.Once
}

func (w *pausedResponse) Write(p []byte) (int, error) {
	w.once.Do(func() { close(w.started); <-w.resume })
	return w.ResponseWriter.Write(p)
}

func TestRebuildDoesNotWaitForRawResponseStreaming(t *testing.T) {
	h := newPagedServed(t)
	ids, _ := walkSearch(t, h, url.Values{"q": {"cell"}})
	if len(ids) == 0 {
		t.Fatal("no asset")
	}
	w := &pausedResponse{ResponseWriter: httptest.NewRecorder(), started: make(chan struct{}), resume: make(chan struct{})}
	done := make(chan struct{})
	go func() { h.ServeHTTP(w, httptest.NewRequest("GET", "http://localhost/raw/"+ids[0], nil)); close(done) }()
	select {
	case <-w.started:
	case <-time.After(5 * time.Second):
		t.Fatal("raw did not start")
	}
	defer func() { close(w.resume); <-done }()
	rebuilt := make(chan int, 1)
	go func() {
		response := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "http://localhost/api/cache/rebuild", strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		h.ServeHTTP(response, req)
		rebuilt <- response.Code
	}()
	select {
	case status := <-rebuilt:
		if status != http.StatusOK {
			t.Fatalf("rebuild: %d", status)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("rebuild waited for a paused response")
	}
}
