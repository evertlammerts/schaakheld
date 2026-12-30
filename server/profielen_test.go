package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func profielPut(t *testing.T, s *server, id string, wil int) {
	t.Helper()
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != wil {
		t.Fatalf("PUT %s: status %d, wil %d", id, w.Code, wil)
	}
}

func profielGet(t *testing.T, s *server, id string) int {
	t.Helper()
	return do(t, s, "GET", "/v1/profile/"+id, testSecret, nil).Code
}

func idN(n int) string {
	const hex = "0123456789abcdef"
	b := []byte("a1b2c3d4e5f6a7b8")
	b[0], b[1] = hex[n/16%16], hex[n%16]
	return string(b)
}

func TestOnbevestigdProfielVerlooptNa24Uur(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 1 })
	profielPut(t, s, idN(1), 204)
	klok.advance(24*time.Hour - time.Second)
	if c := profielGet(t, s, idN(1)); c != 200 {
		t.Errorf("een seconde voor de 24 uur: status %d, wil 200", c)
	}
	klok.advance(time.Second)
	if c := profielGet(t, s, idN(1)); c != 404 {
		t.Errorf("na 24 uur zonder tweede schrijven: status %d, wil 404", c)
	}
	// de plek is vrij, ook voor de dagelijkse opruiming weg is
	profielPut(t, s, idN(2), 204)
	if profielBestaatOpSchijf(t, dir, idN(1)) {
		t.Errorf("het verlopen onbevestigde profiel staat nog op schijf")
	}
}

func TestTweedeSchrijvenBevestigtHetProfiel(t *testing.T) {
	s, klok := newTestServer(t, nil)
	profielPut(t, s, idN(1), 204)
	klok.advance(time.Hour)
	profielPut(t, s, idN(1), 204)
	klok.advance(25 * time.Hour)
	if c := profielGet(t, s, idN(1)); c != 200 {
		t.Errorf("bevestigd profiel na 25 uur: status %d, wil 200", c)
	}
	klok.advance(364*24*time.Hour - 25*time.Hour - time.Second)
	if c := profielGet(t, s, idN(1)); c != 200 {
		t.Errorf("bevestigd profiel een seconde voor het jaar om is: status %d, wil 200", c)
	}
	klok.advance(25 * time.Hour)
	if c := profielGet(t, s, idN(1)); c != 404 {
		t.Errorf("bevestigd profiel na een jaar zonder schrijven: status %d, wil 404", c)
	}
}

func TestEenAndereSleutelBevestigtHetProfiel(t *testing.T) {
	s, klok := newTestServer(t, nil)
	profielPut(t, s, idN(1), 204)
	nieuw := "de-nieuwe-toegang-is-ook-lang-genoeg"
	if w := do(t, s, "POST", "/v1/profile/"+idN(1)+"/toegang", testSecret, toegangBody(nieuw)); w.Code != 204 {
		t.Fatalf("sleutel wisselen: status %d", w.Code)
	}
	klok.advance(25 * time.Hour)
	if w := do(t, s, "GET", "/v1/profile/"+idN(1), nieuw, nil); w.Code != 200 {
		t.Errorf("na het wisselen van de sleutel en 25 uur: status %d, wil 200", w.Code)
	}
}

func TestEenFoutSecretBevestigtNiet(t *testing.T) {
	s, klok := newTestServer(t, nil)
	profielPut(t, s, idN(1), 204)
	do(t, s, "PUT", "/v1/profile/"+idN(1), "een-ander-lang-genoeg-secret", []byte("x"))
	klok.advance(25 * time.Hour)
	if c := profielGet(t, s, idN(1)); c != 404 {
		t.Errorf("na een schrijven met een fout secret en 25 uur: status %d, wil 404", c)
	}
}

