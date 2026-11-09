package service

import (
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"testing"
	"testing/fstest"

	"burk/domain/model"
	"burk/domain/port"
)

// recordingThumbs stands in for the thumb cache: it records each key and
// name it was asked, reads the source open gives, and answers a marker or
// err.
type recordingThumbs struct {
	keys, names []string
	read        []byte
	err         error
}

func (r *recordingThumbs) Thumb(key, name string, open func() (io.ReadCloser, error)) ([]byte, error) {
	r.keys, r.names = append(r.keys, key), append(r.names, name)
	if r.err != nil {
		return nil, r.err
	}
	src, err := open()
	if err != nil {
		return nil, err
	}
	defer src.Close()
	if r.read, err = io.ReadAll(src); err != nil {
		return nil, err
	}
	return []byte("thumb " + key), nil
}

var _ port.Thumbs = (*recordingThumbs)(nil)

// thumbFixture is an index of one folder pack, assets/sprites, holding a
// file per asset, its bytes "bytes of " and the asset's path; the asset's
// size is its bytes', and so is its crc32 unless it has none.
func thumbFixture(assets ...model.Asset) (*Index, *recordingThumbs, []model.Root) {
	pack := model.Pack{Key: "assets/sprites", Name: "sprites", Kind: model.PackFolder, Path: "sprites"}
	root := fstest.MapFS{}
	byID := map[string]model.Asset{}
	for _, a := range assets {
		data := []byte("bytes of " + a.Path)
		root["sprites/"+a.Path] = &fstest.MapFile{Data: data}
		n := model.NewAsset(pack.Key, a.Path, int64(len(data)))
		n.Meta = a.Meta
		if a.HasCRC32 {
			n.CRC32, n.HasCRC32 = crc32.ChecksumIEEE(data), true
		}
		byID[n.ID] = n
	}
	thumbs := &recordingThumbs{}
	x := NewIndex(mapOpener{root}, exportIndex{pack: pack, assets: byID}).WithThumbs(thumbs)
	return x, thumbs, []model.Root{{Name: "assets", Path: "/packs/assets"}}
}

// sprite is the asset at path with a w×h image's metadata and a crc32.
func sprite(path string, w, h int) model.Asset {
	return model.Asset{Path: path, Meta: model.Meta{Width: w, Height: h}, HasCRC32: true}
}

// noCRC32 is a, its crc32 not indexed yet.
func noCRC32(a model.Asset) model.Asset {
	a.HasCRC32 = false
	return a
}

