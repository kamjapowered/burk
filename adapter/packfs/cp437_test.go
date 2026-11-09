package packfs

import (
	"testing"
	"unicode/utf8"
)

func TestDecodeCP437(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want string
	}{
		{"cp437_0x80_is_c_cedilla", "\x80", "Ç"},
		{"cp437_0x81_is_u_umlaut", "\x81", "ü"},
		{"cp437_0x82_is_e_acute", "\x82", "é"},
		{"cp437_0x8e_is_a_umlaut_capital", "\x8e", "Ä"},
		{"cp437_0x94_is_o_umlaut", "\x94", "ö"},
		{"cp437_0x9a_is_u_umlaut_capital", "\x9a", "Ü"},
		{"cp437_0x9c_is_the_pound_sign", "\x9c", "£"},
		{"cp437_0xa4_is_n_tilde", "\xa4", "ñ"},
		{"cp437_0xa5_is_n_tilde_capital", "\xa5", "Ñ"},
		{"cp437_0xa8_is_the_inverted_question_mark", "\xa8", "¿"},
		{"cp437_0xb0_is_a_light_shade", "\xb0", "░"},
		{"cp437_0xc9_is_a_double_box_corner", "\xc9", "╔"},
		{"cp437_0xe1_is_sharp_s", "\xe1", "ß"},
		{"cp437_0xe3_is_pi", "\xe3", "π"},
		{"cp437_0xf8_is_the_degree_sign", "\xf8", "°"},
		{"cp437_0xfe_is_a_black_square", "\xfe", "■"},
		{"cp437_0xff_is_a_no_break_space", "\xff", " "},
		{"ascii_around_cp437_bytes_stays_ascii", "M\x81ll/door_\x9c\xa4.png", "Müll/door_£ñ.png"},
		{"a_plain_ascii_name_is_left_alone", "Sprites/door.png", "Sprites/door.png"},
		{"a_valid_utf_8_name_is_left_alone", "Grün/año £.png", "Grün/año £.png"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := decodeCP437(c.raw); got != c.want {
				t.Errorf("decodeCP437(%q) = %q, want %q", c.raw, got, c.want)
			}
		})
	}
	t.Run("every_byte_above_0x7f_decodes_to_its_own_valid_rune", func(t *testing.T) {
		seen := map[rune]byte{}
		for b := 0x80; b <= 0xff; b++ {
			got := decodeCP437(string([]byte{byte(b)}))
			r, size := utf8.DecodeRuneInString(got)
			if !utf8.ValidString(got) || size != len(got) || r == utf8.RuneError || r < 0x80 {
				t.Errorf("decodeCP437(%#x) = %q, want one valid rune above ascii", b, got)
				continue
			}
			if other, ok := seen[r]; ok {
				t.Errorf("decodeCP437(%#x) and decodeCP437(%#x) are both %q, want each byte its own rune", other, b, got)
			}
			seen[r] = byte(b)
		}
	})
}
