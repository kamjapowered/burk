// Package cmd holds the commands, their flags and the wiring.
package cmd

import (
	"errors"
	"io"
)

// Execute runs burk with args, writing to stdout and stderr.
func Execute(version string, args []string, stdout, stderr io.Writer) error {
	return errors.New("todo")
}
