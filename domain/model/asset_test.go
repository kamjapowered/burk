package model

import (
	"crypto/sha256"
	"encoding/base32"
	"strings"
	"testing"
)

// base32Prefixes are the first 10 characters of sum in each base32 alphabet
// decisions/0003 could mean, lower-cased: it names base32, not which one.
func base32Prefixes(sum []byte) []string {
	encodings := []*base32.Encoding{
		base32.StdEncoding,
		base32.HexEncoding,
		base32.NewEncoding("0123456789ABCDEFGHJKMNPQRSTVWXYZ"), // crockford
	}
	var out []string
	for _, e := range encodings {
		out = append(out, strings.ToLower(e.EncodeToString(sum)[:10]))
	}
	return out
}

func TestAssetID(t *testing.T) {
	locators := []string{
		"assets/kenney.zip!/Audio/footstep_grass.ogg",
		"assets/kenney.zip!/2D assets/Foo Bar.zip!/foo.png",
		"assets!/coupon-codes.txt",
		"assets/kevin-macleod!/track.ogg",
	}
	t.Run("an_id_is_the_first_10_base32_characters_of_the_locators_sha256", func(t *testing.T) {
		for _, l := range locators {
			sum := sha256.Sum256([]byte(l))
			got := AssetID(l)
			ok := false
			for _, want := range base32Prefixes(sum[:]) {
				ok = ok || got == want
			}
			if !ok {
				t.Errorf("AssetID(%q) = %q, want one of %q", l, got, base32Prefixes(sum[:]))
			}
		}
	})
	t.Run("the_same_locator_always_gives_the_same_id", func(t *testing.T) {
		for _, l := range locators {
			if a, b := AssetID(l), AssetID(l); a != b || a == "" {
				t.Errorf("AssetID(%q) gave %q then %q, want the same non-empty id", l, a, b)
			}
		}
	})
	t.Run("different_locators_give_different_ids", func(t *testing.T) {
		seen := map[string]string{}
		for _, l := range locators {
			id := AssetID(l)
			if other, ok := seen[id]; ok {
				t.Errorf("AssetID(%q) = AssetID(%q) = %q", l, other, id)
			}
			seen[id] = l
		}
	})
}