// Het bestand zoals de server het schreef voor er een bevestiging bestond.
func TestProfielBestandVanVoorDeBevestigingTeltAlsBevestigd(t *testing.T) {
	data, err := os.ReadFile("testdata/profiel-voor-bevestiging.json")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, idN(1)+".json"), data, 0o600); err != nil {
		t.Fatal(err)
	}
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 1 })
	klok.advance(25 * time.Hour)
	if w := do(t, s, "GET", "/v1/profile/"+idN(1), testSecret, nil); w.Code != 200 || w.Body.String() != "oud-profiel" {
		t.Fatalf("na 25 uur: status %d, body %q", w.Code, w.Body.String())
	}
	klok.advance(364*24*time.Hour - 25*time.Hour)
	if c := profielGet(t, s, idN(1)); c != 200 {
		t.Errorf("een jaar min een dag: status %d, wil 200", c)
	}
	// een volle tabel gooit het niet weg om plaats te maken
	profielPut(t, s, idN(2), 404)
	if !profielBestaatOpSchijf(t, dir, idN(1)) {
		t.Errorf("een bevestigd profiel is weggehaald voor een nieuw id")
	}
	klok.advance(24 * time.Hour)
	if c := profielGet(t, s, idN(1)); c != 404 {
		t.Errorf("een jaar na het laatste schrijven: status %d, wil 404", c)
	}
}

func TestVolleTabelMaaktPlaatsVanHetOudsteOnbevestigdeProfiel(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 3 })
	// a is bevestigd en het oudste; b is het oudste onbevestigde
	profielPut(t, s, idN(1), 204)
	profielPut(t, s, idN(1), 204)
	klok.advance(time.Minute)
	profielPut(t, s, idN(2), 204)
	klok.advance(time.Minute)
	profielPut(t, s, idN(3), 204)
	klok.advance(time.Minute)
	profielPut(t, s, idN(4), 204)
	if profielBestaatOpSchijf(t, dir, idN(2)) {
		t.Errorf("het oudste onbevestigde profiel staat nog op schijf")
	}
	for _, n := range []int{1, 3, 4} {
		if !profielBestaatOpSchijf(t, dir, idN(n)) {
			t.Errorf("profiel %d is weggehaald", n)
		}
	}
	if s.accounts != 3 {
		t.Errorf("de server telt %d profielen, wil 3", s.accounts)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "accounts"), 1)
	m.wil(t, meetSleutel("schaakheld_full_total", "table", "accounts"), 0)
	// een volgend nieuw id haalt het volgende oudste onbevestigde weg
	klok.advance(time.Minute)
	profielPut(t, s, idN(5), 204)
	if profielBestaatOpSchijf(t, dir, idN(3)) || !profielBestaatOpSchijf(t, dir, idN(4)) {
		t.Errorf("het tweede nieuwe id haalde niet het oudste onbevestigde profiel weg")
	}
}

func TestVolleTabelMetAlleenBevestigdeProfielenWeigertEenNieuwId(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	for _, n := range []int{1, 2} {
		profielPut(t, s, idN(n), 204)
		profielPut(t, s, idN(n), 204)
		klok.advance(time.Minute)
	}
	profielPut(t, s, idN(3), 404)
	for _, n := range []int{1, 2} {
		if !profielBestaatOpSchijf(t, dir, idN(n)) {
			t.Errorf("bevestigd profiel %d is weggehaald", n)
		}
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_full_total", "table", "accounts"), 1)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "accounts"), 0)
}

func TestVerlopenOnbevestigdeProfielenGevenHunPlekVrijEnTellen(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	profielPut(t, s, idN(1), 204)
	profielPut(t, s, idN(2), 204)
	profielPut(t, s, idN(2), 204)
	klok.advance(25 * time.Hour)
	profielPut(t, s, idN(3), 204)
	if profielBestaatOpSchijf(t, dir, idN(1)) || !profielBestaatOpSchijf(t, dir, idN(2)) {
		t.Errorf("het verlopen onbevestigde profiel moest weg en het bevestigde blijven")
	}
	m := scrape(t, s)
	m.wil(t, "schaakheld_profiles_expired_unconfirmed_total", 1)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "accounts"), 0)
}