// TestThumb is /thumb's rule: an image whose sides are both within 256 px,
// or an svg, is its own thumbnail, served as Raw; a larger one, or one of
// unknown size, is the thumb cache's; anything else has none.
func TestThumb(t *testing.T) {
	cases := []struct {
		name     string
		asset    model.Asset
		asThumbs bool // the thumb cache makes it
		noThumb  bool // model.ErrNoThumb
	}{
		{"a_16x16_png_is_served_raw", sprite("door.png", 16, 16), false, false},
		{"256x256_is_still_served_raw", sprite("edge.png", 256, 256), false, false},
		{"256x100_is_served_raw", sprite("bar.png", 256, 100), false, false},
		{"257_across_is_scaled", sprite("wide.png", 257, 10), true, false},
		{"257_down_is_scaled", sprite("tall.jpg", 10, 257), true, false},
		{"a_large_texture_is_scaled", sprite("sky.png", 2048, 1024), true, false},
		{"an_image_of_unknown_size_goes_to_the_decoder", sprite("odd.gif", 0, 0), true, false},
		{"an_svg_is_its_own_thumbnail_at_any_size", sprite("door.svg", 4096, 4096), false, false},
		{"audio_has_no_thumbnail", sprite("door.ogg", 0, 0), false, true},
		{"a_font_has_no_thumbnail", sprite("blocky.ttf", 0, 0), false, true},
		{"a_model_has_no_thumbnail", sprite("tree.glb", 0, 0), false, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			x, thumbs, roots := thumbFixture(c.asset)
			id := model.AssetID("assets/sprites!/" + c.asset.Path)
			th, ok, err := x.Thumb(roots, id)
			if c.noThumb {
				if !errors.Is(err, model.ErrNoThumb) {
					t.Errorf("Thumb: %v, want model.ErrNoThumb", err)
				}
				if len(thumbs.keys) != 0 {
					t.Errorf("the thumb cache was asked for %q", thumbs.keys)
				}
				return
			}
			if err != nil || !ok {
				t.Fatalf("Thumb: %v, %v, want a thumbnail", ok, err)
			}
			defer th.Close()
			if th.Asset.ID != id {
				t.Errorf("Thumb's asset %q, want %q", th.Asset.ID, id)
			}
			if !c.asThumbs {
				if len(thumbs.keys) != 0 || th.PNG != nil {
					t.Fatalf("the thumb cache was asked for %q: want the image served as it is", thumbs.keys)
				}
				if th.Content == nil {
					t.Fatalf("no Content: want the image's own bytes, seekable as /raw serves them")
				}
				got, err := io.ReadAll(th.Content)
				if err != nil || string(got) != "bytes of "+c.asset.Path {
					t.Errorf("served %q, %v, want the file's own bytes", got, err)
				}
				return
			}
			if len(thumbs.keys) != 1 {
				t.Fatalf("the thumb cache was asked %d times, want once", len(thumbs.keys))
			}
			if string(th.PNG) != "thumb "+thumbs.keys[0] {
				t.Errorf("PNG %q, want what the thumb cache made", th.PNG)
			}
			if th.Content != nil || th.Stream != nil {
				t.Errorf("a scaled thumbnail carries the source's bytes too")
			}
			if thumbs.names[0] != c.asset.Path {
				t.Errorf("the thumb cache was told the name %q, want %q: its extension says the format", thumbs.names[0], c.asset.Path)
			}
			if string(thumbs.read) != "bytes of "+c.asset.Path {
				t.Errorf("the thumb cache read %q, want the file's bytes", thumbs.read)
			}
		})
	}

	t.Run("an_unknown_id_is_false", func(t *testing.T) {
		x, _, roots := thumbFixture(sprite("door.png", 16, 16))
		if _, ok, err := x.Thumb(roots, "zzzzzzzzzz"); ok || err != nil {
			t.Errorf("Thumb of an unknown id: %v, %v, want false and no error", ok, err)
		}
	})

	t.Run("an_image_the_cache_cannot_decode_has_no_thumbnail", func(t *testing.T) {
		x, thumbs, roots := thumbFixture(sprite("broken.png", 512, 512))
		thumbs.err = fmt.Errorf("decode broken.png: %w", model.ErrNoThumb)
		_, _, err := x.Thumb(roots, model.AssetID("assets/sprites!/broken.png"))
		if !errors.Is(err, model.ErrNoThumb) {
			t.Errorf("Thumb: %v, want model.ErrNoThumb", err)
		}
	})
}

// TestThumbKey: a thumbnail is kept under the asset's crc32 and size, as
// <crc32>-<size>. an asset whose crc32 the index does not hold yet is keyed
// by the crc32 of its bytes: the key it gets once indexed, so it is stable.
func TestThumbKey(t *testing.T) {
	data := []byte("bytes of sky.png")
	want := fmt.Sprintf("%08x-%d", crc32.ChecksumIEEE(data), len(data))
	cases := []struct {
		name  string
		asset model.Asset
	}{
		{"the_indexed_crc32_and_size", sprite("sky.png", 1024, 1024)},
		{"no_crc32_yet_is_the_crc32_of_its_bytes", noCRC32(sprite("sky.png", 1024, 1024))},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			x, thumbs, roots := thumbFixture(c.asset)
			for range 2 {
				th, _, err := x.Thumb(roots, model.AssetID("assets/sprites!/sky.png"))
				if err != nil {
					t.Fatalf("Thumb: %v", err)
				}
				th.Close()
			}
			if len(thumbs.keys) != 2 || thumbs.keys[0] != want || thumbs.keys[1] != want {
				t.Errorf("keys %q, want %s both times", thumbs.keys, want)
			}
		})
	}
}
