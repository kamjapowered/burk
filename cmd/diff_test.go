package cmd

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

func stored(path, data string) testkit.File {
	return testkit.File{Path: path, Data: []byte(data), Stored: true}
}

// diffFiles is two versions of a pack: same.txt is in both, gone.txt only in
// the first, new.txt only in the second, grown.txt grew and swapped.txt has
// other bytes of the same size.
func diffFiles() (v1, v2 []testkit.File) {
	v1 = []testkit.File{stored("same.txt", "same"), stored("gone.txt", "gone!"),
		stored("dir/grown.txt", "ab"), stored("swapped.txt", "aaaa")}
	v2 = []testkit.File{stored("same.txt", "same"), stored("new.txt", "new"),
		stored("dir/grown.txt", "abcdef"), stored("swapped.txt", "bbbb")}
	return v1, v2
}

const diffWant = "~ dir/grown.txt  2 -> 6\n- gone.txt  5\n+ new.txt  3\n~ swapped.txt  4 -> 4\n"

// diffOK runs burk diff with args and fails t when it fails.
func diffOK(t *testing.T, args ...string) string {
	t.Helper()
	out, stderr, err := runBoth(t, append([]string{"diff"}, args...)...)
	if err != nil {
		t.Fatalf("burk diff %s: %v\n%s", strings.Join(args, " "), err, stderr)
	}
	return out
}

// filesUnder is every file under dir with its bytes.
func filesUnder(t *testing.T, dir string) string {
	t.Helper()
	var b strings.Builder
	err := filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := os.ReadFile(p)
		b.WriteString(p + "\x00" + string(data) + "\x00")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return b.String()
}