func TestTabelVanProfielenIsStandaard65536(t *testing.T) {
	s, err := newServer(config{dataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if s.cfg.maxAccounts != 65536 {
		t.Errorf("standaard %d profielen, wil 65536", s.cfg.maxAccounts)
	}
}

func TestSchijfWaarschuwing(t *testing.T) {
	vol := uint64(65536) * profielBytesMax
	if schijfTeKlein(vol, 65536) {
		t.Errorf("precies genoeg ruimte telt als te klein")
	}
	if !schijfTeKlein(vol-1, 65536) {
		t.Errorf("een byte te weinig ruimte telt niet als te klein")
	}
	if schijfTeKlein(0, 0) {
		t.Errorf("een lege tabel past altijd")
	}
}

func groteBlob() []byte { return bytes.Repeat([]byte("x"), 60<<10) }

func TestVeegLeestAlleenDeKopVanElkBestand(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.maxAccounts = 40 })
	for n := 0; n < 20; n++ {
		if w := do(t, s, "PUT", "/v1/profile/"+idN(n), testSecret, groteBlob()); w.Code != 204 {
			t.Fatalf("PUT: %d", w.Code)
		}
	}
	voor := s.gelezen.Load()
	s.mu.Lock()
	s.veegProfielenLocked()
	s.mu.Unlock()
	if gelezen := s.gelezen.Load() - voor; gelezen > 20*1024 {
		t.Errorf("de veeg las %d bytes van 20 profielen met een blob van 60 KB, wil minder dan 20 KB", gelezen)
	}
	if s.accounts != 20 {
		t.Errorf("de veeg telt %d profielen, wil 20", s.accounts)
	}
}

func TestVolleTabelZonderKandidatenLeestDeMapNiet(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.maxAccounts = 2 })
	for _, n := range []int{1, 2} {
		profielPut(t, s, idN(n), 204)
		profielPut(t, s, idN(n), 204)
	}
	mapVoor, bytesVoor := s.mapLezingen.Load(), s.gelezen.Load()
	profielPut(t, s, idN(3), 404)
	if s.mapLezingen.Load() != mapVoor || s.gelezen.Load()-bytesVoor > 4*kopBytes {
		t.Errorf("een volle tabel zonder kandidaten las de map (%d keer) of bestanden (%d bytes)",
			s.mapLezingen.Load()-mapVoor, s.gelezen.Load()-bytesVoor)
	}
}

func TestVeegLeestEenBestandMetDeBlobEerstEnHoudtHetGoed(t *testing.T) {
	data, err := os.ReadFile("testdata/profiel-voor-bevestiging.json")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, idN(1)+".json"), data, 0o600)
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 1 })
	klok.advance(30 * 24 * time.Hour)
	s.mu.Lock()
	s.veegProfielenLocked()
	s.mu.Unlock()
	if !profielBestaatOpSchijf(t, dir, idN(1)) || s.accounts != 1 {
		t.Errorf("een oud bestand ging weg of telt niet: %d profielen", s.accounts)
	}
	klok.advance(340 * 24 * time.Hour)
	s.mu.Lock()
	s.veegProfielenLocked()
	s.mu.Unlock()
	if profielBestaatOpSchijf(t, dir, idN(1)) || s.accounts != 0 {
		t.Errorf("een oud verlopen bestand bleef staan: %d profielen", s.accounts)
	}
}

