package model

import "testing"

func TestAssetIDCrockford(t *testing.T) {
	t.Run("an_id_is_lower_case_crockford_base32", func(t *testing.T) {
		// computed once with python's hashlib and base64, mapped to crockford.
		const loc, want = "assets/kenney.zip!/Audio/footstep_grass.ogg", "hynzhge6pn"
		if got := AssetID(loc); got != want {
			t.Errorf("AssetID(%q) = %q, want %q", loc, got, want)
		}
	})
}
