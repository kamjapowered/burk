package pack

import (
	"cmp"
	"path"
	"slices"
	"strings"
)

// licenceWords are the words a licence file's name holds, best first.
// licence and license rank the same.
var licenceWords = [][]string{{"licence", "license"}, {"copying"}, {"terms"}, {"credits"}, {"readme"}}

// licenceExts are the extensions a licence file ends in, best first. ""
// is a file with none, as LICENSE or COPYING often are.
var licenceExts = []string{".txt", "", ".md", ".pdf", ".html", ".htm"}

// LicenceCandidates returns the paths that may be a pack's licence, best
// first: a file whose base name holds licence, license, copying, terms,
// credits or readme, in any case, ending in .txt, .md, .pdf, .html, .htm or
// in no extension. the shallowest come first, then the word, then the
// extension, each in the order above, then the path.
func LicenceCandidates(paths []string) []string {
	type candidate struct {
		path             string
		depth, word, ext int
	}
	var found []candidate
	for _, p := range paths {
		base := strings.ToLower(path.Base(p))
		ext := path.Ext(base)
		e := slices.Index(licenceExts, ext)
		if e < 0 {
			continue
		}
		w := licenceWord(strings.TrimSuffix(base, ext))
		if w < 0 {
			continue
		}
		found = append(found, candidate{path: p, depth: strings.Count(p, "/"), word: w, ext: e})
	}
	slices.SortFunc(found, func(a, b candidate) int {
		return cmp.Or(cmp.Compare(a.depth, b.depth), cmp.Compare(a.word, b.word),
			cmp.Compare(a.ext, b.ext), strings.Compare(a.path, b.path))
	})
	var out []string
	for _, c := range found {
		out = append(out, c.path)
	}
	return out
}

// licenceWord returns the rank of the best word of licenceWords that name
// holds, -1 when it holds none.
func licenceWord(name string) int {
	for i, words := range licenceWords {
		for _, w := range words {
			if strings.Contains(name, w) {
				return i
			}
		}
	}
	return -1
}
