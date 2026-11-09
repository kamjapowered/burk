package service

import (
	"testing"

	"burk/domain/model"
	"burk/domain/port"
)

// pagingIndex is an index that records the query it was asked and answers
// page. what it does not override panics: Search needs no more.
type pagingIndex struct {
	port.Index
	asked model.Query
	page  model.Page
}

func (p *pagingIndex) Search(q model.Query) (model.Page, error) {
	p.asked = q
	return p.page, nil
}

func (p *pagingIndex) Packs() ([]model.Pack, error) {
	return []model.Pack{{Key: "assets/tiles.zip", Name: "tiles", Kind: model.PackZip, Path: "tiles.zip"}}, nil
}

// TestSearchPage: the use case hands the cursor to the index and its next
// back, the pack filter resolved alongside.
func TestSearchPage(t *testing.T) {
	cases := []struct{ name, pack, wantPack string }{
		{"after_reaches_the_index", "", ""},
		{"after_reaches_the_index_with_a_pack_filter", "tiles", "assets/tiles.zip"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			idx := &pagingIndex{page: model.Page{Total: 9, Next: "cursor-2"}}
			q := model.Query{Terms: []model.Term{{Word: "cell"}}, Limit: 3, After: "cursor-1"}
			page, err := NewIndex(nil, idx).Search(q, c.pack)
			if err != nil {
				t.Fatal(err)
			}
			if idx.asked.After != "cursor-1" || idx.asked.Pack != c.wantPack {
				t.Errorf("the index was asked after %q, pack %q, want cursor-1, %q", idx.asked.After, idx.asked.Pack, c.wantPack)
			}
			if page.Next != "cursor-2" {
				t.Errorf("next %q, want the index's cursor-2", page.Next)
			}
		})
	}
}
