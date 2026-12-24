# 0001 — the layers, and every dependency in one package (2026-11-09, agreed)

**decision.** `view → domain ← adapter`, `cmd` wires both, as in kamawan and sike.
`domain/` imports the stdlib and itself, minus `net/http`, `database/sql`,
`archive/zip`, `os` and `os/exec`; it sees packs only as `io/fs.FS`.
`domain/arch_test.go` enforces it with an allowlist. every dependency has exactly
one package that may import it (the table in `engineering/technical-design.md`).
the go modules are `modernc.org/sqlite` and `github.com/spf13/cobra`, nothing else.

**why.** the owner asked for a clean architecture with localized dependencies, and
reads the code: a dependency in one place is a dependency that can be read, swapped
or removed in one place. two interfaces (the browser, the agents' cli) over one
index is exactly what ports serve: `view/http` and `view/text` call the same
services. `io/fs.FS` makes zips, nested zips and folders one thing to the domain,
and lets its tests run on `fstest.MapFS`.

cobra because the owner's other apps use it and it gives help and completion for
free; `flag` would do for seven commands, at the cost of writing help by hand.

**consequences.** a new format or library = a port, an adapter, a line in
`cmd/wire.go`. `arch_test.go` fails until someone decides where it belongs.

**revisit if** a port has exactly one caller and one implementation for good and
the indirection costs more than it explains.
