package service

import (
	"io/fs"
	"path"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"

	"burk/domain/model"
	"burk/domain/port"
)

// probed says whether the probe reads a: an image's size, a sound's length, a
// glb's or an fbx's scene. it reads no other model format.
func probed(a model.Asset) bool {
	switch a.Kind {
	case model.KindImage, model.KindAudio:
		return true
	case model.KindModel:
		ext := strings.ToLower(path.Ext(a.Path))
		return ext == ".glb" || ext == ".fbx"
	}
	return false
}

// probeAll sets the metadata of the assets the probe reads, each read from
// the file at its path in fsys, and returns how many it could not read. the
// files are probed in parallel: a deflated ogg is read whole to reach its
// last page, and a zip holds tens of thousands of images.
func probeAll(probe port.Prober, fsys fs.FS, assets []model.Asset) int {
	if probe == nil {
		return 0
	}
	var next, failed atomic.Int64
	var wg sync.WaitGroup
	for range runtime.GOMAXPROCS(0) {
		wg.Go(func() {
			for {
				i := int(next.Add(1) - 1)
				if i >= len(assets) {
					return
				}
				if !probeOne(probe, fsys, assets[i].Path, &assets[i]) {
					failed.Add(1)
				}
			}
		})
	}
	wg.Wait()
	return int(failed.Load())
}

// probeOne sets a's metadata from the file called name in fsys, when a is one
// the probe reads. it says false for a file the probe cannot read,
// or that cannot be opened or read: a keeps its row, without metadata.
func probeOne(probe port.Prober, fsys fs.FS, name string, a *model.Asset) bool {
	if probe == nil || !probed(*a) {
		return true
	}
	f, err := fsys.Open(name)
	if err != nil {
		return false
	}
	defer f.Close()
	m, err := probe.Probe(name, f, a.Size)
	if err != nil {
		return false
	}
	a.Meta = m
	return true
}
