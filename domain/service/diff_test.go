package service_test

import (
	"slices"
	"testing"

	"burk/domain/model"
	"burk/domain/port"
	"burk/domain/service"
)

func file(path string, size int64, crc uint32) port.Entry {
	return port.Entry{Path: path, Size: size, CRC32: crc}
}

func TestDiff(t *testing.T) {
	cases := []struct {
		name     string
		old, new []port.Entry
		want     model.PackDiff
	}{
		{"a_file_only_the_new_pack_holds_is_added",
			nil, []port.Entry{file("a.png", 3, 1)},
			model.PackDiff{Added: []model.DiffFile{{Path: "a.png", Size: 3}}}},
		{"a_file_only_the_old_pack_holds_is_removed",
			[]port.Entry{file("a.png", 3, 1)}, nil,
			model.PackDiff{Removed: []model.DiffFile{{Path: "a.png", Size: 3}}}},
		{"another_size_is_changed",
			[]port.Entry{file("a.png", 3, 1)}, []port.Entry{file("a.png", 4, 1)},
			model.PackDiff{Changed: []model.ChangedFile{{Path: "a.png", OldSize: 3, NewSize: 4}}}},
		{"the_same_size_with_another_crc32_is_changed",
			[]port.Entry{file("a.png", 3, 1)}, []port.Entry{file("a.png", 3, 2)},
			model.PackDiff{Changed: []model.ChangedFile{{Path: "a.png", OldSize: 3, NewSize: 3}}}},
		{"identical_packs_only_count_unchanged_files",
			[]port.Entry{file("a", 1, 1), file("b", 2, 2)}, []port.Entry{file("b", 2, 2), file("a", 1, 1)},
			model.PackDiff{Unchanged: 2}},
		{"two_empty_packs_differ_in_nothing",
			nil, nil, model.PackDiff{}},
		{"a_renamed_file_is_one_removed_and_one_added",
			[]port.Entry{file("old.png", 3, 1)}, []port.Entry{file("new.png", 3, 1)},
			model.PackDiff{
				Added:   []model.DiffFile{{Path: "new.png", Size: 3}},
				Removed: []model.DiffFile{{Path: "old.png", Size: 3}},
			}},
		{"every_list_is_sorted_by_path_in_byte_order_whatever_the_input_order",
			[]port.Entry{file("r/b", 1, 1), file("c/b", 1, 1), file("r/a", 1, 1), file("c/a", 1, 1), file("R", 1, 1)},
			[]port.Entry{file("n/b", 1, 1), file("c/a", 1, 2), file("n/a", 1, 1), file("c/b", 1, 2), file("N", 1, 1)},
			model.PackDiff{
				Added:   []model.DiffFile{{Path: "N", Size: 1}, {Path: "n/a", Size: 1}, {Path: "n/b", Size: 1}},
				Removed: []model.DiffFile{{Path: "R", Size: 1}, {Path: "r/a", Size: 1}, {Path: "r/b", Size: 1}},
				Changed: []model.ChangedFile{{Path: "c/a", OldSize: 1, NewSize: 1}, {Path: "c/b", OldSize: 1, NewSize: 1}},
			}},
		{"files_of_a_nested_zip_are_compared_by_their_whole_path",
			[]port.Entry{file("inner.zip!/a", 1, 1), file("inner.zip!/gone", 2, 2), file("a", 1, 1)},
			[]port.Entry{file("inner.zip!/a", 1, 9), file("inner.zip!/new", 3, 3), file("a", 1, 1)},
			model.PackDiff{
				Added:     []model.DiffFile{{Path: "inner.zip!/new", Size: 3}},
				Removed:   []model.DiffFile{{Path: "inner.zip!/gone", Size: 2}},
				Changed:   []model.ChangedFile{{Path: "inner.zip!/a", OldSize: 1, NewSize: 1}},
				Unchanged: 1,
			}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, err := service.Diff(slices.Clone(c.old), slices.Clone(c.new))
			if err != nil {
				t.Fatalf("Diff: %v", err)
			}
			// an empty list may be nil or not: only what it holds counts.
			if !slices.Equal(got.Added, c.want.Added) || !slices.Equal(got.Removed, c.want.Removed) ||
				!slices.Equal(got.Changed, c.want.Changed) || got.Unchanged != c.want.Unchanged {
				t.Errorf("Diff = %+v, want %+v", got, c.want)
			}
		})
	}
}
