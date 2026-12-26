package model

import "testing"

func TestKindOf(t *testing.T) {
	if KindVideo != "video" {
		t.Errorf("KindVideo = %q, want video", KindVideo)
	}
	cases := []struct {
		name string
		file string
		want Kind
	}{
		{"png_is_an_image", "a.png", "image"},
		{"jpg_is_an_image", "a.jpg", "image"},
		{"gif_is_an_image", "a.gif", "image"},
		{"svg_is_an_image", "a.svg", "image"},
		{"wav_is_audio", "a.wav", "audio"},
		{"ogg_is_audio", "a.ogg", "audio"},
		{"mp3_is_audio", "a.mp3", "audio"},
		{"flac_is_audio", "a.flac", "audio"},
		{"mp4_is_video_0", "a.mp4", KindVideo},
		{"webm_is_video_1", "a.webm", KindVideo},
		{"mov_is_video_2", "a.mov", KindVideo},
		{"MP4_is_video_3", "a.MP4", KindVideo},
		{"WebM_is_video_4", "a.WebM", KindVideo},
		{"MoV_is_video_5", "a.MoV", KindVideo},
		{"ttf_is_a_font", "a.ttf", "font"},
		{"otf_is_a_font", "a.otf", "font"},
		{"glb_is_a_model", "a.glb", "model"},
		{"obj_is_a_model", "a.obj", "model"},
		{"fbx_is_a_model", "a.fbx", "model"},
		{"rar_is_an_archive", "a.rar", "archive"},
		{"7z_is_an_archive", "a.7z", "archive"},
		{"unitypackage_is_an_archive", "a.unitypackage", "archive"},
		{"uasset_is_other", "a.uasset", "other"},
		{"umap_is_other", "a.umap", "other"},
		{"blend_is_other", "a.blend", "other"},
		{"flp_is_other", "a.flp", "other"},
		{"txt_is_other", "License.txt", "other"},
		{"no_extension_is_other", "README", "other"},
		{"a_dot_in_a_folder_is_not_an_extension", "pack.v2/README", "other"},
		{"the_extension_is_case_insensitive", "A.PNG", "image"},
		{"mixed_case_is_case_insensitive", "Track.Ogg", "audio"},
		{"a_path_uses_its_last_element", "2D assets/Tiles/grass_01.png", "image"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := KindOf(c.file); got != c.want {
				t.Errorf("KindOf(%q) = %q, want %q", c.file, got, c.want)
			}
		})
	}
}
