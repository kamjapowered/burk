# architecture

one go binary: `burk serve` is a localhost server, every other command runs and exits. nothing runs in the background.

```
   me (browser)                 agents (terminal)
        │                              │
   view/ui  (ts, embedded)        cmd/  (cobra: flags, wiring)
        │ fetch /api, /raw, /thumb     │
   view/http  (net/http)          view/text  (plain text, --json)
        └──────────────┬───────────────┘
                 domain/service  ── through domain/port
                       │
   adapter/  store (sqlite+fts5) · packfs (zip, nested zip, dir) · probe
             thumb · conf · gamedir
```

## layers

    view/  ──►  domain/  ◄──  adapter/        cmd/ wires both

- `domain/` imports the stdlib and itself, minus `net/http`, `database/sql`, `archive/zip`, `os` and `os/exec`. `domain/arch_test.go` enforces it (`decisions/0001`).
- the domain sees packs only as `io/fs.FS`, so a zip, a nested zip and a folder are the same thing to it.
- `view/http` and `view/text` call the same services. neither holds logic the other lacks.

## dependencies

every dependency lives in one place. this is the allowlist, and nothing else:

| dependency | only in | for |
| --- | --- | --- |
| `github.com/spf13/cobra` | `cmd/` | commands, flags, help |
| `modernc.org/sqlite` and `database/sql` | `adapter/store/` | the index, fts5 |
| `archive/zip` | `adapter/packfs/` | reading packs |
| `image/*` decoders, audio headers | `adapter/probe/`, `adapter/thumb/` | metadata, thumbnails |
| `net/http` | `view/http/` | the browser's api |
| `encoding/json` to disk | `adapter/conf/`, `adapter/gamedir/` | config, licences, tags, shortlists, manifests |
| `os` env and home dir | `cmd/` | resolving paths. adapters get absolute paths |
| typescript `tsc` | `view/ui/`, locked in `package.json` and `bun.lock` | type-checking only (`decisions/0028`) |
| `three` and `@types/three` | `view/ui/src/viewer3d.ts` + `model_load.ts`, bundled into `view/ui/static/viewer3d.js`, locked in `package.json` and `bun.lock` | lazy 3d & animation viewer (`decisions/0031`) |
| monogram (cc0), karla (ofl) | `view/ui/static/fonts/` | the ui's fonts (`decisions/0013`, `decisions/0033`) |
| 1-bit pixel icons (cc0 svgs) | `view/ui/static/sprites/` | the toolbars' icons (`decisions/0033`) |
| `playwright-core` | `e2e/`, locked in `package.json` and `bun.lock` | browser checks (`decisions/0009`) |
| `archive/zip`, `image/*` writers | `testkit/` | synthetic packs; never imported by a non-test package, except `e2e/gen` |

a new library or format is a port in `domain/port/`, an implementation in `adapter/<name>/` and a line in `cmd/wire.go`. no other go modules and no image libraries.

## the command line

    burk search [terms] [--type K] [--pack P] [--tag W] [--limit N] [--after C] [--json]
    burk info <id|pack> [--json]
    burk packs [--unlicensed] [--json]
    burk licence <pack> [--file <path>] [--label <text>]
    burk tag <id|pack> <word>... [--remove]
    burk shortlist create|list|show|decide|close ...
    burk export <game> [<id>...] [--to <dir>] [--trim] [--trim-db N] [--dry-run] [--json]
    burk diff <old-pack> <new-pack> [--root <path>] [--json]
    burk pack-rename <old-key> <new-key> [--dry-run] [--json]
    burk index [--full] [--root <path>]
    burk serve [--addr 127.0.0.1:8095]

plain text is the default: one line per hit, columns two spaces apart, nothing decorative, so a hundred hits stay a few hundred tokens. errors go to stderr with a non-zero exit and say what to run next.

## serving

- `serve` binds loopback only and checks the `Host` header; writes accept only `application/json` (`decisions/0007`). the api takes a pack's key, never its name, as one escaped path segment.
- `POST /api/export` takes a game by name only and calls the same service as `burk export`, so every guard is the cli's. the api never restores a manifest.
- `/api/search` clamps `limit` to 2,000; the cli has no cap.
- serve keeps each zip on disk open, reopened when its size or mtime changes. a nested zip is read into memory on demand. the cli opens per command.
- `/raw/{id}`: a deflated entry cannot be read from the middle, so it is decompressed whole into an lru capped at 256 MB and served with `http.ServeContent`, which lets audio seek. svg is only ever shown through `<img>`, where its scripts do not run.
- `/thumb/{id}`: images with both sides up to 256 px are served as they are. larger ones are scaled nearest-neighbour and cached. a decode over 256 MB is refused before it starts, and two run at once.
- a pack's file is untrusted: `/raw` and `/thumb` answer with `Content-Security-Policy: sandbox; default-src 'none'`, so an svg or html file opened in a tab gets an opaque origin and runs no script. keep it on any new route that serves pack bytes. sprites get `default-src 'none'`, and the app's page allows only its own origin.
- `view/http/api.go` holds every json shape the browser reads. `view/ui/src/api.ts` mirrors them by hand, and `view/http/contract_test.go` fails when a field is missing.

## the browser app

typescript, no framework. `bun build` bundles `view/ui/src/main.ts` into `view/ui/static/app.js`, committed and embedded so `go build` needs no bun (`decisions/0005`). `viewer3d.ts`, with three.js, is a second bundle, `viewer3d.js`, that `app.js` loads when a model is first opened (`decisions/0031`). bun does not type-check; `just ts` does. the screens and their rules are in `docs/design.md`.

## export

the plan is a pure function in `domain/service` (selection, manifest, what is on disk) and is where its tests go.

## tests

- domain: table tests over `fstest.MapFS`. pack rules, kinds, ids, licence ranking and the export plan carry the weight.
- adapters: against zips and media built by `testkit/`. never a file from a real pack.
- store: a temp db. handlers: `httptest`. `view/text`: golden files.
- ts: `bun test` for the pure modules.
- browser: `e2e/gen` writes a synthetic root, `burk serve` runs on it, `just e2e` drives headless chromium, and firefox for the core flows: 8 files at once, one browser per file, within 60 s. screenshots are for the reviewer, never compared.
- `just real`: a read-only run against the real collection with time budgets. not in the gate. run it when a change touches indexing, search or serving.
