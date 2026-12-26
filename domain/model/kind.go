// Package model holds burk's nouns. It imports only the stdlib.
package model

import (
	"path"
	"strings"
)

// Kind is what an asset is, decided by its extension.
type Kind string

// The technical kinds. archives and other files have no preview.
const (
	KindImage   Kind = "image"
	KindAudio   Kind = "audio"
	KindVideo   Kind = "video"
	KindFont    Kind = "font"
	KindModel   Kind = "model"
	KindArchive Kind = "archive"
	KindOther   Kind = "other"
)

// KindOf returns the kind of the file called name, a slash-separated path
// whose last element carries the extension. an unknown extension is other.
func KindOf(name string) Kind {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".gif", ".svg":
		return KindImage
	case ".wav", ".ogg", ".mp3", ".flac":
		return KindAudio
	case ".mp4", ".webm", ".mov":
		return KindVideo
	case ".ttf", ".otf":
		return KindFont
	case ".glb", ".obj", ".fbx":
		return KindModel
	case ".rar", ".7z", ".unitypackage":
		return KindArchive
	}
	return KindOther
}

// Kinds returns every kind, in the order burk lists them.
func Kinds() []Kind {
	return []Kind{KindImage, KindAudio, KindVideo, KindFont, KindModel, KindArchive, KindOther}
}

// TabKinds returns the tags used for search tabs and sibling counts.
func TabKinds() []Kind {
	return []Kind{KindImage, KindAudio, KindVideo, KindModel, "animation", KindFont, KindOther}
}
