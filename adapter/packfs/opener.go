package packfs

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"strings"
	"sync"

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
	z, err := openZip(fsys, name)
	if err != nil && badZip(err) {
		err = &port.BadZip{Err: err}
	}
	return z, err
}

// badZip says whether err is about the zip's bytes, not about reaching them.
func badZip(err error) bool {
	var corrupt flate.CorruptInputError
	var internal flate.InternalError
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) || errors.As(err, &corrupt) || errors.As(err, &internal) {
		return true
	}
	for errors.Unwrap(err) != nil {
		err = errors.Unwrap(err)
	}
	// archive/zip exports no sentinel for some of its errors, and an offset
	// a corrupt table makes negative fails in the reader under it.
	return strings.HasPrefix(err.Error(), "zip: ") || strings.HasSuffix(err.Error(), "negative offset")
}

// openZip is OpenZip, its errors not yet told apart.
func openZip(fsys fs.FS, name string) (port.Zip, error) {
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
		return newZipFS(r, ra, f), nil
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
	return newZipFS(r, bytes.NewReader(data), nil), nil
}

// Open opens the file called name: a decoded cp437 name through its raw
// entry, else the entry its table of contents spells name, else what the
// fs.FS lookup finds (a folder, a name to clean). the first two never build
// archive/zip's sorted file list, which costs a large zip more than reading
// its table of contents. a stored entry opens as a storedFile, which seeks.
func (z zipFS) Open(name string) (fs.File, error) {
	if zf, ok := z.decoded[name]; ok {
		return z.openEntry(zf)
	}
	if zf := z.names.lookup(z.File, name); zf != nil {
		return z.openEntry(zf)
	}
	return z.Reader.Open(name)
}

// openEntry opens zf: a stored entry as a storedFile over the zip's bytes,
// a deflated one through its decompressor.
func (z zipFS) openEntry(zf *zip.File) (fs.File, error) {
	if zf.Method == zip.Store {
		off, err := zf.DataOffset()
		if err != nil {
			return nil, err
		}
		return storedFile{SectionReader: io.NewSectionReader(z.ra, off, int64(zf.UncompressedSize64)), f: zf}, nil
	}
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

// storedFile is a stored entry: its bytes are the zip's, read in place, so
// it seeks and reads at an offset without reading what comes before. its
// crc32 is not checked: export and /raw check what they read themselves.
type storedFile struct {
	*io.SectionReader
	f *zip.File
}

func (e storedFile) Stat() (fs.FileInfo, error) { return e.f.FileInfo(), nil }

func (storedFile) Close() error { return nil }

// entryNames finds a file entry by its raw name, the first of that name,
// the map built on first use: a zip only listed never pays for it.
type entryNames struct {
	once   sync.Once
	byName map[string]*zip.File
}

// lookup returns the file entry called name among files, nil when there is
// none.
func (s *entryNames) lookup(files []*zip.File, name string) *zip.File {
	s.once.Do(func() {
		s.byName = make(map[string]*zip.File, len(files))
		for _, f := range files {
			if _, dup := s.byName[f.Name]; !dup && !strings.HasSuffix(f.Name, "/") {
				s.byName[f.Name] = f
			}
		}
	})
	return s.byName[name]
}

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

// zipFS is an opened zip. ra is its bytes; file is the zip's file on disk,
// nil for a zip read into memory. decoded maps the cp437 names it lists to
// their raw entries.
type zipFS struct {
	*zip.Reader
	ra      io.ReaderAt
	file    fs.File
	decoded map[string]*zip.File
	names   *entryNames
}

// utf8Flag is the zip general purpose bit saying a name is utf-8.
const utf8Flag = 0x800

func newZipFS(r *zip.Reader, ra io.ReaderAt, file fs.File) zipFS {
	z := zipFS{Reader: r, ra: ra, file: file, names: &entryNames{}}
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
