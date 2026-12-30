package main

// De overdracht: bij een geplande stop schrijft de server wat alleen in zijn
// geheugen staat naar één bestand, en de server die daarna start leest het.
// Het formaat staat hieronder per versie. Een verandering aan het formaat
// krijgt een nieuwe versie, en een oude versie en haar fixture in testdata
// blijven staan: de server leest elke versie die ooit geschreven is.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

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
	Stoelen   []string  `json:"stoelen"`   // de stoeltokens van de host en van de gast, precies twee
	Gemaakt   time.Time `json:"gemaakt"`   // het moment waarop de kamer gemaakt is
	Verlaten  time.Time `json:"verlaten"`  // de aanmaak of het laatste vertrek; voor een kamer die bij de stop in gebruik was, de stop
	Verbonden []bool    `json:"verbonden"` // per stoel of hij ooit verbonden was, precies twee; allebei is een kamer met een potje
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

// leesOverdrachtBestand geeft de overdracht in het formaat van nu. Een nieuwe
// versie zet hier de oudere om, zodat elke versie die ooit geschreven is te
// lezen blijft.
func leesOverdrachtBestand(data []byte) (overdrachtV1, error) {
	var kop struct {
		Versie int `json:"versie"`
	}
	// Unmarshal weigert ook tekst na het object; de decoder hieronder zou die negeren
	if err := json.Unmarshal(data, &kop); err != nil {
		return overdrachtV1{}, err
	}
	switch kop.Versie {
	case 1:
		var o overdrachtV1
		dec := json.NewDecoder(bytes.NewReader(data))
		dec.DisallowUnknownFields()
		return o, dec.Decode(&o)
	}
	return overdrachtV1{}, fmt.Errorf("onbekende versie %d", kop.Versie)
}

// leesOverdracht laadt bij de start wat de vorige server bij zijn stop
// schreef. Een overdracht geldt voor één start: het bestand gaat weg, ook als
// het niet te lezen was, en wat niet weg kan, laadt niet, want een volgende
// start zou het opnieuw laden en een ingewisselde koppelcode nog eens geven.
func (s *server) leesOverdracht() {
	pad := s.cfg.overdracht
	if pad == "" {
		return
	}
	data, err := os.ReadFile(pad)
	if errors.Is(err, fs.ErrNotExist) {
		return
	}
	if fout := os.Remove(pad); fout != nil {
		log.Printf("overdracht niet geladen, de server start leeg: niet weg te halen: %v", fout)
		s.m.opslag.plus("handover-read")
		return
	}
	var o overdrachtV1
	if err == nil {
		o, err = leesOverdrachtBestand(data)
	}
	if err != nil {
		log.Printf("overdracht niet geladen, de server start leeg: %v", err)
		s.m.opslag.plus("handover-read")
		return
	}
	weg := s.laadOverdracht(o)
	log.Printf("overdracht geladen: %s, %d weggelaten", s.telling(), weg)
}

