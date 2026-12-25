package ui

import (
	"io/fs"
	"regexp"
	"slices"
	"strings"
	"testing"
)

// decl is one declaration of style.css: its property, its value and the
// preludes of the blocks around it, outermost first (`:root`, or
// `@media (prefers-color-scheme: light)` then `:root`).
type decl struct {
	prop, value string
	in          []string
}

// parseCSS splits css into its declarations, comments dropped, a quoted
// string kept whole. it is only as much css as style.css needs.
func parseCSS(css string) []decl {
	css = regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css, "")
	var out []decl
	var stack []string
	var buf strings.Builder
	flush := func() {
		s := strings.TrimSpace(buf.String())
		buf.Reset()
		if s == "" || len(stack) == 0 {
			return
		}
		prop, value, ok := strings.Cut(s, ":")
		if !ok {
			return
		}
		out = append(out, decl{
			prop:  strings.ToLower(strings.TrimSpace(prop)),
			value: strings.TrimSpace(value),
			in:    slices.Clone(stack),
		})
	}
	var quote rune
	for _, c := range css {
		switch {
		case quote != 0:
			buf.WriteRune(c)
			if c == quote {
				quote = 0
			}
		case c == '"' || c == '\'':
			quote = c
			buf.WriteRune(c)
		case c == '{':
			stack = append(stack, strings.Join(strings.Fields(buf.String()), " "))
			buf.Reset()
		case c == ';':
			flush()
		case c == '}':
			flush()
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
		default:
			buf.WriteRune(c)
		}
	}
	return out
}

func styleDecls(t *testing.T) []decl {
	t.Helper()
	b, err := fs.ReadFile(Files(), "style.css")
	if err != nil {
		t.Fatal(err)
	}
	return parseCSS(string(b))
}

// lightRoot is where the light tokens live.
var lightRoot = []string{"@media (prefers-color-scheme: light)", ":root"}

// darkTheme and lightTheme are where the theme chosen in settings overrides
// the system's.
var (
	darkTheme  = []string{`:root[data-theme="dark"]`}
	lightTheme = []string{`:root[data-theme="light"]`}
)

// customProps are the custom properties declared directly in the blocks in.
func customProps(ds []decl, in []string) map[string]string {
	out := map[string]string{}
	for _, d := range ds {
		if strings.HasPrefix(d.prop, "--") && slices.Equal(d.in, in) {
			out[d.prop] = d.value
		}
	}
	return out
}

// tokens are decisions/0013's eleven colours, as the figma file's page
// "2 · foundations" names them: light, then dark.
var tokens = []struct{ name, light, dark string }{
	{"--bg", "#ebe3d3", "#161412"},
	{"--surface", "#f7f2e8", "#211e1b"},
	{"--tile", "#e6dccb", "#4a453f"},
	{"--check", "#ddd1bc", "#55504a"},
	{"--edge", "#4a3a2c", "#8a8279"},
	{"--ink", "#2b211a", "#f0ebe3"},
	{"--muted", "#665646", "#cfc7bb"},
	{"--accent", "#a82c22", "#ff7a63"},
	{"--on-accent", "#fffaf0", "#1f0b07"},
	{"--new", "#256a3f", "#7ad6a0"},
	{"--there", "#2e5288", "#9dbff4"},
}

// colourLiteral finds a colour written out: a hex colour, a colour
// function, or a css named colour. transparent and currentcolor are not
// colours of their own.
var colourLiteral = regexp.MustCompile(`(?i)#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\(|\b(` +
	`aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|` +
	`cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|` +
	`darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|` +
	`darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|` +
	`firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|` +
	`hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|` +
	`lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|` +
	`lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|` +
	`mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|` +
	`midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|` +
	`palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|` +
	`rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|` +
	`slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|` +
	`whitesmoke|yellow|yellowgreen|canvas|canvastext|buttonface|buttontext|field|fieldtext|highlight|highlighttext|` +
	`graytext|linktext|visitedtext|activetext|accentcolor|accentcolortext|mark|marktext|buttonborder)\b`)

// unquoted is value without its quoted strings and url()s: a font named
// "Tan" or a file called red.woff2 is not a colour.
func unquoted(value string) string {
	value = regexp.MustCompile(`(?i)url\([^)]*\)`).ReplaceAllString(value, "")
	return regexp.MustCompile(`"[^"]*"|'[^']*'`).ReplaceAllString(value, "")
}

