package cmd

import (
	"fmt"
	"os"
	"path/filepath"

	"burk/adapter/packfs"
	"burk/adapter/probe"
	"burk/adapter/store"
	"burk/domain/model"
	"burk/domain/service"
)

// findPacks returns the packs under roots, opened with packfs.
func findPacks(roots []model.Root) ([]model.Pack, error) {
	return service.FindPacks(packfs.Opener{}, roots)
}

// openIndex opens the index in the cache folder, creating the folder.
func openIndex() (*store.Store, error) {
	path, err := indexFile()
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
	return service.NewIndex(packfs.Opener{}, st).WithProber(probe.Prober{})
}
