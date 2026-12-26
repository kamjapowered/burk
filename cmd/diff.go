package cmd

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"

	"burk/adapter/packfs"
	"burk/domain/model"
	"burk/domain/pack"
	"burk/domain/port"
	"burk/domain/service"
	"burk/view/text"
)

// newDiff builds burk diff: what differs between two packs.
func newDiff() *cobra.Command {
	c := &cobra.Command{
		Use:   "diff <old-pack> <new-pack>",
		Short: "list the files added, removed and changed between two packs",
		Long: "diff compares two packs file by file, by path, size and crc32, the zips " +
			"in them included. each is a zip or a folder on disk, or else a pack's key " +
			"or name. it writes nothing to either.",
		Args: cobra.ExactArgs(2),
	}
	asJSON := c.Flags().Bool("json", false, "print one json document")
	root := c.Flags().String("root", "", "scan this folder instead of the configured roots")
	c.RunE = func(c *cobra.Command, args []string) error {
		files, err := diffSides(c, *root, args)
		if err != nil {
			return err
		}
		d, err := service.Diff(files[0], files[1])
		if err != nil {
			return err
		}
		if *asJSON {
			return text.DiffJSON(c.OutOrStdout(), args[0], args[1], d)
		}
		return text.Diff(c.OutOrStdout(), d)
	}
	return c
}

// diffSides lists the files of each of args. only an argument that is not on
// disk needs the config and the index.
func diffSides(c *cobra.Command, flagRoot string, args []string) ([][]port.Entry, error) {
	list := make([]func() ([]port.Entry, error), len(args))
	var indexed []int
	for i, arg := range args {
		info, err := os.Stat(arg)
		switch {
		case errors.Is(err, fs.ErrPermission):
			return nil, fmt.Errorf("diff %s: %w: check its permissions", arg, err)
		case err == nil && (info.IsDir() || info.Mode().IsRegular() && pack.IsZip(arg)):
			list[i] = func() ([]port.Entry, error) { return packfs.DiskFiles(arg) }
		default:
			indexed = append(indexed, i)
		}
	}
	if len(indexed) > 0 {
		paths, err := rootPaths(flagRoot)
		if err != nil {
			return nil, err
		}
		roots, err := model.NewRoots(paths)
		if err != nil {
			return nil, err
		}
		err = refreshThen(c, flagRoot, func(x *service.Index) error {
			for _, i := range indexed {
				p, names, err := x.DiffPack(args[i])
				if err != nil {
					return err
				}
				list[i] = func() ([]port.Entry, error) { return packFiles(roots, p, names) }
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	files := make([][]port.Entry, len(args))
	for i := range args {
		var err error
		if files[i], err = list[i](); err != nil {
			return nil, fmt.Errorf("diff %s: %w", args[i], err)
		}
	}
	return files, nil
}

// packFiles lists the files of the indexed pack p, found under its root.
func packFiles(roots []model.Root, p model.Pack, names []string) ([]port.Entry, error) {
	name, _, _ := strings.Cut(p.Key, "/")
	for _, r := range roots {
		if r.Name != name {
			continue
		}
		if p.Kind != model.PackZip {
			return packfs.FolderFiles(filepath.Join(r.Path, p.Path), names)
		}
		levels := strings.Split(p.Path, "!/")
		return packfs.ZipFiles(filepath.Join(r.Path, levels[0]), levels[1:]...)
	}
	return nil, fmt.Errorf("pack %s is under no root: run burk packs to list them", p.Key)
}
