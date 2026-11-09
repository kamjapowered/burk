package probe

import (
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"strconv"
	"strings"

	"burk/domain/model"
)

// svgHead bounds how far into an svg its root element is looked for: past
// the xml declaration, comments and a doctype, it opens the file.
const svgHead = 256 << 10

// svgSize reads the size an svg's root element declares: its width and
// height in px or unitless, else its viewBox. other units (%, mm, em) need a
// viewport or a dpi to mean pixels, so they fall back to the viewBox.
func svgSize(r io.Reader) (model.Meta, error) {
	d := xml.NewDecoder(io.LimitReader(r, svgHead))
	d.Strict = false // illustrator's svgs use entities their doctype declares
	d.CharsetReader = func(_ string, in io.Reader) (io.Reader, error) { return in, nil }
	for {
		tok, err := d.Token()
		if err != nil {
			if errors.Is(err, io.EOF) {
				return model.Meta{}, errors.New("no svg element")
			}
			return model.Meta{}, err
		}
		el, ok := tok.(xml.StartElement)
		if !ok {
			continue
		}
		if el.Name.Local != "svg" {
			return model.Meta{}, fmt.Errorf("the root element is %s, not svg", el.Name.Local)
		}
		return svgRootSize(el.Attr)
	}
}

// svgRootSize reads the size from the svg element's attributes. an svg that
// declares neither a size in px nor a viewBox is still a readable svg: its
// size is unknown, so it gets no metadata and no error. a viewBox that is
// there but unreadable is an error.
func svgRootSize(attrs []xml.Attr) (model.Meta, error) {
	var width, height, viewBox string
	hasViewBox := false
	for _, a := range attrs {
		switch a.Name.Local {
		case "width":
			width = a.Value
		case "height":
			height = a.Value
		case "viewBox":
			viewBox = a.Value
			hasViewBox = true
		}
	}
	w, wok := svgLength(width)
	h, hok := svgLength(height)
	if wok && hok {
		return model.Meta{Width: w, Height: h}, nil
	}
	if !hasViewBox {
		return model.Meta{}, nil
	}
	f := strings.FieldsFunc(viewBox, func(r rune) bool { return r == ',' || r == ' ' || r == '\t' || r == '\n' || r == '\r' })
	if len(f) != 4 {
		return model.Meta{}, fmt.Errorf("a viewBox of %q", viewBox)
	}
	w, wok = svgLength(f[2])
	h, hok = svgLength(f[3])
	if !wok || !hok {
		return model.Meta{}, fmt.Errorf("a viewBox of %q", viewBox)
	}
	return model.Meta{Width: w, Height: h}, nil
}

// svgLength reads a length in px or unitless, rounded to whole pixels.
func svgLength(s string) (int, bool) {
	s = strings.TrimSuffix(strings.TrimSpace(s), "px")
	v, err := strconv.ParseFloat(s, 64)
	if err != nil || v <= 0 || v > math.MaxInt32 {
		return 0, false
	}
	n := int(math.Round(v))
	return n, n > 0
}
