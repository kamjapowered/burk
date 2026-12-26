package cmd

import (
	"encoding/json"
	"fmt"
	"hash/crc32"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"burk/testkit"
)

// kenneyFile returns assets/kenney.zip's file at path.
func kenneyFile(t *testing.T, path string) testkit.File {
	t.Helper()
	for _, f := range kenneySearchFiles(t) {
		if f.Path == path {
			return f
		}
	}
	t.Fatalf("kenney.zip holds no %s", path)
	return testkit.File{}
}

func TestInfo(t *testing.T) {
	kenneyPack := func(home string) string {
		size, err := os.Stat(filepath.Join(home, "assets", "kenney.zip"))
		if err != nil {
			t.Fatal(err)
		}
		return fmt.Sprintf("key  %s\nname  kenney\nkind  zip\nsize  %d\nassets  9: image 4, audio 4, font 1\nlicence  not confirmed\n", kenneyKey, size.Size())
	}
	// each case runs burk info with the argument it returns on
	// writeSearchRoot, and wants exactly the text it returns.
	cases := []struct {
		name string
		arg  func(t *testing.T, home string) (arg, want string)
	}{
		{"info_of_an_image_id_prints_its_facts_one_per_line", func(t *testing.T, home string) (string, string) {
			f := kenneyFile(t, "Sprites/doorway.png")
			id := idOf(kenneyKey, f.Path)
			return id, fmt.Sprintf("id  %s\nkind  image\npack  %s\npath  %s\nsize  %d\ncrc32  %08x\ndimensions  8x16\nderived_tags  image\n",
				id, kenneyKey, f.Path, len(f.Data), crc32.ChecksumIEEE(f.Data))
		}},
		{"info_of_a_sound_id_prints_its_length", func(t *testing.T, home string) (string, string) {
			f := kenneyFile(t, "Audio/footstep_grass.ogg")
			id := idOf(kenneyKey, f.Path)
			return id, fmt.Sprintf("id  %s\nkind  audio\npack  %s\npath  %s\nsize  %d\ncrc32  %08x\nduration  0.5s\nderived_tags  audio sfx\n",
				id, kenneyKey, f.Path, len(f.Data), crc32.ChecksumIEEE(f.Data))
		}},
		{"info_of_an_id_in_a_nested_zip", func(t *testing.T, home string) (string, string) {
			data := testkit.OggVorbis(44100, 1, 4410)
			id := idOf(oldKey, "click.ogg")
			return id, fmt.Sprintf("id  %s\nkind  audio\npack  %s\npath  click.ogg\nsize  %d\ncrc32  %08x\nduration  0.1s\nderived_tags  audio sfx\n",
				id, oldKey, len(data), crc32.ChecksumIEEE(data))
		}},
		{"info_of_a_pack_key_prints_its_facts_and_its_assets_by_kind", func(t *testing.T, home string) (string, string) {
			return kenneyKey, kenneyPack(home)
		}},
		{"info_of_a_pack_name_matching_one_pack_prints_that_pack", func(t *testing.T, home string) (string, string) {
			size, err := os.Stat(filepath.Join(home, "assets", "psx-nature.zip"))
			if err != nil {
				t.Fatal(err)
			}
			return "psx-nature", fmt.Sprintf("key  %s\nname  psx-nature\nkind  zip\nsize  %d\nassets  3: image 1, audio 1, model 1\nlicence  not confirmed\n", psxKey, size.Size())
		}},
		{"info_of_a_folder_pack", func(t *testing.T, home string) (string, string) {
			size := len(testkit.WAV(8000, 1, 16, 8000))
			return "assets/sounds", fmt.Sprintf("key  assets/sounds\nname  sounds\nkind  folder\nsize  %d\nassets  1: audio 1\nlicence  not confirmed\n", size)
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			arg, want := c.arg(t, home)
			out, stderr, err := runBoth(t, "info", arg, "--root", root)
			if err != nil {
				t.Fatalf("burk info %s: %v\n%s", arg, err, stderr)
			}
			if out != want {
				t.Errorf("burk info %s printed\n%s\nwant\n%s", arg, out, want)
			}
		})
	}
}