// TestStyleTokens: style.css defines exactly the 11 colour tokens of
// decisions/0013, dark in :root and light under prefers-color-scheme:
// light, each repeated for the theme chosen in settings, and nothing else in
// it is a colour.
func TestStyleTokens(t *testing.T) {
	ds := styleDecls(t)
	modes := []struct {
		name string
		in   []string
		want func(i int) string
	}{
		{"dark_by_default_in_root", []string{":root"}, func(i int) string { return tokens[i].dark }},
		{"light_by_prefers_color_scheme_light", lightRoot, func(i int) string { return tokens[i].light }},
		{"dark_when_the_dark_theme_is_chosen", darkTheme, func(i int) string { return tokens[i].dark }},
		{"light_when_the_light_theme_is_chosen", lightTheme, func(i int) string { return tokens[i].light }},
	}
	for _, m := range modes {
		t.Run("the_11_tokens_"+m.name, func(t *testing.T) {
			props := customProps(ds, m.in)
			for i, tok := range tokens {
				if got := strings.ToLower(props[tok.name]); got != m.want(i) {
					t.Errorf("%s in %q is %q, want %s", tok.name, m.in, props[tok.name], m.want(i))
				}
			}
			for name, value := range props {
				known := slices.ContainsFunc(tokens, func(tok struct{ name, light, dark string }) bool { return tok.name == name })
				if !known && colourLiteral.MatchString(unquoted(value)) {
					t.Errorf("%s: %q in %q is a colour token decisions/0013 does not name", name, value, m.in)
				}
			}
		})
	}

	t.Run("no_colour_literal_outside_the_tokens", func(t *testing.T) {
		for _, d := range ds {
			isToken := slices.ContainsFunc(tokens, func(tok struct{ name, light, dark string }) bool { return tok.name == d.prop })
			if isToken && slices.ContainsFunc([][]string{{":root"}, lightRoot, darkTheme, lightTheme}, func(in []string) bool { return slices.Equal(d.in, in) }) {
				continue
			}
			if m := colourLiteral.FindString(unquoted(d.value)); m != "" {
				t.Errorf("%s { %s: %s }: %q is a colour literal; use a token", strings.Join(d.in, " "), d.prop, d.value, m)
			}
		}
	})
}

// textStyles are the six text styles of the foundations page, as custom
// properties named after them, each a font shorthand.
var textStyles = []string{"--display", "--title", "--ui", "--ui-small", "--body", "--small"}

// pixelStyles are the text styles set in the pixel font; the others are Karla.
var pixelStyles = []string{"--display", "--title", "--ui", "--ui-small"}

// TestStyleFonts: monogram and Karla are @font-face rules over the embedded
// files, the six text styles are custom properties in :root, each in its
// font (how they compute, e2e/foundations.test.ts measures in the browser).
func TestStyleFonts(t *testing.T) {
	ds := styleDecls(t)

	t.Run("font_face_for_monogram_and_karla_from_fonts", func(t *testing.T) {
		srcs := map[string][]string{}
		var family string
		for _, d := range ds {
			if len(d.in) != 1 || d.in[0] != "@font-face" {
				continue
			}
			switch d.prop {
			case "font-family":
				family = strings.Trim(d.value, `"'`)
			case "src":
				srcs[family] = append(srcs[family], d.value)
			}
		}
		for _, c := range []struct {
			family string
			want   [][2]string // file and format, any one of them
		}{
			{"monogram", [][2]string{{"fonts/monogram-extended.ttf", "truetype"}, {"fonts/monogram-extended.woff2", "woff2"}}},
			{"Karla", [][2]string{{"fonts/karla.woff2", "woff2"}}},
		} {
			found := false
			for _, src := range srcs[c.family] {
				for _, w := range c.want {
					if strings.Contains(src, w[0]) && strings.Contains(src, `format("`+w[1]+`")`) {
						found = true
					}
				}
			}
			if !found {
				t.Errorf("no @font-face { font-family: %q; src: url(...) format(...) } of %v: %q", c.family, c.want, srcs[c.family])
			}
		}
	})

	t.Run("the_six_text_styles_are_custom_properties_in_root", func(t *testing.T) {
		props := customProps(ds, []string{":root"})
		for _, name := range textStyles {
			if props[name] == "" {
				t.Errorf("no %s in :root: want the text style as a font shorthand", name)
			}
		}
	})
}

