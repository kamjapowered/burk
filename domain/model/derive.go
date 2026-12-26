package model

import (
	"path"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
)

const (
	musicMinDuration = 45 * time.Second
	sfxMaxDuration   = 15 * time.Second
)

// visualTokens maps path and pack-name words to content tags for images and 3D models.
var visualTokens = map[string]string{
	"animation": "animations", "animations": "animations", "anim": "animations", "anims": "animations",
	"motion": "animations", "motions": "animations", "mocap": "animations",

	"character": "characters", "characters": "characters", "char": "characters", "chars": "characters",
	"npc": "characters", "npcs": "characters", "enemy": "characters", "enemies": "characters",
	"monster": "characters", "monsters": "characters", "mob": "characters", "mobs": "characters",
	"creature": "characters", "creatures": "characters", "avatar": "characters", "avatars": "characters",
	"humanoid": "characters", "humanoids": "characters", "player": "characters", "players": "characters",
	"unit": "characters", "units": "characters",

	"prop": "props", "props": "props", "item": "props", "items": "props",
	"object": "props", "objects": "props", "furniture": "props", "weapon": "props", "weapons": "props",
	"pickup": "props", "pickups": "props", "loot": "props", "collectible": "props", "collectibles": "props",

	"environment": "environment", "environments": "environment", "env": "environment",
	"nature": "environment", "foliage": "environment", "vegetation": "environment",
	"terrain": "environment", "landscape": "environment", "biome": "environment", "biomes": "environment",
	"architecture": "environment", "building": "environment", "buildings": "environment",
	"scenery": "environment", "world": "environment",

	"tile": "tiles", "tiles": "tiles", "tileset": "tiles", "tilesets": "tiles",
	"tilemap": "tiles", "tilemaps": "tiles", "autotile": "tiles", "autotiles": "tiles",
	"isometric": "tiles",

	"texture": "textures", "textures": "textures", "tex": "textures",
	"material": "textures", "materials": "textures", "mat": "textures", "mats": "textures",
	"pbr": "textures", "albedo": "textures", "normal": "textures", "normalmap": "textures",
	"roughness": "textures", "metallic": "textures", "heightmap": "textures", "seamless": "textures",

	"ui": "ui", "gui": "ui", "hud": "ui", "interface": "ui", "menu": "ui", "menus": "ui",
	"widget": "ui", "widgets": "ui", "cursor": "ui", "cursors": "ui",
	"crosshair": "ui", "crosshairs": "ui",

	"icon": "icons", "icons": "icons", "ico": "icons", "badge": "icons", "badges": "icons",
	"emblem": "icons", "emblems": "icons", "glyph": "icons", "glyphs": "icons", "emoji": "icons",

	"vfx": "vfx", "fx": "vfx", "effect": "vfx", "effects": "vfx",
	"particle": "vfx", "particles": "vfx", "explosion": "vfx", "explosions": "vfx",
	"spark": "vfx", "sparks": "vfx", "muzzle": "vfx", "smoke": "vfx",
	"beam": "vfx", "beams": "vfx", "spell": "vfx", "spells": "vfx",
}

// audioTokens maps metadata, path, and pack-name words to content tags for audio assets.
var audioTokens = map[string]string{
	"sfx": "sfx", "fx": "sfx", "soundfx": "sfx", "soundeffect": "sfx", "soundeffects": "sfx",
	"foley": "sfx", "impact": "sfx", "impacts": "sfx", "ui": "sfx", "interface": "sfx",
	"footstep": "sfx", "footsteps": "sfx", "weapon": "sfx", "weapons": "sfx",
	"explosion": "sfx", "explosions": "sfx",

	"music": "music", "soundtrack": "music", "soundtracks": "music", "ost": "music",
	"bgm": "music", "song": "music", "songs": "music", "melody": "music", "melodies": "music",
	"score": "music", "jingle": "music", "jingles": "music", "theme": "music", "themes": "music",
	"orchestral": "music", "chiptune": "music", "synthwave": "music",

	"ambient": "ambient", "ambience": "ambient", "ambiance": "ambient",
	"atmosphere": "ambient", "atmospheres": "ambient", "atmo": "ambient", "atmos": "ambient",
	"soundscape": "ambient", "soundscapes": "ambient", "drone": "ambient", "drones": "ambient",

	"voice": "voice", "voices": "voice", "vocal": "voice", "vocals": "voice",
	"speech": "voice", "dialogue": "voice", "dialog": "voice",
	"narration": "voice", "narrator": "voice", "announcer": "voice", "vo": "voice",
	"grunt": "voice", "grunts": "voice",
}