// laadOverdracht neemt over wat een verzoek van nu had kunnen maken, zoals
// laadPotjes: een entry die dat niet is, valt weg, nooit de rest. Van twee
// entries met hetzelfde id blijft de eerste. Een grens geldt alleen voor
// nieuwe entries, dus er wijkt hier niets.
func (s *server) laadOverdracht(o overdrachtV1) (weg int) {
	now := s.cfg.now()
	leeftNog := func(tot time.Time, ttl time.Duration) bool {
		return now.Before(tot) && !tot.After(now.Add(ttl))
	}
	for _, k := range o.Koppelcodes {
		_, dubbel := s.links[k.Code]
		if dubbel || !codeRe.MatchString(k.Code) || k.Inhoud == "" || len(k.Inhoud) > maxPayload || !leeftNog(k.Tot, linkTTL) {
			weg++
			continue
		}
		s.links[k.Code] = linkEntry{payload: k.Inhoud, expires: k.Tot}
	}
	for _, k := range o.Kamers {
		_, dubbel := s.rooms[k.ID]
		if dubbel || !kamerGeldig(k, now) {
			weg++
			continue
		}
		r := &room{id: k.ID, seats: [2]*seat{{token: k.Stoelen[0]}, {token: k.Stoelen[1]}},
			created: k.Gemaakt, touched: k.Verlaten, joined: [2]bool{k.Verbonden[0], k.Verbonden[1]}}
		r.bericht.Store(k.Verlaten.UnixNano())
		idle, maxAge := r.lifetimes()
		if now.Sub(r.created) >= maxAge || now.Sub(r.touched) >= idle {
			weg++
			continue
		}
		s.rooms[r.id] = r
	}
	for _, p := range o.Paren {
		_, dubbel := s.pending[p.Sleutel]
		if dubbel || !paarGeldig(p) || !s.matchPastBijKamer(p) || !leeftNog(p.Tot, pairTTL) {
			weg++
			continue
		}
		s.pending[p.Sleutel] = &pendingPair{dirA: p.Richting, expires: p.Tot, roomID: p.Kamer, seatA: p.StoelA, seatB: p.StoelB}
	}
	for _, u := range o.Uitnodigingen {
		_, dubbel := s.buses[u.Adres]
		if dubbel || !busRe.MatchString(u.Adres) || u.Inhoud == "" || len(u.Inhoud) > maxBusBlob || !leeftNog(u.Tot, busTTL) {
			weg++
			continue
		}
		s.buses[u.Adres] = busEntry{blob: u.Inhoud, expires: u.Tot}
	}
	return weg
}

func kamerGeldig(k kamerV1, now time.Time) bool {
	return len(k.Stoelen) == 2 && len(k.Verbonden) == 2 &&
		idRe.MatchString(k.ID) && idRe.MatchString(k.Stoelen[0]) && idRe.MatchString(k.Stoelen[1]) &&
		k.Stoelen[0] != k.Stoelen[1] && !k.Gemaakt.After(now) && !k.Verlaten.After(now) && !k.Verlaten.Before(k.Gemaakt)
}

// zoals handlePair een koppeling maakt: de twee helften gesorteerd, de
// richting een van beide, en een match met kamer en twee stoelen of zonder
// alle drie
func paarGeldig(p paarV1) bool {
	lo, hi, ok := strings.Cut(p.Sleutel, "|")
	if !ok || !idRe.MatchString(lo) || !idRe.MatchString(hi) || lo >= hi || (p.Richting != lo && p.Richting != hi) {
		return false
	}
	if p.Kamer == "" && p.StoelA == "" && p.StoelB == "" {
		return true
	}
	return idRe.MatchString(p.Kamer) && idRe.MatchString(p.StoelA) && idRe.MatchString(p.StoelB) && p.StoelA != p.StoelB
}

// zoals handlePair een match maakt: stoel A is stoel 0 van de kamer. Een match
// waarvan de kamer er niet is, blijft, zoals evictRoomLocked hem achterlaat.
func (s *server) matchPastBijKamer(p paarV1) bool {
	r := s.rooms[p.Kamer]
	return r == nil || (r.seats[0].token == p.StoelA && r.seats[1].token == p.StoelB)
}

func (s *server) telling() string {
	return fmt.Sprintf("%d koppelcodes, %d kamers, %d koppelingen, %d uitnodigingen", len(s.links), len(s.rooms), len(s.pending), len(s.buses))
}

// overdrachtNu: de vier tabellen zonder wat verlopen is
func (s *server) overdrachtNu() (overdrachtV1, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked()
	s.sweepRoomsLocked()
	s.sweepBusesLocked()
	o := overdrachtV1{Versie: 1, Geschreven: s.cfg.now()}
	for code, e := range s.links {
		o.Koppelcodes = append(o.Koppelcodes, koppelcodeV1{Code: code, Inhoud: e.payload, Tot: e.expires})
	}
	for _, r := range s.rooms {
		o.Kamers = append(o.Kamers, kamerV1{ID: r.id, Stoelen: []string{r.seats[0].token, r.seats[1].token},
			Gemaakt: r.created, Verlaten: r.touched, Verbonden: []bool{r.joined[0], r.joined[1]}})
	}
	for sleutel, p := range s.pending {
		o.Paren = append(o.Paren, paarV1{Sleutel: sleutel, Richting: p.dirA, Tot: p.expires, Kamer: p.roomID, StoelA: p.seatA, StoelB: p.seatB})
	}
	for adres, b := range s.buses {
		o.Uitnodigingen = append(o.Uitnodigingen, uitnodigingV1{Adres: adres, Inhoud: b.blob, Tot: b.expires})
	}
	return o, s.telling()
}

