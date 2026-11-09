// Package gamedir reads and writes a game's assets folder: its manifest,
// burk.json and burk.md, and the files export copies in. It is handed the
// games folder's absolute path, or a game folder's, and never reads the
// environment.
package gamedir

import (
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"syscall"

	"burk/domain/model"
	"burk/domain/port"
)

// Games is the games folder, absolute.
type Games string

var (
	_ port.Games       = Games("")
	_ port.GamesFolder = Games("")
)

// Open returns the game called name, a folder in g, or the folder name
// itself when it is absolute. its assets folder need not exist yet.
func (g Games) Open(name string) (port.Game, error) {
	dir := filepath.Join(string(g), name)
	if filepath.IsAbs(name) {
		dir = filepath.Clean(name)
	}
	info, err := os.Stat(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("no game %q: %s: %w, and burk never creates a game: make the folder first", name, dir, fs.ErrNotExist)
	}
	if err != nil {
		return nil, fmt.Errorf("game %s: %w", name, err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("game %s: %s is not a folder", name, dir)
	}
	return Game(filepath.Join(dir, "assets")), nil
}

// List returns the folders in g by name, sorted, dot folders left out. a
// symlink to a folder is one, since Open follows it.
func (g Games) List() ([]string, error) {
	entries, err := os.ReadDir(string(g))
	if err != nil {
		return nil, fmt.Errorf("list the games in %s: %w: is games in config.json right?", g, err)
	}
	var games []string
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".") {
			continue
		}
		info, err := os.Stat(filepath.Join(string(g), e.Name()))
		if err != nil || !info.IsDir() {
			continue
		}
		games = append(games, e.Name())
	}
	return games, nil
}

// Folder is g, which the export tray's picker shows.
func (g Games) Folder() string {
	return string(g)
}

// Game is a game's assets folder, absolute.
type Game string

var _ port.Game = Game("")

// path is file, slash-separated inside the assets folder, as the os spells it.
func (g Game) path(file string) string {
	return filepath.Join(string(g), filepath.FromSlash(file))
}

// Lock takes an exclusive flock on the game's folder itself, which always
// exists, so locking leaves no file behind.
func (g Game) Lock() (func() error, error) {
	dir := filepath.Dir(string(g))
	f, err := os.Open(dir)
	if err != nil {
		return nil, fmt.Errorf("lock game %s: %w", dir, err)
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, fmt.Errorf("lock game %s: %w", dir, err)
	}
	return f.Close, nil
}

// Sums reads each of files that is a regular file whole for its crc32. a
// file model.CheckFile refuses is never read: it is absent.
func (g Game) Sums(files []string) (map[string]model.FileSum, error) {
	sums := map[string]model.FileSum{}
	for _, file := range files {
		if model.CheckFile(file) != nil {
			continue
		}
		f, err := os.Open(g.path(file))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", g.path(file), err)
		}
		sum, ok, err := sumOf(f)
		f.Close()
		if err != nil {
			return nil, fmt.Errorf("read %s: %w", g.path(file), err)
		}
		if ok {
			sums[file] = sum
		}
	}
	return sums, nil
}

// sumOf reads f whole for its size and crc32; false when f is not a regular
// file.
func sumOf(f *os.File) (model.FileSum, bool, error) {
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return model.FileSum{}, false, err
	}
	h := crc32.NewIEEE()
	n, err := io.Copy(h, f)
	return model.FileSum{Size: n, CRC32: h.Sum32()}, err == nil, err
}

// Write streams r into a temp file in file's folder, lets check see its sum,
// and renames it to file.
// file must pass model.CheckFile, and its folder must stay inside the
// assets folder once symlinks are resolved: this is the last guard before
// a byte is written.
func (g Game) Write(file string, r io.Reader, check func(model.FileSum) error) error {
	if err := model.CheckFile(file); err != nil {
		return refused{err}
	}
	dst := g.path(file)
	resolved, err := g.makeFolder(filepath.Dir(dst))
	if err != nil {
		return err
	}
	// a symlink inside assets back to it (sub -> .) passes makeFolder; the
	// resolved file must pass CheckFile too.
	if err := model.CheckFile(path.Join(resolved, filepath.Base(dst))); err != nil {
		return refused{fmt.Errorf("%s resolves to %w", file, err)}
	}
	return writeAtomic(dst, func(w io.Writer) error {
		h := crc32.NewIEEE()
		n, err := io.Copy(io.MultiWriter(w, h), r)
		if err != nil {
			return err
		}
		return check(model.FileSum{Size: n, CRC32: h.Sum32()})
	})
}

// refused is err under port.ErrRefused, its message err's alone.
type refused struct{ err error }

func (e refused) Error() string   { return e.err.Error() }
func (e refused) Unwrap() []error { return []error{port.ErrRefused, e.err} }

// makeFolder creates dir, a folder inside the assets folder, checking that
// what already exists of it, then dir itself, resolves inside the assets
// folder: a symlinked folder must not take a file outside the game. it
// returns where dir resolves, slash-separated inside assets ("." for it).
func (g Game) makeFolder(dir string) (string, error) {
	if err := os.MkdirAll(string(g), 0o755); err != nil {
		return "", fmt.Errorf("create %s: %w", g, err)
	}
	root, err := filepath.EvalSymlinks(string(g))
	if err != nil {
		return "", fmt.Errorf("resolve %s: %w", g, err)
	}
	var rel string
	inside := func(d string) error {
		real, err := filepath.EvalSymlinks(d)
		if err != nil {
			return fmt.Errorf("resolve %s: %w", d, err)
		}
		if real != root && !strings.HasPrefix(real, root+string(filepath.Separator)) {
			return refused{fmt.Errorf("refused: %s resolves to %s, outside the game's assets folder %s", d, real, root)}
		}
		rel, err = filepath.Rel(root, real)
		return err
	}
	for d := dir; ; d = filepath.Dir(d) {
		if _, err := os.Lstat(d); err == nil {
			if err := inside(d); err != nil {
				return "", err
			}
			break
		}
		if d == string(g) {
			break
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("create %s: %w", dir, err)
	}
	if err := inside(dir); err != nil {
		return "", err
	}
	return filepath.ToSlash(rel), nil
}

// writeAtomic creates path's folder, calls fill with a temp file beside it,
// and renames the temp file to path when fill and the close succeed. on a
// failure the temp file is removed and path is as it was.
func writeAtomic(path string, fill func(io.Writer) error) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	tmp, err := os.CreateTemp(dir, ".burk-*")
	if err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	defer os.Remove(tmp.Name())
	err = fill(tmp)
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Chmod(tmp.Name(), 0o644)
	}
	if err == nil {
		err = os.Rename(tmp.Name(), path)
	}
	if err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	return nil
}
