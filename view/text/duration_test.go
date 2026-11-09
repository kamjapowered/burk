package text

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"burk/domain/model"
)

func TestDurationText(t *testing.T) {
	// each case is a sound of ms milliseconds: burk search's line and burk
	// info's duration line must both print want, never a float's noise.
	cases := []struct {
		name string
		ms   int64
		want string
	}{
		{"hundredths_of_a_second_print_as_written", 3970, "3.97s"},
		{"a_whole_second_prints_without_a_point", 2000, "2s"},
		{"under_a_second_keeps_its_leading_zero", 420, "0.42s"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			a := sampleSound
			a.Duration = time.Duration(c.ms) * time.Millisecond
			var search, info bytes.Buffer
			if err := Search(&search, model.Page{Total: 1, Hits: []model.Hit{{Asset: a, PackName: "p"}}}); err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(search.String(), "  "+c.want+"  ") {
				t.Errorf("Search of a %d ms sound printed %q, want %s", c.ms, search.String(), c.want)
			}
			if err := Asset(&info, model.AssetInfo{Asset: a}); err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(info.String(), "\nduration  "+c.want+"\n") {
				t.Errorf("Asset of a %d ms sound printed %q, want duration  %s", c.ms, info.String(), c.want)
			}
		})
	}
}