func (s *server) schrijfOverdracht() error {
	if s.cfg.overdracht == "" {
		return nil
	}
	o, telling := s.overdrachtNu()
	data, err := json.Marshal(o)
	if err != nil {
		return err
	}
	if err := s.schrijfAtomisch(s.cfg.overdracht, data); err != nil {
		return err
	}
	log.Printf("overdracht geschreven: %s", telling)
	return nil
}

// ReadTimeout en WriteTimeout gelden voor gewone requests. Ze raken de
// websocket-relay NIET: websocket.Accept hijackt de verbinding en zet de
// deadlines terug op nul, dus een lang potje wordt hier niet na 30s afgekapt.
// Niet "opschonen" naar een kortere timeout in de veronderstelling dat de
// relay meelift; dat breekt juist het samenspelen.
func httpServer(h http.Handler) *http.Server {
	return &http.Server{
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
	}
}

// serve bedient app en, als die er is, metrics tot ctx afloopt, en stopt dan.
// Een listener die faalt, stopt de server net zo, en serve geeft die fout.
func (s *server) serve(ctx context.Context, app, metrics net.Listener) error {
	type bediend struct {
		hs *http.Server
		l  net.Listener
	}
	veeg, stopVeeg := context.WithCancel(ctx)
	defer stopVeeg()
	go s.veegKamers(veeg, kamerVeegElke)
	servers := []bediend{{httpServer(s), app}}
	if metrics != nil {
		servers = append(servers, bediend{httpServer(s.metricsHandler()), metrics})
	}
	fouten := make(chan error, len(servers))
	for _, b := range servers {
		go func() { fouten <- b.hs.Serve(b.l) }()
	}
	var fout error
	select {
	case <-ctx.Done():
	case fout = <-fouten:
	}

	wacht, cancel := context.WithTimeout(context.Background(), s.cfg.stopWacht)
	defer cancel()
	var wg sync.WaitGroup
	for _, b := range servers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if b.hs.Shutdown(wacht) != nil {
				b.hs.Close()
			}
		}()
	}
	wg.Wait()
	s.sluitKamers()
	if err := s.schrijfOverdracht(); err != nil {
		log.Printf("overdracht schrijven mislukt, de volgende start begint leeg: %v", err)
	}
	return fout
}

// wsAan schrijft een kamerverbinding in, zodat een stop haar sluit en op
// haar opruimen wacht; na het begin van een stop komt er geen meer bij.
func (s *server) wsAan(c *websocket.Conn) bool {
	s.wsMu.Lock()
	defer s.wsMu.Unlock()
	if s.wsStop {
		return false
	}
	s.wsConns[c] = struct{}{}
	s.wsLoopt.Add(1)
	return true
}

func (s *server) wsUit(c *websocket.Conn) {
	s.wsMu.Lock()
	delete(s.wsConns, c)
	s.wsMu.Unlock()
	s.wsLoopt.Done()
}

// sluitKamers sluit elke kamerverbinding met 1012 en wacht tot elke handler
// zijn stoel heeft vrijgegeven, zodat een kamer die in gebruik was als
// verlaten telt op het moment van de stop.
func (s *server) sluitKamers() {
	s.wsMu.Lock()
	s.wsStop = true
	conns := make([]*websocket.Conn, 0, len(s.wsConns))
	for c := range s.wsConns {
		conns = append(conns, c)
	}
	s.wsMu.Unlock()
	for _, c := range conns {
		go c.Close(websocket.StatusServiceRestart, "herstart")
	}
	s.wsLoopt.Wait()
}
