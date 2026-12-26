// Three made-up Echos for dev/home-assistant.mjs. They talk to Home Assistant through the same library as
// TECHO5 itself, so Home Assistant sees the same kind of device: sub-devices, entities, satellite.
package main

import (
	"context"
	"log"
	"strings"

	esphome "github.com/ygelfand/go-esphome-device"
)

const (
	playback   = 3 // sub-device numbers as in TECHO5, component/devices.go
	microphone = 2
	assistant1 = 4
	assistant2 = 5
)

func base(dev uint32, name string) esphome.Base {
	id := strings.ToLower(strings.ReplaceAll(name, " ", "_"))
	return esphome.Base{ObjectID: string(rune('0'+dev)) + "_" + id, Name: name, DeviceID: dev, Category: esphome.CategoryConfig}
}

func number(dev uint32, name string, min, max, value float64) esphome.Entity {
	n := &esphome.Number{Base: base(dev, name), Min: min, Max: max, Step: 1}
	n.Set(float32(value))
	return n
}

func sw(dev uint32, name string, on bool) esphome.Entity {
	s := &esphome.Switch{Base: base(dev, name)}
	s.Set(on)
	return s
}

func choice(dev uint32, name string, options ...string) esphome.Entity {
	s := &esphome.Select{Base: base(dev, name), Options: options}
	s.Set(options[0])
	return s
}

func text(dev uint32, name, value string, password bool) esphome.Entity {
	t := &esphome.Text{Base: base(dev, name), MaxLength: 100, Mode: esphome.TextPlain}
	if password {
		t.Mode = esphome.TextPassword
	}
	t.Set(value)
	return t
}

func entities(show bool) []esphome.Entity {
	word := &esphome.TextSensor{Base: base(0, "House word")}
	word.Set("Computer")
	firmware := &esphome.Update{Base: base(0, "Firmware")}
	firmware.Set(esphome.UpdateState{CurrentVersion: "v1.0.0", LatestVersion: "v1.0.1", Title: "TECHO5"})
	list := []esphome.Entity{
		number(0, "Volume", 0, 30, 12),
		sw(0, "SSH", false),
		sw(0, "AirPlay", true),
		text(0, "Replies play on", "", false),
		text(0, "Secret", "hunter2", true),
		word,
		firmware,
		&esphome.MediaPlayer{Base: base(0, "Speaker"), Features: esphome.MediaPlayerFeaturePlay | esphome.MediaPlayerFeatureVolumeSet},
		number(playback, "Bass", -12, 12, 2),
		number(playback, "Treble", -12, 12, 1),
		choice(playback, "Music during a turn", "Duck", "Pause"),
		sw(microphone, "Microphone mute", false),
		number(assistant1, "Follow-up time", 0, 30, 5),
		number(assistant2, "Follow-up time", 0, 30, 7),
	}
	if show {
		list = append(list, choice(0, "Clock style", "Digital", "Analog"))
	}
	return list
}

func main() {
	log.SetFlags(0)
	key := esphome.PSK{1} // the test types the same key into Home Assistant
	fail := make(chan error)
	for i, e := range []struct{ room, model string }{
		{"Kitchen", "Echo Dot 5 (cannoli)"}, {"Bedroom", "Echo Dot 5 (cannoli)"}, {"Garage", "Echo Show 5 2nd gen (cronos)"},
	} {
		name, n := "Echo "+e.room, string(rune('1'+i))
		ents := esphome.NewEntities()
		if err := ents.Add(entities(strings.Contains(e.model, "Show"))...); err != nil {
			log.Fatal(err)
		}
		words := []esphome.WakeWord{{ID: "alexa", Phrase: "Alexa"}, {ID: "hey_jarvis", Phrase: "Hey Jarvis"}}
		satellite := &esphome.VoiceSatellite{AvailableWakeWords: words, ActiveWakeWords: []string{"alexa"}, MaxActiveWakeWords: 2}
		srv := &esphome.Server{
			Addr: "127.0.0.1:605" + n, PSK: &key, Handler: esphome.Chain(ents, satellite),
			Info: esphome.Info{
				Name: "echo-" + strings.ToLower(e.room), FriendlyName: name, MACAddress: "02:00:00:00:00:0" + n,
				Manufacturer: "TECHO5", Model: e.model, ProjectName: "TECHO5." + e.model, Version: "v1.0.0",
				VoiceFeatures: esphome.DefaultVoiceFeatures | esphome.FeatureAnnounce | esphome.FeatureStartConversation,
				Devices: []esphome.Device{{ID: microphone, Name: name + " microphone"}, {ID: playback, Name: name + " playback"},
					{ID: assistant1, Name: name + " assistant 1"}, {ID: assistant2, Name: name + " assistant 2"}},
			},
		}
		go func() { fail <- srv.ListenAndServe(context.Background()) }()
	}
	log.Fatal(<-fail)
}
