// Package http is the browser's interface: the server, its routes and the
// json shapes the browser reads (api.go). It is the only package that
// imports net/http. It calls domain/service, never an adapter.
package http

import (
	"errors"
	"io/fs"
	"net"
	"net/http"

	"burk/domain/model"
	"burk/domain/service"
)

// NewHandler returns burk serve's handler: the api over x, /raw out of the
// packs under roots, and the app's files from static (index.html, app.js,
// style.css), every request guarded (decisions/0007).
func NewHandler(x *service.Index, roots []model.Root, static fs.FS) http.Handler {
	return http.NotFoundHandler()
}

// Serve serves h on l until it fails.
func Serve(l net.Listener, h http.Handler) error {
	return errors.New("todo")
}
