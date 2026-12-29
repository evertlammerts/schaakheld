package main

// De overdracht: bij een geplande stop schrijft de server wat alleen in zijn
// geheugen staat naar één bestand, en de server die daarna start leest het.
// Het formaat staat hieronder per versie. Een verandering aan het formaat
// krijgt een nieuwe versie, en een oude versie en haar fixture in testdata
// blijven staan: de server leest elke versie die ooit geschreven is.

import (
	"context"
	"errors"
	"net"
	"time"
)

var errNogNietGebouwd = errors.New("nog niet gebouwd")

// overdrachtV1 is versie 1 van het bestand: één JSON-object, tijden in RFC 3339
// met nanoseconden.
type overdrachtV1 struct {
	Versie        int             `json:"versie"`        // altijd 1
	Geschreven    time.Time       `json:"geschreven"`    // wanneer de stoppende server het bestand schreef
	Koppelcodes   []koppelcodeV1  `json:"koppelcodes"`   // de koppelcodes die bij de stop nog werkten
	Kamers        []kamerV1       `json:"kamers"`        // de kamers die bij de stop nog leefden
	Paren         []paarV1        `json:"paren"`         // de woordcodes die op hun tweede helft wachten of al een kamer hebben
	Uitnodigingen []uitnodigingV1 `json:"uitnodigingen"` // de briefjes in de brievenbussen die bij de stop nog leefden
}

type koppelcodeV1 struct {
	Code   string    `json:"code"`   // de koppelcode, zoals codeRe hem toelaat
	Inhoud string    `json:"inhoud"` // de versleutelde credentials, hoogstens maxPayload bytes
	Tot    time.Time `json:"tot"`    // het moment waarop de code verloopt
}

type kamerV1 struct {
	ID        string    `json:"id"`        // het id van de kamer, zoals idRe het toelaat
	Stoelen   [2]string `json:"stoelen"`   // de stoeltokens van de host en van de gast
	Gemaakt   time.Time `json:"gemaakt"`   // het moment waarop de kamer gemaakt is
	Verlaten  time.Time `json:"verlaten"`  // de aanmaak of het laatste vertrek; voor een kamer die bij de stop in gebruik was, de stop
	Verbonden [2]bool   `json:"verbonden"` // per stoel of hij ooit verbonden was; allebei is een kamer met een potje
}

type paarV1 struct {
	Sleutel  string    `json:"sleutel"`  // de twee hashes van de woordcodes, gesorteerd, met | ertussen
	Richting string    `json:"richting"` // de eigen hash van wie het eerst instuurde
	Tot      time.Time `json:"tot"`      // het moment waarop de koppeling verloopt
	Kamer    string    `json:"kamer"`    // de kamer van de match; leeg zolang de tweede helft niet kwam
	StoelA   string    `json:"stoelA"`   // de stoel van wie het eerst instuurde; leeg zonder match
	StoelB   string    `json:"stoelB"`   // de stoel van de ander; leeg zonder match
}

type uitnodigingV1 struct {
	Adres  string    `json:"adres"`  // de bus: de sha256 van het bewijs, in kleine hex
	Inhoud string    `json:"inhoud"` // het verzegelde briefje, hoogstens maxBusBlob bytes
	Tot    time.Time `json:"tot"`    // het moment waarop het briefje verloopt
}

// serve bedient app en, als die er is, metrics tot ctx afloopt, en stopt dan:
// geen nieuwe verbindingen, gewone verzoeken afmaken, elke kamerverbinding
// dicht met 1012 en opgeruimd, de overdracht schrijven.
func (s *server) serve(ctx context.Context, app, metrics net.Listener) error {
	return errNogNietGebouwd
}

// systemdSockets leest uit de omgeving welke sockets systemd doorgaf: per
// naam uit LISTEN_FDNAMES het nummer van de descriptor. Geen sockets voor dit
// proces is geen fout.
func systemdSockets(getenv func(string) string, pid int) (map[string]int, error) {
	return nil, errNogNietGebouwd
}