func TestDiff(t *testing.T) {
	v1, v2 := diffFiles()

	t.Run("two_zips_on_disk_need_no_config_and_no_index", func(t *testing.T) {
		home := isolate(t)
		a, b := filepath.Join(home, "in", "v1.zip"), filepath.Join(home, "in", "v2.zip")
		testkit.WriteZip(t, a, v1...)
		testkit.WriteZip(t, b, v2...)
		before := filesUnder(t, home)
		if out := diffOK(t, a, b); out != diffWant {
			t.Errorf("burk diff printed\n%s\nwant\n%s", out, diffWant)
		}
		if filesUnder(t, home) != before {
			t.Error("burk diff of two paths wrote or changed a file, want it read only and unindexed")
		}
	})
	t.Run("two_folders_on_disk_compare_crc32_of_same_size_files", func(t *testing.T) {
		home := isolate(t)
		a, b := filepath.Join(home, "v1"), filepath.Join(home, "v2")
		testkit.WriteFiles(t, a, v1...)
		testkit.WriteFiles(t, b, v2...)
		before := filesUnder(t, home)
		if out := diffOK(t, a, b); out != diffWant {
			t.Errorf("burk diff printed\n%s\nwant\n%s", out, diffWant)
		}
		if filesUnder(t, home) != before {
			t.Error("burk diff of two folders wrote or changed a file, want it read only")
		}
	})
	t.Run("a_folder_and_a_zip_of_the_same_files_have_no_changes", func(t *testing.T) {
		home := isolate(t)
		a, b := filepath.Join(home, "v1"), filepath.Join(home, "v1.zip")
		testkit.WriteFiles(t, a, v1...)
		testkit.WriteZip(t, b, v1...)
		if out := diffOK(t, a, b); out != "no changes\n" {
			t.Errorf("burk diff printed %q, want \"no changes\\n\"", out)
		}
	})
	t.Run("zips_nested_in_zips_are_compared_file_by_file", func(t *testing.T) {
		home := isolate(t)
		pack := func(name, deep, inner string) string {
			d := testkit.ZipBytes(t, stored("d.txt", deep))
			in := testkit.ZipBytes(t, stored("a.txt", inner), testkit.File{Path: "deep.zip", Data: d, Stored: true})
			p := filepath.Join(home, name)
			testkit.WriteZip(t, p, stored("top.txt", "top"), testkit.File{Path: "sub/inner.zip", Data: in, Stored: true})
			return p
		}
		out := diffOK(t, pack("v1.zip", "1", "aa"), pack("v2.zip", "22", "bb"))
		want := "~ sub/inner.zip!/a.txt  2 -> 2\n~ sub/inner.zip!/deep.zip!/d.txt  1 -> 2\n"
		if out != want {
			t.Errorf("burk diff printed\n%s\nwant\n%s", out, want)
		}
	})
	t.Run("json_holds_the_paths_given_and_the_lists", func(t *testing.T) {
		home := isolate(t)
		a, b := filepath.Join(home, "v1.zip"), filepath.Join(home, "v2.zip")
		testkit.WriteZip(t, a, v1...)
		testkit.WriteZip(t, b, v2...)
		out := diffOK(t, a, b, "--json")
		var got struct {
			Old, New                string
			Added, Removed, Changed []struct{ Path string }
			Unchanged               int
		}
		if err := json.Unmarshal([]byte(out), &got); err != nil {
			t.Fatalf("burk diff --json printed %q: %v", out, err)
		}
		if got.Old != a || got.New != b || got.Unchanged != 1 ||
			len(got.Added) != 1 || got.Added[0].Path != "new.txt" ||
			len(got.Removed) != 1 || got.Removed[0].Path != "gone.txt" ||
			len(got.Changed) != 2 || got.Changed[0].Path != "dir/grown.txt" || got.Changed[1].Path != "swapped.txt" {
			t.Errorf("burk diff --json printed\n%s", out)
		}
	})
	t.Run("identical_packs_say_no_changes", func(t *testing.T) {
		home := isolate(t)
		a := filepath.Join(home, "v1.zip")
		testkit.WriteZip(t, a, v1...)
		if out := diffOK(t, a, a); out != "no changes\n" {
			t.Errorf("burk diff printed %q, want \"no changes\\n\"", out)
		}
	})

	// indexed writes writeLicenceRoot and a changed copy of kenney.zip's
	// nested zip and of music.zip outside the root.
	indexed := func(t *testing.T) (root, music, bonus string) {
		home := isolate(t)
		root = writeLicenceRoot(t, home)
		music = filepath.Join(home, "new", "music_v2.zip")
		testkit.WriteZip(t, music, stored("theme.ogg", "ogg theme"), stored("intro.ogg", "intro"))
		bonus = filepath.Join(home, "new", "bonus_v2.zip")
		testkit.WriteZip(t, bonus, stored("terms.pdf", "%PDF terms"))
		return root, music, bonus
	}
	for _, c := range []struct{ name, arg string }{
		{"an_indexed_pack_key_is_compared_with_a_zip_on_disk", "assets/music.zip"},
		{"an_indexed_unique_pack_name_is_compared_with_a_zip_on_disk", "psx-nature"},
	} {
		t.Run(c.name, func(t *testing.T) {
			root, music, _ := indexed(t)
			want := "+ intro.ogg  5\n"
			if c.arg == "psx-nature" {
				want = "- CREDITS.md  6\n- Textures/moss.png  3\n+ intro.ogg  5\n+ theme.ogg  9\n"
			}
			if out := diffOK(t, c.arg, music, "--root", root); out != want {
				t.Errorf("burk diff %s printed\n%s\nwant\n%s", c.arg, out, want)
			}
		})
	}
	t.Run("an_indexed_nested_pack_key_is_compared", func(t *testing.T) {
		root, _, bonus := indexed(t)
		if out, want := diffOK(t, licBonus, bonus, "--root", root), "- click.ogg  9\n"; out != want {
			t.Errorf("burk diff %s printed\n%s\nwant\n%s", licBonus, out, want)
		}
	})

	for _, c := range []struct {
		name, arg string
		want      []string
	}{
		{"an_ambiguous_pack_name_is_an_error_listing_the_keys", "music",
			[]string{"assets/music.zip", "assets/sounds/music.zip"}},
		{"what_is_neither_a_path_nor_a_pack_says_to_run_burk_packs", "dragons",
			[]string{"dragons", "burk packs"}},
	} {
		t.Run(c.name, func(t *testing.T) {
			root, music, _ := indexed(t)
			out, err := run(t, "diff", c.arg, music, "--root", root)
			if err == nil {
				t.Fatalf("burk diff %s succeeded, printing %q", c.arg, out)
			}
			if out != "" {
				t.Errorf("burk diff %s printed %q on stdout, want nothing", c.arg, out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk diff %s said %q, want it to say %s", c.arg, err, w)
				}
			}
		})
	}
}