func TestInfoJSON(t *testing.T) {
	t.Run("info_json_of_an_id_is_an_asset_document", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		f := kenneyFile(t, "Sprites/doorway.png")
		id := idOf(kenneyKey, f.Path)
		out, err := run(t, "info", id, "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk info %s --json: %v", id, err)
		}
		var doc struct {
			Asset *struct {
				ID     string `json:"id"`
				Kind   string `json:"kind"`
				Pack   string `json:"pack"`
				Path   string `json:"path"`
				Size   int    `json:"size"`
				CRC32  string `json:"crc32"`
				Width  int    `json:"width"`
				Height int    `json:"height"`
			} `json:"asset"`
		}
		if err := json.Unmarshal([]byte(out), &doc); err != nil || doc.Asset == nil {
			t.Fatalf("burk info %s --json printed %q (%v), want an asset document", id, out, err)
		}
		got := fmt.Sprintf("%s %s %s %s %d %s %dx%d", doc.Asset.ID, doc.Asset.Kind, doc.Asset.Pack, doc.Asset.Path, doc.Asset.Size, doc.Asset.CRC32, doc.Asset.Width, doc.Asset.Height)
		want := fmt.Sprintf("%s image %s %s %d %08x 8x16", id, kenneyKey, f.Path, len(f.Data), crc32.ChecksumIEEE(f.Data))
		if got != want {
			t.Errorf("burk info %s --json held %q, want %q", id, got, want)
		}
	})
	t.Run("info_json_of_a_pack_is_a_pack_document_with_its_counts_by_kind", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		out, err := run(t, "info", kenneyKey, "--json", "--root", root)
		if err != nil {
			t.Fatalf("burk info %s --json: %v", kenneyKey, err)
		}
		var doc struct {
			Pack *struct {
				Key    string         `json:"key"`
				Name   string         `json:"name"`
				Kind   string         `json:"kind"`
				Size   int64          `json:"size"`
				Assets int            `json:"assets"`
				Kinds  map[string]int `json:"kinds"`
			} `json:"pack"`
		}
		if err := json.Unmarshal([]byte(out), &doc); err != nil || doc.Pack == nil {
			t.Fatalf("burk info %s --json printed %q (%v), want a pack document", kenneyKey, out, err)
		}
		size := sizeAt(t, filepath.Join(root, "kenney.zip"))
		p := doc.Pack
		got := fmt.Sprintf("%s %s %s %d %d image=%d audio=%d font=%d kinds=%d", p.Key, p.Name, p.Kind, p.Size, p.Assets, p.Kinds["image"], p.Kinds["audio"], p.Kinds["font"], len(p.Kinds))
		want := fmt.Sprintf("%s kenney zip %d 9 image=4 audio=4 font=1 kinds=3", kenneyKey, size)
		if got != want {
			t.Errorf("burk info %s --json held %q, want %q", kenneyKey, got, want)
		}
	})
}

func TestInfoErrors(t *testing.T) {
	// each case runs burk info with arg on writeSearchRoot: it must fail,
	// print nothing on stdout, and say each of want.
	cases := []struct {
		name string
		arg  string
		want []string
	}{
		{"a_pack_name_matching_several_packs_is_an_error_listing_their_keys",
			"kenney", []string{kenneyKey, oldKey}},
		{"an_unknown_id_says_to_run_burk_search",
			"zzzzzzzzzz", []string{"zzzzzzzzzz", "burk search"}},
		{"an_unknown_pack_says_to_run_burk_packs",
			"dragons", []string{"dragons", "burk packs"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeSearchRoot(t, home)
			out, err := run(t, "info", c.arg, "--root", root)
			if err == nil {
				t.Fatalf("burk info %s succeeded, printing %q; want an error", c.arg, out)
			}
			if out != "" {
				t.Errorf("burk info %s printed %q on stdout, want nothing", c.arg, out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk info %s said %q, want it to say %s", c.arg, err, w)
				}
			}
		})
	}
}

func TestInfoRefreshes(t *testing.T) {
	t.Run("info_refreshes_the_index_first", func(t *testing.T) {
		home := isolate(t)
		root := writeSearchRoot(t, home)
		if _, err := run(t, "info", kenneyKey, "--root", root); err != nil {
			t.Fatalf("burk info %s: %v", kenneyKey, err)
		}
		data := testkit.OggVorbis(44100, 1, 4410)
		testkit.WriteZip(t, filepath.Join(root, "new.zip"), testkit.File{Path: "footstep_sand.ogg", Data: data})
		id := idOf("assets/new.zip", "footstep_sand.ogg")
		out, stderr, err := runBoth(t, "info", id, "--root", root)
		if err != nil {
			t.Fatalf("burk info %s, an asset added since the last command: %v, want it found (decisions/0004)", id, err)
		}
		if !strings.Contains(out, "path  footstep_sand.ogg\n") {
			t.Errorf("burk info %s printed\n%s\nwant new.zip's footstep_sand.ogg", id, out)
		}
		if !strings.Contains(stderr, "assets/new.zip") {
			t.Errorf("burk info said %q on stderr, want it to name the pack it indexed, assets/new.zip", stderr)
		}
	})
}
