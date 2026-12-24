package probe

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"io"
)

// infoKeys are the LIST/INFO entries kept, by their ids.
var infoKeys = map[string]string{"INAM": "title", "IART": "artist", "ICMT": "comment", "IGNR": "genre", "IKEY": "keywords"}

// bextDescription is the length of a bext chunk's first field.
const bextDescription = 256

// wavChunk reads the chunk called id, n bytes and their padding, keeping the
// text of those that hold tags. a chunk the file ends inside of gives
// nothing.
func wavChunk(r io.Reader, id string, n int64, tags textTags) error {
	if id != "LIST" && id != "bext" && id != "iXML" {
		return skip(r, n+n%2)
	}
	body, err := io.ReadAll(io.LimitReader(r, min(n, maxBlock)))
	if err != nil {
		return err
	}
	if int64(len(body)) < min(n, maxBlock) {
		return errTruncated
	}
	switch id {
	case "LIST":
		infoTags(body, tags)
	case "bext":
		if len(body) >= bextDescription {
			tags.set("description", cText(body[:bextDescription]))
		}
	case "iXML":
		ixmlTags(body, tags)
	}
	return skip(r, n-int64(len(body))+n%2)
}

// infoTags reads a LIST chunk's entries when it is an INFO list, up to the
// first that overruns it.
func infoTags(list []byte, tags textTags) {
	if len(list) < 4 || string(list[:4]) != "INFO" {
		return
	}
	for b := list[4:]; len(b) >= 8; {
		n := int64(binary.LittleEndian.Uint32(b[4:8]))
		if n > int64(len(b)-8) {
			return
		}
		if key, ok := infoKeys[string(b[:4])]; ok {
			tags.set(key, cText(b[8:8+n]))
		}
		b = b[min(8+n+n%2, int64(len(b))):]
	}
}

// ixmlTags reads the category, subcategory and notes of an iXML document,
// from its USER element or from the top level: libraries write either. a
// document that does not parse gives nothing.
func ixmlTags(body []byte, tags textTags) {
	type fields struct {
		Category    string `xml:"CATEGORY"`
		Subcategory string `xml:"SUBCATEGORY"`
		Note        string `xml:"NOTE"`
		Notes       string `xml:"NOTES"`
	}
	var doc struct {
		User fields `xml:"USER"`
		fields
	}
	if err := xml.NewDecoder(bytes.NewReader(bytes.TrimRight(body, "\x00"))).Decode(&doc); err != nil {
		return
	}
	for _, f := range []fields{doc.User, doc.fields} {
		tags.set("category", f.Category)
		tags.set("subcategory", f.Subcategory)
		tags.set("notes", f.Notes)
		tags.set("notes", f.Note)
	}
}
