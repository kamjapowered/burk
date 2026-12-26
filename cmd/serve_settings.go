package cmd

import (
	"errors"
	"io/fs"

	"burk/adapter/conf"
	httpview "burk/view/http"
)

// settingsFile adapts the config file to the browser settings store.
type settingsFile string

func (p settingsFile) Read() (httpview.Settings, error) {
	c, err := conf.ReadConfig(string(p))
	if errors.Is(err, fs.ErrNotExist) {
		return httpview.Settings{}, nil
	}
	return httpview.Settings{Roots: c.Roots, Games: c.Games, Theme: c.Theme, StripAudioSilence: c.StripAudioSilence, HideDotfiles: c.HideDotfiles}, err
}
func (p settingsFile) Write(s httpview.Settings) error {
	if _, err := conf.ReadConfig(string(p)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return conf.WriteConfig(string(p), conf.Config{Roots: s.Roots, Games: s.Games, Theme: s.Theme, StripAudioSilence: s.StripAudioSilence, HideDotfiles: s.HideDotfiles})
}