// TestStylePixelFont: the pixel styles are set in monogram, body and small in
// Karla, and nothing names the font monogram replaced.
func TestStylePixelFont(t *testing.T) {
	ds := styleDecls(t)
	props := customProps(ds, []string{":root"})
	for _, name := range textStyles {
		family := "Karla"
		if slices.Contains(pixelStyles, name) {
			family = "monogram"
		}
		if !strings.Contains(props[name], `"`+family+`"`) {
			t.Errorf("%s is %q, want it set in %q", name, props[name], family)
		}
	}
	for _, d := range ds {
		if strings.Contains(strings.ToLower(d.value), "pixelify") {
			t.Errorf("%s { %s: %s } still names Pixelify Sans", strings.Join(d.in, " "), d.prop, d.value)
		}
	}
}

// TestMonogramFile: monogram-extended is embedded, as ttf or woff2, with the
// CC0 note that lets the repo hold it.
func TestMonogramFile(t *testing.T) {
	files := Files()
	t.Run("monogram_extended_is_embedded", func(t *testing.T) {
		b, err := fs.ReadFile(files, "fonts/monogram-extended.ttf")
		magic := "\x00\x01\x00\x00"
		if err != nil {
			b, err = fs.ReadFile(files, "fonts/monogram-extended.woff2")
			magic = "wOF2"
		}
		if err != nil {
			t.Fatalf("Files() has no fonts/monogram-extended.ttf or .woff2: %v", err)
		}
		if len(b) < 1024 || string(b[:4]) != magic {
			t.Errorf("monogram-extended: %d bytes, starts %q, want %q", len(b), b[:min(4, len(b))], magic)
		}
	})
	t.Run("monogram_has_its_cc0_text", func(t *testing.T) {
		b, err := fs.ReadFile(files, "fonts/monogram-CC0.txt")
		if err != nil {
			t.Fatalf("Files() has no fonts/monogram-CC0.txt: %v", err)
		}
		text := strings.ToLower(string(b))
		if !strings.Contains(text, "monogram") || !(strings.Contains(text, "creative commons zero") || strings.Contains(text, "cc0")) {
			t.Errorf("monogram-CC0.txt does not read as monogram's CC0 note")
		}
	})
}

// TestStyleSpacing: the three spaces of the foundations page, s m l.
func TestStyleSpacing(t *testing.T) {
	props := customProps(styleDecls(t), []string{":root"})
	for _, c := range []struct{ name, want string }{
		{"--space-s", "8px"},
		{"--space-m", "16px"},
		{"--space-l", "24px"},
	} {
		if got := props[c.name]; got != c.want {
			t.Errorf("%s in :root is %q, want %s", c.name, got, c.want)
		}
	}
}

// TestFontFiles: Karla is a woff2 file under static/fonts/, each
// with its OFL licence beside it (decisions/0013): a free font, so the repo
// may hold it.
func TestFontFiles(t *testing.T) {
	files := Files()
	for _, c := range []struct{ font, licence, family string }{
		{"fonts/karla.woff2", "fonts/karla-OFL.txt", "karla"},
	} {
		t.Run(c.family+"_is_a_woff2", func(t *testing.T) {
			b, err := fs.ReadFile(files, c.font)
			if err != nil {
				t.Fatalf("Files() has no %s: %v", c.font, err)
			}
			if len(b) < 1024 || string(b[:4]) != "wOF2" {
				t.Errorf("%s: %d bytes, starts %q, want a woff2 (wOF2)", c.font, len(b), b[:min(4, len(b))])
			}
		})
		t.Run(c.family+"_has_its_ofl_text", func(t *testing.T) {
			b, err := fs.ReadFile(files, c.licence)
			if err != nil {
				t.Fatalf("Files() has no %s: %v", c.licence, err)
			}
			text := strings.ToLower(string(b))
			if !strings.Contains(text, "sil open font license") || !strings.Contains(text, c.family) {
				t.Errorf("%s does not read as the SIL Open Font License of %s", c.licence, c.family)
			}
		})
	}
}
