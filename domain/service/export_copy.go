package service

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"path"
	"slices"
	"strings"

	"burk/domain/model"
	"burk/domain/port"
)

// copyNew copies each new step's asset from its pack into game, and returns
// the sum of each file it wrote, by file, those before a failure included.
// each pack is opened once.
func (x *Index) copyNew(roots []model.Root, game port.Game, steps []Step, db int) (map[string]model.FileSum, error) {
	written := map[string]model.FileSum{}
	if !slices.ContainsFunc(steps, func(s Step) bool { return s.Outcome == OutcomeNew }) {
		return written, nil
	}
	src, err := x.packSource(roots)
	if err != nil {
		return nil, err
	}
	defer src.close()
	for _, s := range steps {
		if s.Outcome != OutcomeNew {
			continue
		}
		sum, err := x.copyStep(src, game, s, db)
		if err != nil {
			return written, fmt.Errorf("export %s to %s: %w", s.Asset.Locator, s.File, err)
		}
		written[s.File] = sum
	}
	return written, nil
}

// copyAsset streams s's asset out of its pack into s.File, refusing what
// does not match the index's size and crc32, and returns what it wrote.
func copyAsset(src *packSource, game port.Game, s Step) (model.FileSum, error) {
	fsys, name, err := src.file(s.Asset)
	if err != nil {
		return model.FileSum{}, err
	}
	f, err := fsys.Open(name)
	if err != nil {
		return model.FileSum{}, err
	}
	defer f.Close()
	a := s.Asset
	var got model.FileSum
	err = game.Write(s.File, f, func(sum model.FileSum) error {
		got = sum
		if sum.Size != a.Size || (a.HasCRC32 && sum.CRC32 != a.CRC32) {
			return fmt.Errorf("read %d bytes, crc32 %08x, the index says %d bytes, crc32 %08x: the pack changed, run burk index",
				sum.Size, sum.CRC32, a.Size, a.CRC32)
		}
		return nil
	})
	return got, err
}

// packSource opens the packs export copies from, each once: the roots by
// name, the zips by pack key, nested ones from their parent.
type packSource struct {
	open   port.Opener
	roots  map[string]model.Root
	packs  map[string]model.Pack
	opened map[string]fs.FS // by root name or zip pack key
	closer []io.Closer
}

// packSource returns a packSource over the packs the index holds, under
// roots.
func (x *Index) packSource(roots []model.Root) (*packSource, error) {
	packs, err := x.index.Packs()
	if err != nil {
		return nil, err
	}
	src := &packSource{open: x.open, roots: map[string]model.Root{}, packs: map[string]model.Pack{}, opened: map[string]fs.FS{}}
	for _, r := range roots {
		src.roots[r.Name] = r
	}
	for _, p := range packs {
		src.packs[p.Key] = p
	}
	return src, nil
}

// file returns the opened root or zip holding a, and a's name in it.
func (s *packSource) file(a model.Asset) (fs.FS, string, error) {
	p, ok := s.packs[a.Pack]
	if !ok {
		return nil, "", fmt.Errorf("pack %s is not in the index: run burk index", a.Pack)
	}
	rootName, _, _ := strings.Cut(p.Key, "/")
	switch p.Kind {
	case model.PackLoose:
		fsys, err := s.root(rootName)
		return fsys, a.Path, err
	case model.PackFolder:
		fsys, err := s.root(rootName)
		return fsys, path.Join(p.Path, a.Path), err
	}
	fsys, err := s.zip(p)
	return fsys, a.Path, err
}

// root returns the opened root called name.
func (s *packSource) root(name string) (fs.FS, error) {
	if fsys, ok := s.opened[name]; ok {
		return fsys, nil
	}
	r, ok := s.roots[name]
	if !ok {
		return nil, fmt.Errorf("no root %s in config.json", name)
	}
	fsys, err := s.open.OpenRoot(r.Path)
	if err != nil {
		return nil, err
	}
	s.opened[name], s.closer = fsys, append(s.closer, fsys)
	return fsys, nil
}

// zip returns the opened zip p: a nested zip is opened inside its parent,
// the pack its key names before its last !/.
func (s *packSource) zip(p model.Pack) (fs.FS, error) {
	if fsys, ok := s.opened[p.Key]; ok {
		return fsys, nil
	}
	var parent fs.FS
	var name string
	var err error
	if i := strings.LastIndex(p.Key, "!/"); i >= 0 {
		outer, ok := s.packs[p.Key[:i]]
		if !ok {
			return nil, fmt.Errorf("pack %s is not in the index: run burk index", p.Key[:i])
		}
		parent, err = s.zip(outer)
		name = p.Key[i+2:]
	} else {
		rootName, _, _ := strings.Cut(p.Key, "/")
		parent, err = s.root(rootName)
		name = p.Path
	}
	if err != nil {
		return nil, err
	}
	z, err := s.open.OpenZip(parent, name)
	if err != nil {
		return nil, err
	}
	s.opened[p.Key], s.closer = z, append(s.closer, z)
	return z, nil
}

// close closes what s opened, the innermost first.
func (s *packSource) close() error {
	var errs []error
	for _, c := range slices.Backward(s.closer) {
		errs = append(errs, c.Close())
	}
	return errors.Join(errs...)
}

// writeManifest writes m with each new or already there step's asset at
// its file (written holds the sums of the files copied; a new step missing
// from it was not copied, and trimmed those of the trimmed files found
// already there, by locator) and every entry's
// licence as licences.json says now, sorted by file.
func (x *Index) writeManifest(game port.Game, m model.Manifest, steps []Step, written, trimmed map[string]model.FileSum) error {
	licences, err := x.licences.Read()
	if err != nil {
		return err
	}
	byFile := map[string]model.ManifestFile{}
	for _, f := range m.Files {
		byFile[f.File] = f
	}
	for _, s := range steps {
		sum, ok := written[s.File]
		old, kept := byFile[s.File]
		switch {
		case ok:
		case s.Outcome == OutcomeNew:
			continue // not copied: its entry, if any, stays as it was
		case kept && old.Pack == s.Asset.Pack && old.Path == s.Asset.Path:
			sum = model.FileSum{Size: old.Size, CRC32: old.CRC32}
		case s.Trimmed:
			sum = trimmed[s.Asset.Locator]
		default:
			sum = sumOfAsset(s.Asset)
		}
		byFile[s.File] = model.ManifestFile{File: s.File, Pack: s.Asset.Pack, Path: s.Asset.Path, CRC32: sum.CRC32, Size: sum.Size, Trimmed: s.Trimmed}
	}
	out := model.Manifest{Files: make([]model.ManifestFile, 0, len(byFile))}
	for _, f := range byFile {
		f.Licence = nil
		if l, ok := licences[f.Pack]; ok {
			f.Licence = &l
		}
		out.Files = append(out.Files, f)
	}
	slices.SortFunc(out.Files, func(a, b model.ManifestFile) int { return strings.Compare(a.File, b.File) })
	return game.WriteManifest(out)
}
