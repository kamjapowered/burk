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
