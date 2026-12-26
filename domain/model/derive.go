package model

import "time"

// DeriveTags returns the sorted, deduplicated lowercase tags derived for an
// asset from its kind, pack name, path, duration, and embedded metadata: its
// file-type tag plus any applicable multi-label content tags.
func DeriveTags(kind Kind, packName, assetPath string, duration time.Duration, meta map[string]string) []string {
	return nil
}
