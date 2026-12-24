package http_test

import (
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

	t.Run("api_ts_mirrors_every_field_of_api_go", func(t *testing.T) {
		goSrc, err := os.ReadFile("api.go")
		if err != nil {
			t.Fatal(err)
		}
		tsSrc, err := os.ReadFile(filepath.Join("..", "ui", "src", "api.ts"))
		if err != nil {
			t.Fatalf("read view/ui/src/api.ts: %v", err)
		}
		if missing := missingFields(t, string(goSrc), string(tsSrc)); len(missing) > 0 {
			t.Errorf("view/ui/src/api.ts lacks %s: add each to its interface", strings.Join(missing, ", "))
		}
	})
}