func TestProfielBestandHoudtDeKleineVeldenVoorDeBlob(t *testing.T) {
	dir := t.TempDir()
	s, _ := newTestServer(t, func(c *config) { c.dataDir = dir })
	lees := func() string {
		b, err := os.ReadFile(filepath.Join(dir, idN(1)+".json"))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	profielPut(t, s, idN(1), 204)
	f := lees()
	i := []int{strings.Index(f, `"updated"`), strings.Index(f, `"onbevestigd"`), strings.Index(f, `"secret_hash"`), strings.Index(f, `"blob"`)}
	if !(0 <= i[0] && i[0] < i[1] && i[1] < i[2] && i[2] < i[3]) {
		t.Errorf("volgorde van de velden in %s", f)
	}
	profielPut(t, s, idN(1), 204)
	f = lees()
	if strings.Contains(f, "onbevestigd") || !(strings.Index(f, `"updated"`) < strings.Index(f, `"secret_hash"`) && strings.Index(f, `"secret_hash"`) < strings.Index(f, `"blob"`)) {
		t.Errorf("een bevestigd bestand: %s", f)
	}
}

func TestEenAdresOverZijnGrensMaaktGeenPlaats(t *testing.T) {
	dir := t.TempDir()
	s, _ := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2; c.perAdres.Profielen = 2 })
	profielPut(t, s, idN(1), 204)
	profielPut(t, s, idN(2), 204)
	profielPut(t, s, idN(3), 404)
	for _, n := range []int{1, 2} {
		if !profielBestaatOpSchijf(t, dir, idN(n)) {
			t.Errorf("profiel %d is weggehaald voor een verzoek dat de grens van het adres weigerde", n)
		}
	}
}

func TestEenMisluktSchrijvenMaaktGeenPlaats(t *testing.T) {
	dir := t.TempDir()
	s, _ := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	profielPut(t, s, idN(1), 204)
	profielPut(t, s, idN(2), 204)
	s.cfg.fsync = func(*os.File) error { return errors.New("schijf vol") }
	profielPut(t, s, idN(3), 500)
	for _, n := range []int{1, 2} {
		if !profielBestaatOpSchijf(t, dir, idN(n)) {
			t.Errorf("profiel %d is weggehaald voor een schrijven dat mislukte", n)
		}
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "accounts"), 0)
}

func TestEenProfielDatNietWegKanHoudtDePlaatsNietVast(t *testing.T) {
	dir := t.TempDir()
	s, _ := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	profielPut(t, s, idN(1), 204)
	profielPut(t, s, idN(2), 204)
	vast := filepath.Join(dir, idN(1)+".json")
	s.cfg.verwijder = func(p string) error {
		if p == vast {
			return errors.New("vast")
		}
		return os.Remove(p)
	}
	profielPut(t, s, idN(3), 204)
	profielPut(t, s, idN(4), 204)
	if profielBestaatOpSchijf(t, dir, idN(2)) {
		t.Errorf("profiel 2 staat er nog: de plaats bleef vastzitten op profiel 1, dat niet weg kon")
	}
	if bestanden, _ := filepath.Glob(filepath.Join(dir, "*.json")); len(bestanden) != 3 {
		n := len(bestanden)
		t.Errorf("%d profielbestanden, wil 3: alleen het profiel dat niet weg kon, staat er te veel", n)
	}
}

func TestNaEenHerstartKomenDeKandidatenUitDeBestanden(t *testing.T) {
	dir := t.TempDir()
	s1, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	profielPut(t, s1, idN(1), 204)
	klok.advance(time.Minute)
	profielPut(t, s1, idN(2), 204)
	nu := klok.now()
	s2, err := newServer(config{dataDir: dir, origins: s1.cfg.origins, redeemSlots: 8, maxAccounts: 2,
		perAdres: s1.cfg.perAdres, now: func() time.Time { return nu }, fsync: func(*os.File) error { return nil }})
	if err != nil {
		t.Fatal(err)
	}
	profielPut(t, s2, idN(3), 204)
	if profielBestaatOpSchijf(t, dir, idN(1)) || !profielBestaatOpSchijf(t, dir, idN(2)) {
		t.Errorf("na een herstart ging niet het oudste onbevestigde profiel weg")
	}
}
