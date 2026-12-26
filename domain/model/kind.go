// Package model holds burk's nouns. It imports only the stdlib.
package model

import (
	"path"
	"strings"
)

// Kind is what an asset is, decided by its extension.
type Kind string

// The kinds. only image, audio and font are previewed; archive is listed, not
// indexed; other is listed.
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
	return []Kind{KindImage, KindAudio, KindFont, KindModel, KindArchive, KindOther}
}
