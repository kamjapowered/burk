package packfs

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"

	"burk/domain/port"
)

// Opener opens roots and zips, nested ones from memory.
type Opener struct{}

var _ port.Opener = Opener{}

// OpenRoot opens the folder at path, absolute. a zip is refused: given as a
// root, its inside would turn into folder packs.
func (Opener) OpenRoot(path string) (port.FS, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, fmt.Errorf("root %s: %w", path, err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("root %s is not a folder: a root holds packs", path)
	}
	return Open(path)
}

// OpenZip opens the zip called name inside fsys. a zip on disk is read
// through its file, its table of contents only; a zip inside a zip cannot be
// read from the middle, so it is read whole into memory.
func (Opener) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	f, err := openFile(fsys, name)
	if err != nil {
		return nil, fmt.Errorf("open zip %s: %w", name, err)
	}
	if ra, ok := f.(io.ReaderAt); ok {
		info, err := f.Stat()
		if err != nil {
			f.Close()
			return nil, fmt.Errorf("open zip %s: %w", name, err)
		}
		r, err := newReader(ra, info.Size())
		if err != nil {
			f.Close()
			return nil, fmt.Errorf("open zip %s: %w", name, err)
		}
		return zipFS{Reader: r, file: f}, nil
	}
	data, err := io.ReadAll(f)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return nil, fmt.Errorf("read zip %s: %w", name, err)
	}
	r, err := newReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, fmt.Errorf("open zip %s: %w", name, err)
	}
	return zipFS{Reader: r}, nil
}

// openFile opens name in fsys. inside a zip, name is looked up as the table
// of contents spells it: a name that is not utf-8 (an old zip's cp437) is not
// a valid fs.FS path, but it is still a file.
func openFile(fsys fs.FS, name string) (fs.File, error) {
	z, ok := fsys.(zipFS)
	if !ok {
		return fsys.Open(name)
	}
	for _, f := range z.File {
		if f.Name == name {
			rc, err := f.Open()
			if err != nil {
				return nil, err
			}
			return entryFile{ReadCloser: rc, f: f}, nil
		}
	}
	return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
}

// entryFile is a zip entry opened by its table of contents name.
type entryFile struct {
	io.ReadCloser
	f *zip.File
}

func (e entryFile) Stat() (fs.FileInfo, error) { return e.f.FileInfo(), nil }

// newReader reads a zip's table of contents. an entry named like ../x is
// only ever listed and read through fs.FS, which cleans it, so the insecure
// path warning is not an error here.
func newReader(r io.ReaderAt, size int64) (*zip.Reader, error) {
	z, err := zip.NewReader(r, size)
	if errors.Is(err, zip.ErrInsecurePath) {
		err = nil
	}
	return z, err
}

// zipFS is an opened zip. file is the zip's file on disk, nil for a zip read
// into memory.
type zipFS struct {
	*zip.Reader
	file fs.File
}

// Entries lists the zip's files from its table of contents: folders, named
// with a trailing slash, are left out.
func (z zipFS) Entries() ([]port.Entry, error) {
	out := make([]port.Entry, 0, len(z.File))
	for _, f := range z.File {
		if strings.HasSuffix(f.Name, "/") {
			continue
		}
		out = append(out, port.Entry{Path: f.Name, Size: int64(f.UncompressedSize64), CRC32: f.CRC32})
	}
	return out, nil
}

func (z zipFS) Close() error {
	if z.file == nil {
		return nil
	}
	return z.file.Close()
}
