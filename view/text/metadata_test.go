package text

import (
	"bytes"
	"encoding/json"
	"maps"
	"strings"
	"testing"

	"burk/domain/model"
)

// sampleMetadata is what a tagged sound's file holds, its keys out of order.
var sampleMetadata = map[string]string{
	"title": "Door Slam", "category": "DOORS", "description": "a slammed door", "artist": "Ana",
}

// taggedSound is sampleSound with sampleMetadata.
func taggedSound() model.Asset {
	a := sampleSound
	a.Metadata = sampleMetadata
	return a
}

// infoText is what burk info prints of a.
func infoText(t *testing.T, a model.Asset) string {
	t.Helper()
	var b bytes.Buffer
	if err := Asset(&b, model.AssetInfo{Asset: a}); err != nil {
		t.Fatalf("Asset: %v", err)
	}
	return b.String()
}

// jsonAsset renders a document and returns the object pick takes from it.
func jsonAsset(t *testing.T, render func(*bytes.Buffer) error, pick func(map[string]any) any) map[string]any {
	t.Helper()
	var b bytes.Buffer
	if err := render(&b); err != nil {
		t.Fatalf("render: %v", err)
	}
	var doc map[string]any
	if err := json.Unmarshal(b.Bytes(), &doc); err != nil {
		t.Fatalf("unmarshal %q: %v", b.String(), err)
	}
	return pick(doc).(map[string]any)
}

func TestInfoMetadata(t *testing.T) {
	info := func(a model.Asset) map[string]any {
		return jsonAsset(t,
			func(b *bytes.Buffer) error { return AssetJSON(b, model.AssetInfo{Asset: a}) },
			func(d map[string]any) any { return d["asset"] })
	}
	t.Run("info_prints_a_meta_line_per_key_sorted_by_key_and_none_without_metadata", func(t *testing.T) {
		want := "meta.artist  Ana\nmeta.category  DOORS\nmeta.description  a slammed door\nmeta.title  Door Slam\n"
		got := infoText(t, taggedSound())
		if !strings.Contains(got, want) || strings.Count(got, "meta.") != len(sampleMetadata) {
			t.Errorf("Asset printed\n%s\nwant it to hold\n%s", got, want)
		}
		empty := sampleSound
		empty.Metadata = map[string]string{}
		if got := infoText(t, empty); strings.Contains(got, "meta") {
			t.Errorf("Asset of empty metadata printed\n%s\nwant no meta line", got)
		}
	})
	t.Run("info_json_holds_a_metadata_object_and_leaves_it_out_when_empty", func(t *testing.T) {
		md, _ := info(taggedSound())["metadata"].(map[string]any)
		got := map[string]string{}
		for k, v := range md {
			got[k], _ = v.(string)
		}
		if !maps.Equal(got, sampleMetadata) {
			t.Errorf("AssetJSON metadata = %q, want %q", got, sampleMetadata)
		}
		empty := sampleSound
		empty.Metadata = map[string]string{}
		if _, ok := info(empty)["metadata"]; ok {
			t.Error("AssetJSON of empty metadata has a metadata field, want none")
		}
	})
	t.Run("metadata_is_in_info_json_but_not_on_a_search_json_hit", func(t *testing.T) {
		if _, ok := info(taggedSound())["metadata"]; !ok {
			t.Error("AssetJSON has no metadata field")
		}
		hit := jsonAsset(t,
			func(b *bytes.Buffer) error {
				return SearchJSON(b, model.Page{Total: 1, Hits: []model.Hit{{Asset: taggedSound()}}})
			},
			func(d map[string]any) any { return d["hits"].([]any)[0] })
		if _, ok := hit["metadata"]; ok {
			t.Error("a SearchJSON hit has a metadata field, want search to stay compact")
		}
	})
}
