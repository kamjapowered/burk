// Package port holds the interfaces the services need from the adapters. It
// imports only the stdlib and domain.
package port

import (
	"io"
	"io/fs"
)

// FS is an opened root or zip. Close releases it.
type FS interface {
	fs.FS
	io.Closer
}

// Zip is an opened zip: its files, and its table of contents.
type Zip interface {
	FS
	// Entries lists the zip's files from its table of contents, without
	// decompressing any. folders are not entries.
	Entries() ([]Entry, error)
}

// Entry is a file in a zip, as its table of contents describes it.
type Entry struct {
	Path  string // slash-separated, inside the zip
	Size  int64  // bytes, uncompressed
	CRC32 uint32
}

// BadZip is the error of a zip whose bytes are not a readable archive: empty,
// truncated or corrupt. any other error of OpenZip is not the zip's content.
type BadZip struct{ Err error }

func (e *BadZip) Error() string { return e.Err.Error() }

func (e *BadZip) Unwrap() error { return e.Err }

// Opener opens roots and the zips under them.
type Opener interface {
	// OpenRoot opens the folder at path, absolute. a missing path, or one
	// that is not a folder, is an error naming it.
	OpenRoot(path string) (FS, error)
	// OpenZip opens the zip called name inside fsys, a root or another zip.
	// a zip nested in a zip is read whole into memory. a zip that cannot be
	// read for what it holds is a *BadZip.
	OpenZip(fsys fs.FS, name string) (Zip, error)
}
