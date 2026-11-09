package cmd

import (
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"burk/testkit"
)

// writeNestedRoot builds <home>/assets and returns it:
//
//	assets                       loose   click.wav
//	assets/parent.zip            zip     click.ogg, click.png, bell.png
//	  !/Inner/inner.zip          zip     click.ogg, click.png
//	    !/Deep/deep.zip          zip     click.ogg, Sfx/bell.ogg
//	  !/Inner/inner.zip.zip      zip     click.ogg: a key starting with inner.zip's
//	assets/parent.zipper.zip     zip     click.ogg; !/deep.zip: click.ogg, a second deep
//	assets/parent.zip2           folder  click.ogg; Old/old.zip: click.ogg, its own pack
//	assets/a_b.zip, aXb.zip      zip     click.ogg each; aXb.zip!/Nested/n.zip: click.ogg
//	assets/100%.zip, 100-x.zip   zip     click.ogg each; 100-x.zip!/Nested/m.zip: click.ogg
//	assets/echo.zip              zip     click.ogg; !/echo.zip: click.ogg, a second echo
func writeNestedRoot(t *testing.T, home string) string {
	t.Helper()
	root := filepath.Join(home, "assets")
	ogg := func(path string) testkit.File {
		return testkit.File{Path: path, Data: testkit.OggVorbis(44100, 1, 4410)}
	}
	png := func(path string) testkit.File { return testkit.File{Path: path, Data: testkit.PNG(t, 1, 1)} }
	zip := func(path string, files ...testkit.File) testkit.File {
		return testkit.File{Path: path, Data: testkit.ZipBytes(t, files...)}
	}
	testkit.WriteFiles(t, root, testkit.File{Path: "click.wav", Data: testkit.WAV(8000, 1, 16, 800)})
	testkit.WriteZip(t, filepath.Join(root, "parent.zip"),
		ogg("click.ogg"), png("click.png"), png("bell.png"),
		zip("Inner/inner.zip", ogg("click.ogg"), png("click.png"),
			zip("Deep/deep.zip", ogg("click.ogg"), ogg("Sfx/bell.ogg"))),
		zip("Inner/inner.zip.zip", ogg("click.ogg")),
	)
	testkit.WriteZip(t, filepath.Join(root, "parent.zipper.zip"), ogg("click.ogg"), zip("deep.zip", ogg("click.ogg")))
	testkit.WriteFiles(t, filepath.Join(root, "parent.zip2"), ogg("click.ogg"))
	testkit.WriteZip(t, filepath.Join(root, "parent.zip2", "Old", "old.zip"), ogg("click.ogg"))
	testkit.WriteZip(t, filepath.Join(root, "a_b.zip"), ogg("click.ogg"))
	testkit.WriteZip(t, filepath.Join(root, "aXb.zip"), ogg("click.ogg"), zip("Nested/n.zip", ogg("click.ogg")))
	testkit.WriteZip(t, filepath.Join(root, "100%.zip"), ogg("click.ogg"))
	testkit.WriteZip(t, filepath.Join(root, "100-x.zip"), ogg("click.ogg"), zip("Nested/m.zip", ogg("click.ogg")))
	testkit.WriteZip(t, filepath.Join(root, "echo.zip"), ogg("click.ogg"), zip("echo.zip", ogg("click.ogg")))
	return root
}

// the packs of writeNestedRoot, by key.
const (
	parentKey = "assets/parent.zip"
	innerKey  = parentKey + "!/Inner/inner.zip"
	deepKey   = innerKey + "!/Deep/deep.zip"
	twinKey   = parentKey + "!/Inner/inner.zip.zip"
	zipperKey = "assets/parent.zipper.zip"
	zip2Key   = "assets/parent.zip2"
	echoKey   = "assets/echo.zip"
)

// parentClicks are the click assets of parent.zip and every zip nested in it.
var parentClicks = []string{
	parentKey + "!/click.ogg", parentKey + "!/click.png",
	innerKey + "!/click.ogg", innerKey + "!/click.png",
	deepKey + "!/click.ogg", twinKey + "!/click.ogg",
}

