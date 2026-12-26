package service

import (
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"io/fs"
	"path"
	"slices"
	"strings"
	"time"

	"burk/domain/model"
	"burk/domain/pack"
	"burk/domain/port"
)

// Index keeps the index in step with the packs under the roots, nested zips
// included (decisions/0004).
type Index struct {
	open  port.Opener
	index port.Index
	probe port.Prober // nil reads no metadata
	// licences holds the owner's confirmations: Info, Confirm and
	// Unlicensed read it, so they need WithLicences.
	licences port.Licences
	games    port.Games // where Export writes; set by WithGames
	// tags holds the owner's tags: Run copies them into the search terms,
	// Info and Tag read them. nil is no tag.
	tags port.Tags
	// shortlists holds the owner's shortlists; set by WithShortlists.
	shortlists port.Shortlists
	// cache keeps the entries Raw read, decompressed; nil reads each time.
	cache port.Cache
	// trimmer cuts audio silence; set by WithTrimmer.
	trimmer port.AudioTrimmer
	// thumbs makes and keeps the thumbnails Thumb serves; set by WithThumbs.
	thumbs port.Thumbs
	// decodes holds a token per thumbnail being made, thumbDecodes at most.
	decodes chan struct{}
}

// NewIndex returns the index use case over open and index. it reads no
// metadata until WithProber gives it a probe.
func NewIndex(open port.Opener, index port.Index) *Index {
	return &Index{open: open, index: index}
}

// WithProber makes x read each image's size and each sound's length of the
// packs it reads, with probe.
func (x *Index) WithProber(probe port.Prober) *Index {
	x.probe = probe
	return x
}

// WithLicences makes x read and write the owner's licence confirmations in
// licences.
func (x *Index) WithLicences(licences port.Licences) *Index {
	x.licences = licences
	return x
}

// Indexed is what a run did: the packs and assets the index holds after it,
// and the keys of the packs it added, indexed again and removed, each sorted.
type Indexed struct {
	Packs   int
	Assets  int
	New     []string
	Changed []string
	Removed []string
	First   bool // the index was empty: every pack is new
	// Unprobed counts the files this run read whose metadata the probe
	// could not read: they keep their rows, without metadata.
	Unprobed int
	// Unreadable are the packs this run tried to read and could not, sorted
	// by key, each with its Error. one unchanged since is not tried again.
	Unreadable []model.Pack
}

// Wrote says whether the run changed the index.
func (r Indexed) Wrote() bool {
	return len(r.New)+len(r.Changed)+len(r.Removed) > 0
}

