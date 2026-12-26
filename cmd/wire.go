package cmd

import (
	"fmt"
	"os"
	"path/filepath"

	"burk/adapter/audio"
	"burk/adapter/conf"
	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/adapter/thumb"
	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
)

// openIndex opens the index of roots in the cache folder, creating the
// folder.
func openIndex(roots []model.Root) (*store.Store, error) {
	paths := make([]string, len(roots))
	for i, r := range roots {
		paths[i] = r.Path
	}
	path, err := indexFile(paths...)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("create the cache folder: %w", err)
	}
	return store.Open(path)
}

// newIndexService returns the index use case over packfs and the store,
// probing metadata.
func newIndexService(st *store.Store) *service.Index {
	return newIndexServiceOver(packfs.Opener{}, st)
}

// newIndexServiceOver is newIndexService, the packs opened through open.
func newIndexServiceOver(open port.Opener, st *store.Store) *service.Index {
	return service.NewIndex(open, st).WithProber(probe.Prober{}).WithTrimmer(audio.Trimmer{FFmpeg: "ffmpeg"})
}

// newZipPool returns the opener burk serve reads packs through: every zip
// on disk kept open across requests.
func newZipPool() *packfs.Pool {
	return packfs.NewPool(packfs.Opener{})
}

// rawCacheBytes caps the decompressed entries burk serve keeps for /raw.
const rawCacheBytes = 256 << 20

// newRawCache returns the cache /raw reads entries through.
func newRawCache() *packfs.LRU {
	return packfs.NewLRU(rawCacheBytes)
}

// newThumbs returns the thumb cache in dir.
func newThumbs(dir string) *thumb.Cache {
	return thumb.New(dir)
}

// newLicences returns the owner's licence confirmations: licences.json in
// the config folder.
func newLicences() (conf.LicenceFile, error) {
	path, err := licencesJSONPath()
	if err != nil {
		return "", err
	}
	return conf.LicenceFile(path), nil
}

// newTags returns the owner's tags: tags.json in the config folder.
func newTags() (conf.TagFile, error) {
	path, err := tagsJSONPath()
	if err != nil {
		return "", err
	}
	return conf.TagFile(path), nil
}

// newShortlists returns the owner's shortlists: shortlists.json in the
// config folder.
func newShortlists() (conf.ShortlistFile, error) {
	path, err := shortlistsJSONPath()
	if err != nil {
		return "", err
	}
	return conf.ShortlistFile(path), nil
}

// shortlistService returns the index use case over the shortlists alone, for
// what reads no index, and so needs no config.
func shortlistService() (*service.Index, error) {
	shortlists, err := newShortlists()
	if err != nil {
		return nil, err
	}
	return service.NewIndex(nil, nil).WithShortlists(shortlists), nil
}

// renameService returns the index use case over the owner's three files, for
// what reads no index and no pack.
func renameService() (*service.Index, error) {
	licences, err := newLicences()
	if err != nil {
		return nil, err
	}
	tags, err := newTags()
	if err != nil {
		return nil, err
	}
	shortlists, err := newShortlists()
	if err != nil {
		return nil, err
	}
	return service.NewIndex(nil, nil).WithLicences(licences).WithTags(tags).WithShortlists(shortlists), nil
}
