package main

import (
	"net"
	"net/http"
	"sync"
	"time"
)

// Per client-adres begrenzen we hoeveel nieuwe entries en open verbindingen
// een adres tegelijk mag hebben, zodat een paar adressen de tabellen niet
// kunnen vullen. Alles blijft in het geheugen: een adres wordt niet gelogd,
// staat niet in de overdracht en wordt vergeten zodra zijn venster voorbij is.

type quotaSoort int

const (
	quotaKamers quotaSoort = iota
	quotaHalven
	quotaBussen
	quotaPotjes
	quotaKoppelcodes
	quotaProfielen
	quotaWissen
	quotaVerhuis
	aantalQuota
)

// de vensters liggen vast; de aantallen zijn instelbaar in adresLimieten
var quotaVenster = [aantalQuota]time.Duration{
	quotaKamers:      time.Hour,
	quotaHalven:      5 * time.Minute,
	quotaBussen:      busTTL,
	quotaPotjes:      24 * time.Hour,
	quotaKoppelcodes: linkTTL,
	quotaProfielen:   24 * time.Hour,
	quotaWissen:      24 * time.Hour,
	quotaVerhuis:     24 * time.Hour,
}

const (
	standaardKamersPerUur       = 120
	standaardHalvenPer5Min      = 60
	standaardBussenPer10Min     = 60
	standaardPotjesPerDag       = 50
	standaardKoppelcodesPer10   = 30
	standaardProfielenPerDag    = 20
	standaardWissenPerDag       = 20 // mislukte pogingen om een profiel te wissen
	standaardVerhuisPerDag      = 10
	standaardVerbindingenPerAdr = 32
	adresVeegElke               = time.Minute
)

type adresLimieten struct {
	Kamers, Halven, Bussen, Potjes, Koppelcodes, Profielen int // nieuwe entries per venster
	Wissen                                                 int // mislukte pogingen om een profiel te wissen per venster
	Verhuis                                                int // nieuwe verhuisdozen per venster
	Verbindingen                                           int // open relayverbindingen tegelijk
}

func (l adresLimieten) metStandaard() adresLimieten {
	vul := func(p *int, d int) {
		if *p <= 0 {
			*p = d
		}
	}
	vul(&l.Kamers, standaardKamersPerUur)
	vul(&l.Halven, standaardHalvenPer5Min)
	vul(&l.Bussen, standaardBussenPer10Min)
	vul(&l.Potjes, standaardPotjesPerDag)
	vul(&l.Koppelcodes, standaardKoppelcodesPer10)
	vul(&l.Profielen, standaardProfielenPerDag)
	vul(&l.Wissen, standaardWissenPerDag)
	vul(&l.Verhuis, standaardVerhuisPerDag)
	vul(&l.Verbindingen, standaardVerbindingenPerAdr)
	return l
}

type quotaSleutel struct {
	soort quotaSoort
	adres string
}

type quotaVensterTeller struct {
	begin time.Time
	n     int
}

type adressen struct {
	mu        sync.Mutex
	limiet    [aantalQuota]int
	maxVerb   int
	tellers   map[quotaSleutel]*quotaVensterTeller
	verbonden map[string]int
	geveegd   time.Time
}

func nieuweAdressen(l adresLimieten) *adressen {
	l = l.metStandaard()
	return &adressen{
		limiet: [aantalQuota]int{
			quotaKamers: l.Kamers, quotaHalven: l.Halven, quotaBussen: l.Bussen, quotaPotjes: l.Potjes,
			quotaKoppelcodes: l.Koppelcodes, quotaProfielen: l.Profielen, quotaWissen: l.Wissen, quotaVerhuis: l.Verhuis,
		},
		maxVerb:   l.Verbindingen,
		tellers:   map[quotaSleutel]*quotaVensterTeller{},
		verbonden: map[string]int{},
	}
}

// adresSleutel: een IPv6-adres telt als zijn /64, want een client heeft er vaak
// een heel /64 van; IPv4 telt als het hele adres
func adresSleutel(adres string) string {
	ip := net.ParseIP(adres)
	if ip == nil || ip.To4() != nil {
		return adres
	}
	return ip.Mask(net.CIDRMask(64, 128)).String() + "/64"
}

func (a *adressen) veegLocked(now time.Time) {
	if now.Sub(a.geveegd) < adresVeegElke {
		return
	}
	a.geveegd = now
	for k, t := range a.tellers {
		if now.Sub(t.begin) >= quotaVenster[k.soort] {
			delete(a.tellers, k)
		}
	}
}

// past zegt of dit adres nog een nieuwe entry van deze soort mag maken, zonder te tellen
func (a *adressen) past(soort quotaSoort, adres string, now time.Time) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.veegLocked(now)
	t := a.tellers[quotaSleutel{soort, adresSleutel(adres)}]
	return t == nil || now.Sub(t.begin) >= quotaVenster[soort] || t.n < a.limiet[soort]
}

// tel schrijft een nieuwe entry bij; het venster begint bij de eerste in een leeg venster
func (a *adressen) tel(soort quotaSoort, adres string, now time.Time) {
	a.mu.Lock()
	defer a.mu.Unlock()
	k := quotaSleutel{soort, adresSleutel(adres)}
	t := a.tellers[k]
	if t == nil || now.Sub(t.begin) >= quotaVenster[soort] {
		a.tellers[k] = &quotaVensterTeller{begin: now, n: 1}
		return
	}
	t.n++
}

func (a *adressen) aantalAdressen() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.tellers)
}

// verbind reserveert een relayverbinding; de teruggegeven functie geeft haar vrij
func (a *adressen) verbind(adres string) (los func(), ok bool) {
	adres = adresSleutel(adres)
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.verbonden[adres] >= a.maxVerb {
		return nil, false
	}
	a.verbonden[adres]++
	var eens sync.Once
	return func() {
		eens.Do(func() {
			a.mu.Lock()
			defer a.mu.Unlock()
			if a.verbonden[adres]--; a.verbonden[adres] <= 0 {
				delete(a.verbonden, adres)
			}
		})
	}, true
}

// clientAdres: nginx zet het echte adres in X-Real-IP; alleen een verzoek van
// de eigen machine mag dat zeggen, anders kon elke client een ander adres verzinnen
func clientAdres(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		if echt := net.ParseIP(r.Header.Get("X-Real-IP")); echt != nil {
			return echt.String()
		}
	}
	return host
}

func (a *adressen) verbondenNu(adres string) int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.verbonden[adresSleutel(adres)]
}
