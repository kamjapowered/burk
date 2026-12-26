package model

import "fmt"

const DefaultAudioTrimDB = -40

// CheckAudioTrimDB validates an explicitly chosen silence threshold.
func CheckAudioTrimDB(db int) error {
	switch db {
	case -50, -40, -36, -30:
		return nil
	}
	return fmt.Errorf("audio trim threshold %d dB: choose -50, -40, -36 or -30", db)
}
