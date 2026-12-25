// Package ui holds the browser app: its typescript sources, and static/,
// the files burk serve embeds. It imports nothing of burk.
package ui

import (
	"embed"
	"io/fs"
)

//go:embed static
var static embed.FS

// Files returns the app's files: index.html, app.js, viewer3d.js, style.css, css/ (each
// screen's stylesheet), fonts/ (the two fonts with their licence texts) and
// sprites/ (the pixel svgs).
func Files() fs.FS {
	sub, err := fs.Sub(static, "static")
	if err != nil {
		panic(err) // static is embedded: it is always there
	}
	return sub
}
