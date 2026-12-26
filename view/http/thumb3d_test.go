package http_test

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"burk/testkit"
)

// the packs of writeModelRoot, by key. the server never parses a model, so
// its bytes are words.
const (
	modelZipKey    = "assets/models.zip"
	modelFolderKey = "assets/loose"
)

var (
	crateGLB = []byte("glTF synthetic crate")
	heroFBX  = []byte("; FBX synthetic hero")
	looseGLB = []byte("glTF synthetic loose barrel")
	propOBJ  = []byte("v 0 0 0\n")
)

func writeModelRoot(t *testing.T) string {
	t.Helper()
	root := filepath.Join(t.TempDir(), "assets")
	testkit.WriteZip(t, filepath.Join(root, "models.zip"),
		testkit.File{Path: "Models/crate.glb", Data: crateGLB},
		testkit.File{Path: "Models/hero.fbx", Data: heroFBX},
		testkit.File{Path: "Models/prop.obj", Data: propOBJ},
		testkit.File{Path: "Models/prop.blend", Data: []byte("BLENDER synthetic")},
		testkit.File{Path: "Sprites/icon.png", Data: testkit.PNG(t, 16, 16)},
		testkit.File{Path: "Audio/door.ogg", Data: testkit.OggVorbis(44100, 1, 22050)},
	)
	testkit.WriteFiles(t, filepath.Join(root, "loose"), testkit.File{Path: "barrel.glb", Data: looseGLB})
	return root
}

// noisePNG is a png of random pixels, which does not compress: about
// 4 × side × side bytes.
func noisePNG(t *testing.T, side int) []byte {
	t.Helper()
	img := image.NewNRGBA(image.Rect(0, 0, side, side))
	rand.New(rand.NewSource(1)).Read(img.Pix)
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// putThumb sends data as PUT /api/thumbs/{id}: {"png": "<base64>"}, as
// json, which is all the guard lets a write be (decisions/0007).
func putThumb(t *testing.T, h http.Handler, id string, data []byte, contentType, host string) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(map[string][]byte{"png": data})
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest(http.MethodPut, "/api/thumbs/"+id, bytes.NewReader(body))
	r.Host = host
	r.Header.Set("Content-Type", contentType)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func upload(t *testing.T, h http.Handler, id string, data []byte) *httptest.ResponseRecorder {
	t.Helper()
	return putThumb(t, h, id, data, "application/json", "127.0.0.1:8095")
}

func mustUpload(t *testing.T, h http.Handler, id string, data []byte) {
	t.Helper()
	if w := upload(t, h, id, data); w.Code != http.StatusNoContent && w.Code != http.StatusOK {
		t.Fatalf("PUT /api/thumbs/%s: status %d, want 204: %s", id, w.Code, w.Body)
	}
}

func wantThumb(t *testing.T, h http.Handler, id string, want []byte) {
	t.Helper()
	w := get(t, h, "/thumb/"+id)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /thumb/%s: status %d, want 200: %s", id, w.Code, w.Body)
	}
	if mt := mediaType(w); mt != "image/png" {
		t.Errorf("Content-Type %q, want image/png", mt)
	}
	if csp := w.Header().Get("Content-Security-Policy"); csp != "sandbox; default-src 'none'" {
		t.Errorf("Content-Security-Policy %q, want the one of /thumb", csp)
	}
	if !bytes.Equal(w.Body.Bytes(), want) {
		t.Errorf("GET /thumb/%s: %d bytes, not the %d uploaded", id, w.Body.Len(), len(want))
	}
}

