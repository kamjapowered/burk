package model_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
)

func TestDeriveTags(t *testing.T) {
	cases := []struct {
		name      string
		kind      model.Kind
		packName  string
		assetPath string
		duration  time.Duration
		meta      map[string]string
		want      []string
	}{
		// file-type tags for every kind with neutral names and no metadata
		{
			name:      "neutral_image_gets_only_its_file_type_tag",
			kind:      model.KindImage,
			packName:  "kenney",
			assetPath: "Sprites/doorway.png",
			want:      []string{"image"},
		},
		{
			name:      "neutral_audio_with_unknown_duration_gets_only_its_file_type_tag",
			kind:      model.KindAudio,
			packName:  "bundle",
			assetPath: "Audio/clip01.ogg",
			want:      []string{"audio"},
		},
		{
			name:      "font_gets_its_file_type_tag",
			kind:      model.KindFont,
			packName:  "kenney",
			assetPath: "Fonts/blocky.ttf",
			want:      []string{"font"},
		},
		{
			name:      "neutral_model_gets_only_its_file_type_tag",
			kind:      model.KindModel,
			packName:  "bundle",
			assetPath: "Models/thing.obj",
			want:      []string{"model"},
		},
		{
			name:      "archive_gets_its_file_type_tag",
			kind:      model.KindArchive,
			packName:  "bundle",
			assetPath: "Extra/pack.unitypackage",
			want:      []string{"archive"},
		},
		{
			name:      "other_file_gets_its_file_type_tag",
			kind:      model.KindOther,
			packName:  "bundle",
			assetPath: "Docs/readme.txt",
			want:      []string{"other"},
		},

		// 3D embedded metadata precedence
		{
			name:      "animation_only_model_with_clips_and_no_meshes_gets_animations_and_model",
			kind:      model.KindModel,
			packName:  "mixamo",
			assetPath: "Clips/walk.fbx",
			duration:  1200 * time.Millisecond,
			meta:      map[string]string{"clips": "Walk, Run"},
			want:      []string{"animations", "model"},
		},
		{
			name:      "rigged_animated_model_with_meshes_clips_and_rig_gets_animations_characters_and_model",
			kind:      model.KindModel,
			packName:  "kaykit",
			assetPath: "Models/knight.glb",
			duration:  2 * time.Second,
			meta:      map[string]string{"clips": "Idle, Attack", "meshes": "3", "rig": "Armature", "bones": "24"},
			want:      []string{"animations", "characters", "model"},
		},

		// Audio embedded metadata and duration precedence
		{
			name:      "audio_with_soundtrack_genre_gets_audio_and_music",
			kind:      model.KindAudio,
			packName:  "composer",
			assetPath: "Tracks/cue_01.ogg",
			duration:  20 * time.Second,
			meta:      map[string]string{"genre": "Soundtrack"},
			want:      []string{"audio", "music"},
		},
		{
			name:      "long_audio_at_or_above_45s_gets_audio_and_music",
			kind:      model.KindAudio,
			packName:  "composer",
			assetPath: "Tracks/loop_01.ogg",
			duration:  45 * time.Second,
			want:      []string{"audio", "music"},
		},
		{
			name:      "short_audio_under_15s_gets_audio_and_sfx",
			kind:      model.KindAudio,
			packName:  "kenney",
			assetPath: "Audio/footstep_grass.ogg",
			duration:  500 * time.Millisecond,
			want:      []string{"audio", "sfx"},
		},
		{
			name:      "audio_with_ambience_category_metadata_gets_ambient_and_audio",
			kind:      model.KindAudio,
			packName:  "sonniss",
			assetPath: "Audio/forest_01.wav",
			duration:  25 * time.Second,
			meta:      map[string]string{"category": "Ambience"},
			want:      []string{"ambient", "audio"},
		},

		// Path and pack token rules across the full content vocabulary
		{
			name:      "animations_folder_model_gets_animations",
			kind:      model.KindModel,
			packName:  "bundle",
			assetPath: "Animations/jump.fbx",
			want:      []string{"animations", "model"},
		},
		{
			name:      "characters_folder_image_gets_characters",
			kind:      model.KindImage,
			packName:  "bundle",
			assetPath: "Characters/hero_idle.png",
			want:      []string{"characters", "image"},
		},
		{
			name:      "props_folder_model_gets_props",
			kind:      model.KindModel,
			packName:  "bundle",
			assetPath: "Props/wooden_crate.glb",
			want:      []string{"model", "props"},
		},
		{
			name:      "environment_folder_model_gets_environment",
			kind:      model.KindModel,
			packName:  "bundle",
			assetPath: "Environment/pine_tree.glb",
			want:      []string{"environment", "model"},
		},
		{
			name:      "tiles_folder_image_gets_tiles",
			kind:      model.KindImage,
			packName:  "bundle",
			assetPath: "Tilesets/dungeon_floor.png",
			want:      []string{"image", "tiles"},
		},
		{
			name:      "textures_folder_image_gets_textures",
			kind:      model.KindImage,
			packName:  "psx-nature",
			assetPath: "Textures/brick_albedo.png",
			want:      []string{"image", "textures"},
		},
		{
			name:      "ui_folder_image_gets_ui",
			kind:      model.KindImage,
			packName:  "kenney",
			assetPath: "UI/button_pressed.png",
			want:      []string{"image", "ui"},
		},
		{
			name:      "icons_folder_image_gets_icons",
			kind:      model.KindImage,
			packName:  "kenney",
			assetPath: "Icons/sword.png",
			want:      []string{"icons", "image"},
		},
		{
			name:      "multi_label_ui_and_icons_path_gets_both",
			kind:      model.KindImage,
			packName:  "UI Icons Pack",
			assetPath: "UI/Icons/UI_Pause.svg",
			want:      []string{"icons", "image", "ui"},
		},
		{
			name:      "vfx_folder_image_gets_vfx",
			kind:      model.KindImage,
			packName:  "bundle",
			assetPath: "VFX/explosion_sheet.png",
			want:      []string{"image", "vfx"},
		},
		{
			name:      "sfx_path_or_pack_audio_gets_sfx",
			kind:      model.KindAudio,
			packName:  "RPG SFX Bundle",
			assetPath: "Audio/laser.wav",
			want:      []string{"audio", "sfx"},
		},
		{
			name:      "music_folder_audio_gets_music",
			kind:      model.KindAudio,
			packName:  "bundle",
			assetPath: "Music/boss_theme.ogg",
			duration:  25 * time.Second,
			want:      []string{"audio", "music"},
		},
		{
			name:      "ambient_folder_audio_gets_ambient",
			kind:      model.KindAudio,
			packName:  "bundle",
			assetPath: "Ambient/forest_wind.ogg",
			duration:  25 * time.Second,
			want:      []string{"ambient", "audio"},
		},
		{
			name:      "voice_folder_audio_gets_voice",
			kind:      model.KindAudio,
			packName:  "bundle",
			assetPath: "Voice/npc_greeting.wav",
			duration:  20 * time.Second,
			want:      []string{"audio", "voice"},
		},
		{
			name:      "pack_name_tokens_apply_when_path_is_generic",
			kind:      model.KindImage,
			packName:  "Medieval UI Pack",
			assetPath: "panel_01.png",
			want:      []string{"image", "ui"},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := model.DeriveTags(c.kind, c.packName, c.assetPath, c.duration, c.meta)
			if !slices.IsSorted(got) {
				t.Errorf("DeriveTags returned unsorted %q", got)
			}
			for i, tag := range got {
				if tag != strings.ToLower(tag) {
					t.Errorf("DeriveTags returned non-lowercase tag %q in %q", tag, got)
				}
				if i > 0 && got[i-1] == tag {
					t.Errorf("DeriveTags returned duplicate tag %q in %q", tag, got)
				}
			}
			if !slices.Equal(got, c.want) {
				t.Errorf("DeriveTags(%q, %q, %q, %v, %v) = %q, want %q",
					c.kind, c.packName, c.assetPath, c.duration, c.meta, got, c.want)
			}
		})
	}
}
