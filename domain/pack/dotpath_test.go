package pack

import "testing"

func TestDotPathIgnoresNavigationSegments(t *testing.T) {
	for _, c := range []struct {
		path   string
		hidden bool
	}{
		{"./a.png", false},
		{"folder/./a.png", false},
		{"../a.png", false},
		{"folder/../a.png", false},
		{"././kit.zip", false},
		{".", false},
		{"..", false},
		{"name./a.b.png", false},
		{"__MACOSX/pack/file.glb", true},
		{"__MACOSX/._file.glb", true},
		{"sub/__MACOSX/a.png", true},
		{"./__MACOSX/../a.png", true},
		{"sub/__MACOSX", true},
		{"sub/__MACOSX-backup/a.png", false},
		{"./.DS_Store", true},
		{"./.hidden/a.png", true},
		{"folder/../._a.png", true},
		{"folder/.../a.png", true},
	} {
		if got := IsDotPath(c.path); got != c.hidden {
			t.Errorf("IsDotPath(%q) = %t, want %t", c.path, got, c.hidden)
		}
	}
}
