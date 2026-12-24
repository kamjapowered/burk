package cmd

import (
	"strings"
	"testing"
)

func TestShortlistErrors(t *testing.T) {
	// each case runs burk shortlist with args after creating the open doors
	// and the closed old: it must fail, print nothing on stdout, say each of
	// want, and leave shortlists.json as it was.
	cases := []struct {
		name string
		args []string
		root bool
		want []string
	}{
		{"create_with_an_unknown_id_says_to_run_burk_search",
			[]string{"create", "new", doorID, "nosuchid00"}, true, []string{"nosuchid00", "burk search"}},
		{"create_without_an_id_says_to_run_burk_search",
			[]string{"create", "new"}, true, []string{"burk search"}},
		{"create_with_an_invalid_name_names_it",
			[]string{"create", "New/List", doorID}, true, []string{`"New/List"`}},
		{"create_with_a_used_name_is_refused",
			[]string{"create", "doors", clickID}, true, []string{"doors", "burk shortlist"}},
		{"show_of_an_unknown_shortlist_says_to_list_them",
			[]string{"show", "dragons"}, true, []string{"dragons", "burk shortlist list"}},
		{"decide_on_an_unknown_shortlist_says_to_list_them",
			[]string{"decide", "dragons", "--pick", doorID}, false, []string{"dragons", "burk shortlist list"}},
		{"decide_on_a_closed_shortlist_is_refused",
			[]string{"decide", "old", "--pick", doorID}, false, []string{"old", "closed", "burk shortlist"}},
		{"decide_on_an_unknown_item_says_to_show_the_shortlist",
			[]string{"decide", "doors", "--pick", rainID}, false, []string{rainID, "burk shortlist show doors"}},
		{"decide_with_no_flag_names_the_flags",
			[]string{"decide", "doors"}, false, []string{"--pick", "--reject", "--reset"}},
		{"decide_with_an_id_picked_and_rejected_is_refused",
			[]string{"decide", "doors", "--pick", doorID, "--reject", doorID}, false, []string{doorID}},
		{"close_of_an_unknown_shortlist_says_to_list_them",
			[]string{"close", "dragons"}, false, []string{"dragons", "burk shortlist list"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			home := isolate(t)
			root := writeLicenceRoot(t, home)
			shortlist(t, "create", "doors", doorID, "--root", root)
			shortlist(t, "create", "old", doorID, "--root", root)
			shortlist(t, "close", "old")
			before := shortlistsFile(t, home)
			args := append([]string{"shortlist"}, c.args...)
			if c.root {
				args = append(args, "--root", root)
			}
			out, err := run(t, args...)
			if err == nil {
				t.Fatalf("burk %s succeeded, printing %q", strings.Join(args, " "), out)
			}
			if out != "" {
				t.Errorf("printed %q on stdout, want nothing", out)
			}
			for _, w := range c.want {
				if !strings.Contains(err.Error(), w) {
					t.Errorf("said %q, want it to say %s", err, w)
				}
			}
			if after := shortlistsFile(t, home); after != before {
				t.Errorf("a failed command changed shortlists.json to\n%s", after)
			}
		})
	}
}
