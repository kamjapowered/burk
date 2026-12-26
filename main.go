// burk explores asset packs and exports assets into a game. main only hands
// the process's arguments and streams to cmd.
package main

import (
	"fmt"
	"os"
	"runtime/debug"

	"burk/cmd"
)

func main() {
	if err := cmd.Execute(version(), os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

// buildVersion is stamped by GoReleaser (-X main.buildVersion=...) on release
// builds; local builds fall back to go's embedded VCS/module version.
var buildVersion string

// version is the stamped release version, else the one go stamped into the
// binary from git (a tag, or a pseudo-version naming the commit), or dev.
func version() string {
	if buildVersion != "" {
		return buildVersion
	}
	info, ok := debug.ReadBuildInfo()
	if !ok || info.Main.Version == "" || info.Main.Version == "(devel)" {
		return "dev"
	}
	return info.Main.Version
}
