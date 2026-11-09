package packfs

import (
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"burk/domain/port"
)

// Pool is an Opener that keeps every zip on disk open once opened, its
// table of contents read and its names mapped, for burk serve: a large
// zip's table of contents costs more to read than most of its entries. a
// zip is opened again when its size or mtime changes (the refresh's stamp),
// and dropped when it is gone. a zip inside a zip is not kept: it is read
// whole on demand, as Opener does. Close closes them all.
type Pool struct {
	inner port.Opener
	mu    sync.Mutex
	zips  map[string]*pooledZip
}

var _ port.Opener = (*Pool)(nil)

// NewPool returns a pool opening through inner.
func NewPool(inner port.Opener) *Pool {
	return &Pool{inner: inner, zips: map[string]*pooledZip{}}
}

// pooledZip is a kept zip: what inner opened, the stamp it was opened at,
// and how many handles to it are open. a stale zip is closed when its last
// handle is.
type pooledZip struct {
	zip   port.Zip
	size  int64
	mtime time.Time
	users int
	stale bool
}

// poolRoot is a root opened by the pool: it knows its folder, so the zips
// in it are kept by path.
type poolRoot struct {
	port.FS
	dir string
}

// OpenRoot opens the folder at path through inner, and drops the kept zips
// under it that changed or are gone.
func (p *Pool) OpenRoot(path string) (port.FS, error) {
	fsys, err := p.inner.OpenRoot(path)
	if err != nil {
		return nil, err
	}
	p.mu.Lock()
	for key, z := range p.zips {
		if strings.HasPrefix(key, path+string(filepath.Separator)) && !z.current(key) {
			p.retire(key, z)
		}
	}
	p.mu.Unlock()
	return poolRoot{FS: fsys, dir: path}, nil
}

// OpenZip opens the zip called name inside fsys: a zip in a root the pool
// opened is kept, and handed out again while its stamp holds; any other
// goes to inner.
func (p *Pool) OpenZip(fsys fs.FS, name string) (port.Zip, error) {
	root, ok := fsys.(poolRoot)
	if !ok {
		return p.inner.OpenZip(fsys, name)
	}
	key := filepath.Join(root.dir, filepath.FromSlash(name))
	p.mu.Lock()
	defer p.mu.Unlock()
	z := p.zips[key]
	if z != nil && !z.current(key) {
		p.retire(key, z)
		z = nil
	}
	if z == nil {
		info, err := os.Stat(key)
		if err != nil {
			return p.inner.OpenZip(root.FS, name)
		}
		opened, err := p.inner.OpenZip(root.FS, name)
		if err != nil {
			return nil, err
		}
		z = &pooledZip{zip: opened, size: info.Size(), mtime: info.ModTime()}
		p.zips[key] = z
	}
	z.users++
	return &zipHandle{Zip: z.zip, pool: p, z: z}, nil
}

// current says whether the zip at path is still the one z holds.
func (z *pooledZip) current(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Size() == z.size && info.ModTime().Equal(z.mtime)
}

// retire drops z from the pool, closing it now if nothing holds it, else
// when its last handle closes. p.mu is held.
func (p *Pool) retire(key string, z *pooledZip) {
	delete(p.zips, key)
	z.stale = true
	if z.users == 0 {
		z.zip.Close()
	}
}

// Close closes every kept zip; one still in use closes with its last handle.
func (p *Pool) Close() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	var first error
	for key, z := range p.zips {
		delete(p.zips, key)
		z.stale = true
		if z.users == 0 {
			if err := z.zip.Close(); err != nil && first == nil {
				first = err
			}
		}
	}
	return first
}

// zipHandle is a kept zip handed out: Close releases it, and closes it
// only when it is stale and this was its last handle.
type zipHandle struct {
	port.Zip
	pool *Pool
	z    *pooledZip
	once sync.Once
}

func (h *zipHandle) Close() error {
	var err error
	h.once.Do(func() {
		h.pool.mu.Lock()
		defer h.pool.mu.Unlock()
		if h.z.users--; h.z.users == 0 && h.z.stale {
			err = h.z.zip.Close()
		}
	})
	return err
}