// DeriveTags returns the sorted, deduplicated lowercase tags derived for an
// asset from its kind, pack name, path, duration, and embedded metadata: its
// tab tag plus any applicable multi-label content tags.
func DeriveTags(kind Kind, packName, assetPath string, duration time.Duration, meta map[string]string) []string {
	var tags []string
	switch kind {
	case KindModel:
		tags = deriveModelTags(packName, assetPath, duration, meta)
	case KindArchive:
		tags = []string{"other", "archive"}
	case KindOther:
		tags = []string{"other"}
	case KindImage:
		tags = append([]string{"image"}, deriveVisualTags(packName, assetPath)...)
	case KindAudio:
		tags = append([]string{"audio"}, deriveAudioTags(packName, assetPath, duration, meta)...)
	default:
		if kind != "" {
			tags = []string{strings.ToLower(string(kind))}
		}
	}
	if (kind == KindOther || kind == KindArchive) && projectFile(assetPath) {
		tags = append(tags, "project")
	}
	slices.Sort(tags)
	return slices.Compact(tags)
}

// deriveModelTags derives the tab and content tags for 3D models, giving embedded clip,
// mesh, and rig metadata precedence over path and pack tokens.
func deriveModelTags(packName, assetPath string, duration time.Duration, meta map[string]string) []string {
	var out []string
	animated := strings.TrimSpace(meta["clips"]) != "" || duration.Milliseconds() > 0
	meshes, _ := strconv.Atoi(strings.TrimSpace(meta["meshes"]))
	hasRig := strings.TrimSpace(meta["rig"]) != ""
	bones, _ := strconv.Atoi(strings.TrimSpace(meta["bones"]))

	// An animation-only file (clips with no meshes) is purely an animation clip,
	// even when it carries a skeleton rig or bones (e.g. Mixamo "Without Skin").
	if animated && meshes == 0 {
		return []string{"animation"}
	}
	if hasRig || bones > 0 {
		out = append(out, "characters")
	}
	pathTags := matchTokens(stripExt(assetPath), visualTokens)
	out = append(out, pathTags...)
	if len(out) == 0 {
		out = append(out, matchTokens(packName, visualTokens)...)
	}
	if animated {
		out = slices.DeleteFunc(out, func(tag string) bool { return tag == "animations" })
		return append(out, "animation")
	}
	return append(out, "model")
}

// projectFile identifies editable source and project formats.
func projectFile(assetPath string) bool {
	switch strings.ToLower(path.Ext(assetPath)) {
	case ".blend", ".psd", ".ase", ".aseprite", ".xcf", ".uasset", ".umap", ".tscn", ".tres", ".unitypackage",
		".flp", ".als", ".c4d", ".max", ".mb", ".ma", ".spp", ".sbs", ".sbsar":
		return true
	}
	return false
}

// deriveVisualTags derives content tags for images from path tokens first,
// falling back to pack name tokens only when the path is generic.
func deriveVisualTags(packName, assetPath string) []string {
	if out := matchTokens(stripExt(assetPath), visualTokens); len(out) > 0 {
		return out
	}
	return matchTokens(packName, visualTokens)
}

// deriveAudioTags derives content tags for audio from embedded metadata first,
// then path tokens, then pack name tokens, and finally duration heuristics.
func deriveAudioTags(packName, assetPath string, duration time.Duration, meta map[string]string) []string {
	var metaTags []string
	for _, key := range []string{"genre", "category", "subcategory"} {
		if v := meta[key]; v != "" {
			metaTags = append(metaTags, matchTokens(v, audioTokens)...)
		}
	}
	if len(metaTags) > 0 {
		return metaTags
	}
	if out := matchTokens(stripExt(assetPath), audioTokens); len(out) > 0 {
		return out
	}
	if out := matchTokens(packName, audioTokens); len(out) > 0 {
		return out
	}
	switch {
	case duration >= musicMinDuration:
		return []string{"music"}
	case duration > 0 && duration < sfxMaxDuration:
		return []string{"sfx"}
	}
	return nil
}

// matchTokens splits s into lowercase alphanumeric words and collects all
// matching content tags from table.
func matchTokens(s string, table map[string]string) []string {
	var out []string
	for _, tok := range strings.FieldsFunc(s, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	}) {
		if tag, ok := table[strings.ToLower(tok)]; ok {
			out = append(out, tag)
		}
	}
	return out
}

// stripExt removes the final file extension from a slash-separated path so
// extensions do not act as content tokens.
func stripExt(p string) string {
	ext := path.Ext(p)
	if ext == "" {
		return p
	}
	return strings.TrimSuffix(p, ext)
}