// Run refreshes the index from the packs under roots: a zip whose size or
// mtime changed is read again, nested zips with it; a folder or the loose
// pack is read again when one of its files was added, removed or changed,
// and only those files are read for their crc32. what is not under roots
// is removed, so the index mirrors the roots of this run. a pack written
// gets the owner's tags with it; then those of the packs it kept are
// rewritten where tags.json changed.
// full empties the index first.
func (x *Index) Run(roots []model.Root, full bool) (Indexed, error) {
	if full {
		if err := x.index.Clear(); err != nil {
			return Indexed{}, err
		}
	}
	stored, err := x.index.Stamps()
	if err != nil {
		return Indexed{}, err
	}
	tags, err := x.readTags()
	if err != nil {
		return Indexed{}, err
	}
	r := &refresh{open: x.open, index: x.index, probe: x.probe, stored: stored, tags: tags, live: map[string]bool{}}
	r.done.First = len(stored.Packs) == 0
	err = eachRoot(x.open, roots, func(root model.Root, fsys port.FS) error {
		found, err := pack.Scan(root, fsys)
		if err != nil {
			return err
		}
		for _, f := range found {
			if err := r.pack(fsys, f); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Indexed{}, err
	}
	for k := range stored.Packs {
		if !r.live[k] {
			r.done.Removed = append(r.done.Removed, k)
		}
	}
	slices.Sort(r.done.Removed)
	if err := x.index.RemovePacks(r.done.Removed); err != nil {
		return Indexed{}, err
	}
	if err := x.retag(tags); err != nil {
		return Indexed{}, err
	}
	slices.Sort(r.done.New)
	slices.Sort(r.done.Changed)
	slices.SortFunc(r.done.Unreadable, func(a, b model.Pack) int { return strings.Compare(a.Key, b.Key) })
	r.done.Packs, r.done.Assets, err = x.index.Counts()
	return r.done, err
}

// refresh is one run: what the index held before it, and the keys of the
// packs it found.
type refresh struct {
	open   port.Opener
	index  port.Index
	probe  port.Prober
	stored port.Stored
	tags   map[string][]string // the owner's, written with each pack
	live   map[string]bool
	done   Indexed
}

// pack indexes f again when it changed, and keeps it when it did not.
func (r *refresh) pack(fsys fs.FS, f pack.Found) error {
	if r.unchanged(f) {
		r.live[f.Key] = true
		prefix := f.Key + "!/"
		for k := range r.stored.Packs {
			if strings.HasPrefix(k, prefix) {
				r.live[k] = true
			}
		}
		return nil
	}
	if f.Kind == model.PackZip {
		return r.zip(fsys, f.Path, f.Pack, f.ModTime)
	}
	return r.files(fsys, f)
}

// unchanged says whether f is as the last refresh saw it.
func (r *refresh) unchanged(f pack.Found) bool {
	old, ok := r.stored.Packs[f.Key]
	if !ok || old.Size != f.Size {
		return false
	}
	if f.Kind == model.PackZip {
		return old.ModTime.Equal(f.ModTime)
	}
	files := r.stored.Files[f.Key]
	if len(files) != len(f.Files) {
		return false
	}
	for _, file := range f.Files {
		if !same(files[file.Path], file) {
			return false
		}
	}
	return true
}

// same says whether the stored file and the file on disk have one stamp.
// a file missing from the store has a zero mtime, so it is never the same.
func same(old port.StoredFile, file pack.File) bool {
	return !old.ModTime.IsZero() && old.Size == file.Size && old.ModTime.Equal(file.ModTime)
}

// files writes the folder or loose pack f, reading the crc32 and the
// metadata of each file that is new or changed. an archive is never opened,
// so it has no crc32.
func (r *refresh) files(fsys fs.FS, f pack.Found) error {
	assets := make([]model.Asset, len(f.Files))
	mtimes := make([]time.Time, len(f.Files))
	old := r.stored.Files[f.Key]
	for i, file := range f.Files {
		a := model.NewAsset(f.Key, file.Path, file.Size)
		o := old[file.Path]
		kept := same(o, file)
		name := file.Path
		if f.Path != "" {
			name = path.Join(f.Path, file.Path)
		}
		if kept && o.HasCRC32 {
			a.CRC32, a.HasCRC32 = o.CRC32, true
		} else if a.Kind != model.KindArchive {
			sum, err := checksum(fsys, name)
			if err != nil {
				return fmt.Errorf("index %s: %w", f.Key, err)
			}
			a.CRC32, a.HasCRC32 = sum, true
		}
		if kept {
			a.Meta = o.Meta
		} else if !probeOne(r.probe, fsys, name, &a) {
			r.done.Unprobed++
		}
		assets[i], mtimes[i] = a, file.ModTime
	}
	return r.write(port.Stamped{Pack: f.Pack, Assets: assets, ModTimes: mtimes})
}

// checksum reads the file called name in fsys whole for its crc32.
func checksum(fsys fs.FS, name string) (uint32, error) {
	file, err := fsys.Open(name)
	if err != nil {
		return 0, fmt.Errorf("crc32 of %s: %w", name, err)
	}
	defer file.Close()
	h := crc32.NewIEEE()
	if _, err := io.Copy(h, file); err != nil {
		return 0, fmt.Errorf("crc32 of %s: %w", name, err)
	}
	return h.Sum32(), nil
}

// zip writes each zip the zip p, called name in fsys, holds as a pack of its
// own, then p itself. mtime is the zip's on disk, zero for a nested one. p's
// stamp is committed last: a run stopped halfway leaves the old stamp, so the
// next run reads the zip again instead of keeping stale nested packs. a zip
// that cannot be read is written as unreadable (decisions/0029).
func (r *refresh) zip(fsys fs.FS, name string, p model.Pack, mtime time.Time) error {
	z, err := r.open.OpenZip(fsys, name)
	if err != nil {
		return r.unreadable(p, mtime, err)
	}
	defer z.Close()
	entries, err := z.Entries()
	if err != nil {
		return r.unreadable(p, mtime, err)
	}
	var assets []model.Asset
	var nested []port.Entry
	for _, e := range entries {
		if pack.IsZip(e.Path) {
			nested = append(nested, e)
			continue
		}
		a := model.NewAsset(p.Key, e.Path, e.Size)
		a.CRC32, a.HasCRC32 = e.CRC32, true
		assets = append(assets, a)
	}
	for _, e := range nested {
		inner := model.Pack{
			Key:  p.Key + "!/" + e.Path,
			Name: pack.ZipName(e.Path),
			Kind: model.PackZip,
			Path: p.Path + "!/" + e.Path,
			Size: e.Size,
		}
		if err := r.zip(z, e.Path, inner, time.Time{}); err != nil {
			return err
		}
	}
	r.done.Unprobed += probeAll(r.probe, z, assets)
	return r.write(port.Stamped{Pack: p, ModTime: mtime, Assets: assets})
}

// unreadable writes p with no assets and why it could not be read, when err
// is a port.BadZip. any other error (permissions, the disk) stops the run:
// its end changes neither size nor mtime, so the zip would never be tried
// again.
func (r *refresh) unreadable(p model.Pack, mtime time.Time, err error) error {
	var bad *port.BadZip
	if !errors.As(err, &bad) {
		return fmt.Errorf("index %s: %w", p.Key, err)
	}
	// the opener's wrapping names the file, which p's key already does.
	why := bad.Err
	if cause := errors.Unwrap(why); cause != nil {
		why = cause
	}
	p.Error = why.Error()
	r.done.Unreadable = append(r.done.Unreadable, p)
	return r.write(port.Stamped{Pack: p, ModTime: mtime})
}

// write replaces the pack in the index, with the tags that apply to it, and
// records it as new or changed.
func (r *refresh) write(s port.Stamped) error {
	s.Tags = stampedTags(r.tags, s)
	if err := r.index.ReplaceStamped(s); err != nil {
		return err
	}
	key := s.Pack.Key
	r.live[key] = true
	if _, ok := r.stored.Packs[key]; ok {
		r.done.Changed = append(r.done.Changed, key)
	} else {
		r.done.New = append(r.done.New, key)
	}
	return nil
}
