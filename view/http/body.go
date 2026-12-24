package http

import (
	"encoding/json"
	"errors"
	"io"
)

// body is a json shape a write route takes.
type body interface {
	ShortlistDecision | TagEdit | Licence | PackTagEdit | ExportRequest | ThumbUpload
}

// decodeOne decodes the one json document dec reads into v, refusing
// anything after it: a body is one request, never two.
func decodeOne[T body](dec *json.Decoder, v *T) error {
	if err := dec.Decode(v); err != nil {
		return err
	}
	var rest json.RawMessage
	if err := dec.Decode(&rest); !errors.Is(err, io.EOF) {
		return errors.New("more after the json document: send one")
	}
	return nil
}
