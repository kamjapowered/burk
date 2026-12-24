package packfs

import (
	"errors"
	"io/fs"
	"testing"
	"testing/fstest"

	"burk/domain/port"
	"burk/testkit"
)

// denied fails every open with an error that carries no syscall.Errno.
type denied struct{}

func (denied) Open(name string) (fs.File, error) {
	return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrPermission}
}

func TestBadZip(t *testing.T) {
	whole := testkit.ZipBytes(t, testkit.File{Path: "a.png", Data: []byte("a")})
	// a comment length past the end: archive/zip has no sentinel for it.
	comment := append([]byte{}, whole...)
	comment[len(comment)-2] = 9
	for name, data := range map[string][]byte{"empty": {}, "truncated": whole[:len(whole)/2], "comment": comment} {
		_, err := Opener{}.OpenZip(fstest.MapFS{"b.zip": {Data: data}}, "b.zip")
		var bad *port.BadZip
		if !errors.As(err, &bad) {
			t.Errorf("%s: OpenZip = %v, want a *port.BadZip", name, err)
		}
	}
	_, err := Opener{}.OpenZip(denied{}, "b.zip")
	var bad *port.BadZip
	if !errors.Is(err, fs.ErrPermission) || errors.As(err, &bad) {
		t.Errorf("OpenZip of a zip it may not read = %v, want the permission error, not a *port.BadZip", err)
	}
}