// TestSearchNestedPack replaces the rule that --pack <parent> left out its
// nested zips: a zip's --pack now holds every zip nested in it, at any depth.
func TestSearchNestedPack(t *testing.T) {
	// each case runs burk search with its args on writeNestedRoot, and wants
	// exactly the assets at its locators, in any order.
	cases := []struct {
		name string
		args []string
		want []string
	}{
		{"pack_of_a_zip_matches_its_assets_and_those_of_every_zip_nested_in_it_at_any_depth",
			[]string{"click", "--pack", parentKey}, parentClicks},
		{"pack_by_the_name_of_a_zip_matches_its_nested_zips_too",
			[]string{"click", "--pack", "parent"}, parentClicks},
		{"a_nested_packs_own_key_narrows_to_it_and_its_own_nested_zips",
			[]string{"click", "--pack", innerKey}, []string{innerKey + "!/click.ogg", innerKey + "!/click.png", deepKey + "!/click.ogg"}},
		{"a_nested_packs_unique_name_narrows_to_it_and_its_own_nested_zips",
			[]string{"click", "--pack", "inner"}, []string{innerKey + "!/click.ogg", innerKey + "!/click.png", deepKey + "!/click.ogg"}},
		{"the_deepest_nested_pack_by_key_narrows_to_it_alone",
			[]string{"click", "--pack", deepKey}, []string{deepKey + "!/click.ogg"}},
		{"a_nested_sibling_whose_key_starts_with_the_same_text_is_not_nested",
			[]string{"click", "--pack", twinKey}, []string{twinKey + "!/click.ogg"}},
		{"a_zip_does_not_match_a_sibling_whose_key_merely_starts_with_its_key",
			[]string{"click", "--pack", zipperKey}, []string{zipperKey + "!/click.ogg", zipperKey + "!/deep.zip!/click.ogg"}},
		{"an_underscore_in_a_key_matches_only_itself",
			[]string{"click", "--pack", "assets/a_b.zip"}, []string{"assets/a_b.zip!/click.ogg"}},
		{"a_percent_in_a_key_matches_only_itself",
			[]string{"click", "--pack", "assets/100%.zip"}, []string{"assets/100%.zip!/click.ogg"}},
		{"type_with_pack_of_a_zip_keeps_one_kind_of_its_nested_assets",
			[]string{"click", "--pack", parentKey, "--type", "image"}, []string{parentKey + "!/click.png", innerKey + "!/click.png"}},
		{"type_with_pack_of_a_nested_zip_keeps_one_kind_of_it_and_its_nested_zips",
			[]string{"click", "--pack", innerKey, "--type", "audio"}, []string{innerKey + "!/click.ogg", deepKey + "!/click.ogg"}},
		{"every_term_must_match_inside_the_nested_zips_too",
			[]string{"bell", "sfx", "--pack", parentKey}, []string{deepKey + "!/Sfx/bell.ogg"}},
		{"a_term_matches_in_the_zip_and_its_nested_zips",
			[]string{"bell", "--pack", "parent"}, []string{parentKey + "!/bell.png", deepKey + "!/Sfx/bell.ogg"}},
		{"pack_of_a_folder_leaves_out_the_zips_inside_it_which_are_their_own_packs",
			[]string{"click", "--pack", zip2Key}, []string{zip2Key + "!/click.ogg"}},
		{"pack_of_a_loose_root_leaves_out_the_zips_inside_it_which_are_their_own_packs",
			[]string{"click", "--pack", "assets"}, []string{"assets!/click.wav"}},
		{"pack_of_a_zip_holding_a_zip_of_its_own_name_by_key_matches_both",
			[]string{"click", "--pack", echoKey}, []string{echoKey + "!/click.ogg", echoKey + "!/echo.zip!/click.ogg"}},
		{"pack_of_the_nested_zip_of_the_same_name_by_key_matches_it_alone",
			[]string{"click", "--pack", echoKey + "!/echo.zip"}, []string{echoKey + "!/echo.zip!/click.ogg"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeNestedRoot(t, home)
			args := append([]string{"search", "--root", root}, c.args...)
			out, stderr, err := runBoth(t, args...)
			if err != nil {
				t.Fatalf("burk %s: %v\n%s", strings.Join(args, " "), err, stderr)
			}
			if got, want := hitIDs(out), idsOf(c.want...); !slices.Equal(got, want) {
				t.Errorf("burk %s printed\n%s\nwant the ids %q of\n%s", strings.Join(args, " "), out, want, strings.Join(c.want, "\n"))
			}
		})
	}

	t.Run("the_total_counts_the_hits_in_nested_zips", func(t *testing.T) {
		home := isolate(t)
		root := writeNestedRoot(t, home)
		args := []string{"search", "click", "--pack", parentKey, "--limit", "1", "--json", "--root", root}
		out, err := run(t, args...)
		if err != nil {
			t.Fatalf("burk %s: %v", strings.Join(args, " "), err)
		}
		var doc searchJSON
		if err := json.Unmarshal([]byte(out), &doc); err != nil {
			t.Fatalf("burk %s printed %q, not json: %v", strings.Join(args, " "), out, err)
		}
		if doc.Total != len(parentClicks) || len(doc.Hits) != 1 {
			t.Errorf("burk %s gave a total of %d and %d hits, want %d and 1", strings.Join(args, " "), doc.Total, len(doc.Hits), len(parentClicks))
		}
	})

	t.Run("without_pack_every_nested_click_matches", func(t *testing.T) {
		// the fixture's nested zips must be indexed for the cases above to
		// mean anything.
		home := isolate(t)
		root := writeNestedRoot(t, home)
		out, err := run(t, "search", "click", "--root", root)
		if err != nil || len(lines(out)) != 19 {
			t.Errorf("burk search click printed\n%s\n(%v), want 19 hits", out, err)
		}
	})
}

func TestSearchNestedPackErrors(t *testing.T) {
	// each case runs burk search with its args on writeNestedRoot: it must
	// fail, print nothing on stdout, and say each of want.
	cases := []struct {
		name  string
		args  []string
		want  []string
		alone string // a key the error must name besides the keys holding it
	}{
		{"pack_by_a_name_two_nested_packs_share_is_an_error_listing_their_keys",
			[]string{"click", "--pack", "deep"}, []string{"--pack", deepKey, zipperKey + "!/deep.zip"}, ""},
		{"pack_by_a_name_a_zip_shares_with_a_zip_nested_in_it_is_an_error_listing_their_keys",
			[]string{"click", "--pack", "echo"}, []string{"--pack", echoKey + "!/echo.zip"}, echoKey},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeNestedRoot(t, home)
			args := append([]string{"search", "--root", root}, c.args...)
			out, err := run(t, args...)
			if err == nil {
				t.Fatalf("burk %s succeeded, printing %q; want an error", strings.Join(args, " "), out)
			}
			if out != "" {
				t.Errorf("burk %s printed %q on stdout, want nothing", strings.Join(args, " "), out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("burk %s said %q, want it to say %s", strings.Join(args, " "), err, w)
				}
			}
			if c.alone != "" && !strings.Contains(strings.ReplaceAll(err.Error(), c.alone+"!/", ""), c.alone) {
				t.Errorf("burk %s said %q, want it to name %s itself, not only the packs nested in it", strings.Join(args, " "), err, c.alone)
			}
		})
	}
}
