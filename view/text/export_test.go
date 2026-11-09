package text

import (
	"bytes"
	"testing"

	"burk/domain/model"
	"burk/domain/service"
)

// sampleSteps is a plan with every outcome: a new file, one already there, a
// conflict with the asset the manifest gives the file to, and a conflict
// with a file burk did not export.
var sampleSteps = []service.Step{
	{Outcome: service.OutcomeNew, File: "images/door.png",
		Asset: model.NewAsset("assets/kenney.zip", "Sprites/door.png", 120)},
	{Outcome: service.OutcomeThere, File: "audio/click.ogg",
		Asset: model.NewAsset("assets/kenney.zip!/Extra/bonus.zip", "click.ogg", 9)},
	{Outcome: service.OutcomeConflict, File: "images/door.png",
		Asset: model.NewAsset("assets/other.zip", "Sprites/door.png", 80),
		Owner: "assets/kenney.zip!/Sprites/door.png"},
	{Outcome: service.OutcomeConflict, File: "audio/rain.wav",
		Asset: model.NewAsset("assets/sounds", "rain.wav", 44)},
}

// TestExport compares burk export's output with the golden files in
// testdata/, in plain text and in json.
func TestExport(t *testing.T) {
	cases := []struct {
		name   string
		render func(*bytes.Buffer) error
		golden string
	}{
		{"export_prints_one_line_per_step_outcome_file_id_locator_and_a_conflict_s_owner",
			func(b *bytes.Buffer) error { return Export(b, sampleSteps) }, "export.txt"},
		{"export_json_is_one_document_with_the_game_the_dry_run_and_the_steps",
			func(b *bytes.Buffer) error { return ExportJSON(b, "demo", true, sampleSteps) }, "export.json"},
		{"export_json_of_no_steps_has_an_empty_list",
			func(b *bytes.Buffer) error { return ExportJSON(b, "demo", false, nil) }, "export_empty.json"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var got bytes.Buffer
			if err := c.render(&got); err != nil {
				t.Fatalf("render: %v", err)
			}
			golden(t, c.golden, got.Bytes())
		})
	}
}
