package store_test

import (
	"testing"

	"burk/adapter/store"
)

func TestModelMetadataSchema(t *testing.T) {
	t.Run("the_schema_that_indexes_3d_metadata_has_a_version_past_10", func(t *testing.T) {
		if store.Version <= 10 {
			t.Errorf("store.Version = %d, want it past 10: a cached index must rebuild to probe 3d files", store.Version)
		}
	})
}
