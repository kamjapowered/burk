package http_test

import (
	"slices"
	"testing"

	"burk/domain/model"
)

func TestKindsContract(t *testing.T) {
	got := model.Kinds()
	want := []model.Kind{"image", "audio", "video", "font", "model", "archive", "other"}
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Errorf("technical kinds = %q, want %q", got, want)
	}
}
