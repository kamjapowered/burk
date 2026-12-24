package http

import (
	"fmt"
	"net/http"
)

func (s *server) shortlistStub(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusNotImplemented, fmt.Errorf("shortlists not implemented"))
}
