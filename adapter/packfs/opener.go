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
	f, err := fsys.Open(name)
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
		return newZipFS(r, f), nil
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
	return newZipFS(r, nil), nil
}

// Open opens the file called name. a decoded cp437 name is opened through
// its raw entry. otherwise name is looked up as the table of contents spells
// it when the fs.FS lookup fails: a raw name that is not utf-8 is not a valid
// fs.FS path, but it is still a file.
func (z zipFS) Open(name string) (fs.File, error) {
	if zf, ok := z.decoded[name]; ok {
		return openEntry(zf)
	}
	f, err := z.Reader.Open(name)
	if err == nil {
		return f, nil
	}
	for _, zf := range z.File {
		if zf.Name == name {
			return openEntry(zf)
		}
	}
	return nil, err
}

func openEntry(zf *zip.File) (fs.File, error) {
	rc, err := zf.Open()
	if err != nil {
		return nil, err
	}
	return entryFile{ReadCloser: rc, f: zf}, nil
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
// into memory. decoded maps the cp437 names it lists to their raw entries.
type zipFS struct {
	*zip.Reader
	file    fs.File
	decoded map[string]*zip.File
}

// utf8Flag is the zip general purpose bit saying a name is utf-8.
const utf8Flag = 0x800

func newZipFS(r *zip.Reader, file fs.File) zipFS {
	z := zipFS{Reader: r, file: file}
	for _, f := range r.File {
		name := entryName(f)
		if name == f.Name {
			continue
		}
		if z.decoded == nil {
			z.decoded = map[string]*zip.File{}
		}
		z.decoded[name] = f
	}
	return z
}

// entryName is the name f is listed by: its raw name, decoded from cp437
// when the utf-8 flag is clear and the name is not utf-8.
func entryName(f *zip.File) string {
	if f.Flags&utf8Flag != 0 {
		return f.Name
	}
	return decodeCP437(f.Name)
}

// Entries lists the zip's files from its table of contents: folders, named
// with a trailing slash, are left out.
func (z zipFS) Entries() ([]port.Entry, error) {
	out := make([]port.Entry, 0, len(z.File))
	for _, f := range z.File {
		if strings.HasSuffix(f.Name, "/") {
			continue
		}
		out = append(out, port.Entry{Path: entryName(f), Size: int64(f.UncompressedSize64), CRC32: f.CRC32})
	}
	return out, nil
}

func (z zipFS) Close() error {
	if z.file == nil {
		return nil
	}
	return z.file.Close()
}
