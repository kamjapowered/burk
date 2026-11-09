// burk explores asset packs and exports assets into a game. main only hands
// the process's arguments and streams to cmd.
package main

import (
	"fmt"
	"os"

	"burk/cmd"
)

func main() {
	if err := cmd.Execute("dev", os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
