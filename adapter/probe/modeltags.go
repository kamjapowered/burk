package probe

import (
	"strconv"
	"strings"
	"time"

	"burk/domain/model"
)

// rigs are the bone name prefixes that say which skeleton a model is rigged
// to. mixamo itself writes its own with a colon.
var rigs = []struct{ prefix, rig string }{
	{"mixamorig_", "mixamorig_"}, {"mixamorig:", "mixamorig_"},
	{"CC_Base_", "CC_Base_"}, {"Bip01_", "Bip01_"},
	{"ValveBiped_", "ValveBiped_"}, {"DEF-", "DEF-"},
}

// scene is what a 3d file says it holds, whatever its format.
type scene struct {
	clips   []string
	seen    map[string]bool // the names in clips
	rig     string
	meshes  int
	bones   int
	longest time.Duration // the longest clip's
}

// clip keeps an animation's name, once. an unnamed one is left out.
func (s *scene) clip(name string) {
	name = trimText(name)
	if name == "" || s.seen[name] {
		return
	}
	if s.seen == nil {
		s.seen = map[string]bool{}
	}
	s.seen[name] = true
	s.clips = append(s.clips, name)
}

// lasts takes a clip of units at perSecond units a second. one of no or of an
// absurd length is left out.
func (s *scene) lasts(units, perSecond float64) {
	if d, err := length(units, perSecond); err == nil {
		s.longest = max(s.longest, d)
	}
}

// bone counts a bone, and takes the rig from the first one whose name starts
// with a known prefix.
func (s *scene) bone(name string) {
	s.bones++
	if s.rig != "" {
		return
	}
	for _, r := range rigs {
		if strings.HasPrefix(name, r.prefix) {
			s.rig = r.rig
			return
		}
	}
}

// meta is s under model.Meta's keys: what it holds none of is left out.
func (s *scene) meta() model.Meta {
	tags := textTags{}
	tags.set("clips", strings.Join(s.clips, ", "))
	tags.set("rig", s.rig)
	for key, n := range map[string]int{"meshes": s.meshes, "bones": s.bones} {
		if n > 0 {
			tags.set(key, strconv.Itoa(n))
		}
	}
	m := model.Meta{Duration: s.longest}
	if len(tags) > 0 {
		m.Metadata = tags
	}
	return m
}