func TestAnUploadedPNGIsKeptAndServedAsTheThumbnailOfAModel(t *testing.T) {
	for _, c := range []struct {
		name, key, path string
		data            []byte
	}{
		{"glb_in_a_zip", modelZipKey, "Models/crate.glb", crateGLB},
		{"fbx_in_a_zip", modelZipKey, "Models/hero.fbx", heroFBX},
		{"obj_in_a_zip", modelZipKey, "Models/prop.obj", propOBJ},
		{"loose_glb_whose_crc32_the_index_does_not_hold", modelFolderKey, "barrel.glb", looseGLB},
	} {
		t.Run(c.name, func(t *testing.T) {
			root := writeModelRoot(t)
			thumbs := filepath.Join(t.TempDir(), "thumbs")
			h, _ := thumbServer(t, root, thumbs)
			id := idOf(c.key, c.path)

			wantJSONError(t, get(t, h, "/thumb/"+id), http.StatusNotFound)
			shot := testkit.PNG(t, 256, 256)
			mustUpload(t, h, id, shot)
			if got := thumbFiles(t, thumbs); !slices.Equal(got, []string{thumbKey(c.data)}) {
				t.Fatalf("thumb cache holds %q, want %q", got, thumbKey(c.data))
			}
			kept, err := os.ReadFile(filepath.Join(thumbs, thumbKey(c.data)))
			if err != nil || !bytes.Equal(kept, shot) {
				t.Errorf("the cached file is not the uploaded png: %v", err)
			}
			wantThumb(t, h, id, shot)
			fresh, _ := thumbServer(t, root, thumbs)
			wantThumb(t, fresh, id, shot)
		})
	}
}

func TestAThumbnailUploadUpTo1MiBIsAccepted(t *testing.T) {
	h, _ := thumbServer(t, writeModelRoot(t), filepath.Join(t.TempDir(), "thumbs"))
	id := idOf(modelZipKey, "Models/crate.glb")
	shot := noisePNG(t, 512)
	mustUpload(t, h, id, shot)
	wantThumb(t, h, id, shot)
}

func TestAThumbnailUploadIsRefusedUnlessItIsASmallPNGForAModel(t *testing.T) {
	thumbs := filepath.Join(t.TempDir(), "thumbs")
	h, _ := thumbServer(t, writeModelRoot(t), thumbs)
	crate := idOf(modelZipKey, "Models/crate.glb")
	hero := idOf(modelZipKey, "Models/hero.fbx")
	shot := testkit.PNG(t, 64, 64)
	// the route exists: without this every refusal below could be a missing api.
	mustUpload(t, h, hero, shot)

	refused := func(t *testing.T, w *httptest.ResponseRecorder, statuses ...int) {
		t.Helper()
		if !slices.Contains(statuses, w.Code) {
			t.Errorf("status %d, want one of %v: %s", w.Code, statuses, w.Body)
			return
		}
		wantJSONError(t, w, w.Code)
		if got := thumbFiles(t, thumbs); !slices.Equal(got, []string{thumbKey(heroFBX)}) {
			t.Errorf("a refused upload changed the thumb cache: %q", got)
		}
	}

	t.Run("a_foreign_host", func(t *testing.T) {
		refused(t, putThumb(t, h, crate, shot, "application/json", "evil.example"), http.StatusForbidden)
	})
	t.Run("a_body_not_sent_as_json", func(t *testing.T) {
		for _, ct := range []string{"image/png", "text/plain", ""} {
			refused(t, putThumb(t, h, crate, shot, ct, "127.0.0.1:8095"), http.StatusUnsupportedMediaType)
		}
	})
	t.Run("an_unknown_id", func(t *testing.T) {
		refused(t, upload(t, h, "zzzzzzzzzz", shot), http.StatusNotFound)
	})
	t.Run("an_asset_that_is_not_a_glb_fbx_or_obj", func(t *testing.T) {
		for _, path := range []string{"Sprites/icon.png", "Audio/door.ogg", "Models/prop.blend"} {
			refused(t, upload(t, h, idOf(modelZipKey, path), shot), http.StatusBadRequest, http.StatusUnsupportedMediaType)
		}
	})
	t.Run("what_is_not_a_whole_png", func(t *testing.T) {
		for _, data := range [][]byte{
			nil,
			[]byte("not a png"),
			testkit.JPEG(t, 64, 64),
			[]byte("\x89PNG\r\n\x1a\nnothing more"),
			shot[:len(shot)/2],
		} {
			refused(t, upload(t, h, crate, data), http.StatusBadRequest, http.StatusUnsupportedMediaType)
		}
	})
	t.Run("a_png_over_2_MiB", func(t *testing.T) {
		big := noisePNG(t, 1024)
		if len(big) <= 2<<20 {
			t.Fatalf("the fixture is only %d bytes", len(big))
		}
		refused(t, upload(t, h, crate, big), http.StatusRequestEntityTooLarge)
	})
}
