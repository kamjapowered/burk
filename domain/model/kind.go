// Package model holds burk's nouns. It imports only the stdlib.
package model

// Kind is what an asset is, decided by its extension.
type Kind string

// KindOf returns the kind of the file called name.
func KindOf(name string) Kind {
	return ""
}
