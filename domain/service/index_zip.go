package service

import (
	"errors"
	"fmt"
	"io/fs"
	"time"

	"burk/domain/model"
	"burk/domain/pack"
	"burk/domain/port"
)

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
		if r.hideDotfiles && pack.IsDotPath(e.Path) {
			continue
		}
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
