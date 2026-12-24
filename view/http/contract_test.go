package http_test

import (
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// missingFields returns what api.ts (tsSrc) lacks of the json shapes in
// api.go (goSrc): each exported struct type must be an interface of the same
// name, and each of its json fields a property of that interface, optional
// or not. it says "T" for a missing interface, "T.field" for a missing field.
func missingFields(t *testing.T, goSrc, tsSrc string) []string {
	t.Helper()
	f, err := parser.ParseFile(token.NewFileSet(), "api.go", goSrc, 0)
	if err != nil {
		t.Fatalf("parse api.go: %v", err)
	}
	var missing []string
	for _, decl := range f.Decls {
		gen, ok := decl.(*ast.GenDecl)
		if !ok || gen.Tok != token.TYPE {
			continue
		}
		for _, spec := range gen.Specs {
			ts := spec.(*ast.TypeSpec)
			st, ok := ts.Type.(*ast.StructType)
			if !ok || !ts.Name.IsExported() {
				continue
			}
			props, ok := tsInterface(tsSrc, ts.Name.Name)
			if !ok {
				missing = append(missing, ts.Name.Name)
				continue
			}
			for _, field := range jsonFields(st) {
				if !props[field] {
					missing = append(missing, ts.Name.Name+"."+field)
				}
			}
		}
	}
	return missing
}

// jsonFields are the names encoding/json gives st's exported fields.
func jsonFields(st *ast.StructType) []string {
	var names []string
	for _, field := range st.Fields.List {
		tag := ""
		if field.Tag != nil {
			tag, _ = strconv.Unquote(field.Tag.Value)
		}
		name, _, _ := strings.Cut(reflect.StructTag(tag).Get("json"), ",")
		if name == "-" {
			continue
		}
		for _, id := range field.Names {
			if !id.IsExported() {
				continue
			}
			if name != "" {
				names = append(names, name)
			} else {
				names = append(names, id.Name)
			}
		}
	}
	return names
}

var tsProp = regexp.MustCompile(`^\s*(?:readonly\s+)?["']?([A-Za-z_$][\w$]*)["']?\??\s*:`)

// tsInterface returns the properties of `export interface name { … }` in
// src, one per line; false when src has no such interface.
func tsInterface(src, name string) (map[string]bool, bool) {
	start := regexp.MustCompile(`(?m)^export interface ` + regexp.QuoteMeta(name) + `\s*\{`).FindStringIndex(src)
	if start == nil {
		return nil, false
	}
	body := src[start[1]:]
	depth := 1
	for i, c := range body {
		switch c {
		case '{':
			depth++
		case '}':
			depth--
		}
		if depth == 0 {
			body = body[:i]
			break
		}
	}
	props := map[string]bool{}
	for _, line := range strings.Split(body, "\n") {
		for _, part := range strings.Split(line, ";") {
			if m := tsProp.FindStringSubmatch(part); m != nil {
				props[m[1]] = true
			}
		}
	}
	return props, true
}

// TestContract is the promise of docs/architecture.md (serving): every json
// field in view/http/api.go is in view/ui/src/api.ts.
func TestContract(t *testing.T) {
	const goSrc = "package http\n" +
		"type Hit struct {\n" +
		"	ID string `json:\"id\"`\n" +
		"	PackName string `json:\"pack_name,omitempty\"`\n" +
		"	Secret string `json:\"-\"`\n" +
		"	hidden string\n" +
		"	Width int\n" +
		"}\n" +
		"type Page struct {\n" +
		"	Total int `json:\"total\"`\n" +
		"}\n" +
		"type local struct { X int `json:\"x\"` }\n"
	cases := []struct {
		name, ts string
		want     []string
	}{
		{"every_field_present_passes", `export interface Hit {
  id: string;
  pack_name?: string;
  Width: number;
}
export interface Page { total: number; }
`, nil},
		{"a_field_missing_from_api_ts_fails", `export interface Hit {
  id: string;
  Width: number;
}
export interface Page { total: number; }
`, []string{"Hit.pack_name"}},
		{"a_shape_missing_from_api_ts_fails", `export interface Hit {
  id: string;
  pack_name?: string;
  Width: number;
}
`, []string{"Page"}},
		{"a_field_of_another_interface_does_not_count", `export interface Hit {
  id: string;
  Width: number;
}
export interface Page { total: number; pack_name: string; }
`, []string{"Hit.pack_name"}},
		{"a_field_only_in_a_comment_does_not_count", `export interface Hit {
  id: string;
  // pack_name is left out
  Width: number;
}
export interface Page { total: number; }
`, []string{"Hit.pack_name"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := missingFields(t, goSrc, c.ts); !slices.Equal(got, c.want) {
				t.Errorf("missing %q, want %q", got, c.want)
			}
		})
	}

}

// tsOnly are the interfaces of api.ts that are no json shape of api.go:
// SearchQuery is the search bar's, sent as url parameters.
var tsOnly = []string{"SearchQuery"}

// narrowed are the properties api.ts types more tightly than api.go can, and
// exactly how.
var narrowed = map[string]string{
	"ExportStep.outcome": `"new" | "already there" | "conflict"`,
}

// tsField is a property of a typescript interface.
type tsField struct {
	typ      string
	optional bool
}

var (
	tsDecl    = regexp.MustCompile(`(?m)^export interface (\w+)([^{\n]*)\{`)
	tsComment = regexp.MustCompile(`(?s)//[^\n]*|/\*.*?\*/`)
	tsMember  = regexp.MustCompile(`^(?:readonly\s+)?([A-Za-z_$][\w$]*)(\?)?\s*:\s*(.+?),?$`)
)

// tsShapes are src's exported interfaces, their properties flat: one per
// line or ";".
func tsShapes(src string) map[string]map[string]tsField {
	src = tsComment.ReplaceAllString(src, "")
	shapes := map[string]map[string]tsField{}
	for _, m := range tsDecl.FindAllStringSubmatchIndex(src, -1) {
		body, _, _ := strings.Cut(src[m[1]:], "}")
		props := map[string]tsField{}
		for _, part := range strings.FieldsFunc(body, func(r rune) bool { return r == ';' || r == '\n' }) {
			if p := tsMember.FindStringSubmatch(strings.TrimSpace(part)); p != nil {
				props[p[1]] = tsField{typ: strings.Join(strings.Fields(p[3]), " "), optional: p[2] == "?"}
			}
		}
		shapes[src[m[2]:m[3]]] = props
	}
	return shapes
}

// tsType is the typescript type of the json encoding/json writes for e.
func tsType(e ast.Expr) string {
	switch x := e.(type) {
	case *ast.Ident:
		switch x.Name {
		case "string":
			return "string"
		case "bool":
			return "boolean"
		case "int", "int8", "int16", "int32", "int64", "uint", "uint8", "uint16", "uint32", "uint64", "float32", "float64":
			return "number"
		}
		return x.Name
	case *ast.ArrayType:
		return tsType(x.Elt) + "[]"
	case *ast.MapType:
		return "Record<" + tsType(x.Key) + ", " + tsType(x.Value) + ">"
	case *ast.StarExpr:
		return tsType(x.X) + " | null"
	}
	return fmt.Sprintf("unsupported %T", e)
}

// mismatches is every way api.ts (tsSrc) and the exported structs of api.go
// (goSrc) disagree: a shape or field on one side only, a type, or
// optionality: omitempty is "?", and only that. a nil pointer left out is
// never null.
func mismatches(t *testing.T, goSrc, tsSrc string) []string {
	t.Helper()
	f, err := parser.ParseFile(token.NewFileSet(), "api.go", goSrc, 0)
	if err != nil {
		t.Fatalf("parse api.go: %v", err)
	}
	shapes := tsShapes(tsSrc)
	var out []string
	seen := map[string]bool{}
	for _, decl := range f.Decls {
		gen, ok := decl.(*ast.GenDecl)
		if !ok || gen.Tok != token.TYPE {
			continue
		}
		for _, spec := range gen.Specs {
			decl := spec.(*ast.TypeSpec)
			st, ok := decl.Type.(*ast.StructType)
			if !ok || !decl.Name.IsExported() {
				continue
			}
			name := decl.Name.Name
			seen[name] = true
			props, ok := shapes[name]
			if !ok {
				out = append(out, name+": not in api.ts")
				continue
			}
			fields := map[string]bool{}
			for _, field := range st.Fields.List {
				if len(field.Names) == 0 {
					out = append(out, name+": embedded field, not checked")
					continue
				}
				tag := ""
				if field.Tag != nil {
					tag, _ = strconv.Unquote(field.Tag.Value)
				}
				key, opts, _ := strings.Cut(reflect.StructTag(tag).Get("json"), ",")
				if key == "-" {
					continue
				}
				options := strings.Split(opts, ",")
				omit := slices.Contains(options, "omitempty") || slices.Contains(options, "omitzero")
				for _, id := range field.Names {
					if !id.IsExported() {
						continue
					}
					k := key
					if k == "" {
						k = id.Name
					}
					fields[k] = true
					at := name + "." + k
					got, ok := props[k]
					if !ok {
						out = append(out, at+": not in api.ts")
						continue
					}
					want := tsType(field.Type)
					if omit {
						want = strings.TrimSuffix(want, " | null")
					}
					if n, ok := narrowed[at]; ok && want == "string" {
						want = n
					}
					if got.typ != want {
						out = append(out, at+": type "+got.typ+", want "+want)
					}
					if got.optional != omit {
						out = append(out, fmt.Sprintf("%s: optional %v, want %v", at, got.optional, omit))
					}
				}
			}
			for k := range props {
				if !fields[k] {
					out = append(out, name+"."+k+": not in api.go")
				}
			}
		}
	}
	for name := range shapes {
		if !seen[name] && !slices.Contains(tsOnly, name) {
			out = append(out, name+": not in api.go")
		}
	}
	slices.Sort(out)
	return out
}

func TestContractTypes(t *testing.T) {
	const goSrc = "package http\n" +
		"type Hit struct {\n" +
		"	ID string `json:\"id\"`\n" +
		"	Size int64 `json:\"size\"`\n" +
		"	OK bool `json:\"ok,omitempty\"`\n" +
		"	Tags []Tag `json:\"tags,omitempty\"`\n" +
		"	Counts map[string]int `json:\"counts\"`\n" +
		"	Licence *Tag `json:\"licence\"`\n" +
		"	Candidates *[]string `json:\"candidates,omitempty\"`\n" +
		"}\n" +
		"type Tag struct { Word string `json:\"word\"` }\n"
	const good = `export interface Hit {
  id: string; // the id
  size: number;
  ok?: boolean;
  tags?: Tag[];
  counts: Record<string, number>;
  licence: Tag | null;
  candidates?: string[];
}
export interface Tag { word: string; }
export interface SearchQuery { q: string; }
`
	change := func(from, to string) string { return strings.Replace(good, from, to, 1) }
	cases := []struct {
		name, ts string
		want     []string
	}{
		{"a_mirror_passes", good, nil},
		{"a_wrong_scalar", change("size: number", "size: string"), []string{"Hit.size: type string, want number"}},
		{"a_wrong_boolean", change("ok?: boolean", "ok?: string"), []string{"Hit.ok: type string, want boolean"}},
		{"a_slice_typed_as_one", change("Tag[]", "Tag"), []string{"Hit.tags: type Tag, want Tag[]"}},
		{"a_wrong_nested_name", change("Tag[]", "Hit[]"), []string{"Hit.tags: type Hit[], want Tag[]"}},
		{"a_wrong_map_value", change("string, number>", "string, string>"), []string{"Hit.counts: type Record<string, string>, want Record<string, number>"}},
		{"a_pointer_not_nullable", change("Tag | null", "Tag"), []string{"Hit.licence: type Tag, want Tag | null"}},
		{"a_missing_question_mark", change("ok?:", "ok:"), []string{"Hit.ok: optional false, want true"}},
		{"a_question_mark_too_many", change("size:", "size?:"), []string{"Hit.size: optional true, want false"}},
		{"an_extra_field_in_ts", change("word: string;", "word: string; extra: string;"), []string{"Tag.extra: not in api.go"}},
		{"an_extra_field_in_go", change("  size: number;\n", ""), []string{"Hit.size: not in api.ts"}},
		{"an_extra_shape_in_ts", good + "export interface Stray { a: string; }\n", []string{"Stray: not in api.go"}},
		{"an_extra_shape_in_go", change("export interface Tag { word: string; }\n", ""), []string{"Tag: not in api.ts"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := mismatches(t, goSrc, c.ts); !slices.Equal(got, c.want) {
				t.Errorf("mismatches %q, want %q", got, c.want)
			}
		})
	}

	t.Run("api_ts_and_api_go_agree", func(t *testing.T) {
		goSrc, err := os.ReadFile("api.go")
		if err != nil {
			t.Fatal(err)
		}
		tsSrc, err := os.ReadFile(filepath.Join("..", "ui", "src", "api.ts"))
		if err != nil {
			t.Fatalf("read view/ui/src/api.ts: %v", err)
		}
		for _, m := range mismatches(t, string(goSrc), string(tsSrc)) {
			t.Error(m)
		}
	})
}

// The shortlist API shapes are included in the automatically checked contract.
func TestShortlistContractShapes(t *testing.T) {
	goSrc, err := os.ReadFile("api.go")
	if err != nil {
		t.Fatal(err)
	}
	tsSrc, err := os.ReadFile(filepath.Join("..", "ui", "src", "api.ts"))
	if err != nil {
		t.Fatal(err)
	}
	shapes := tsShapes(string(tsSrc))
	for _, name := range []string{"ShortlistSummary", "ShortlistItem", "ShortlistDetail", "ShortlistsResponse", "ShortlistResponse", "ShortlistDecision"} {
		if _, ok := shapes[name]; !ok {
			t.Errorf("missing interface %s", name)
		}
		if !strings.Contains(string(goSrc), "type "+name+" struct") {
			t.Errorf("missing Go shape %s", name)
		}
	}
	for _, mismatch := range mismatches(t, string(goSrc), string(tsSrc)) {
		t.Error(mismatch)
	}
}
