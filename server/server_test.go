package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

/* ---------- testgereedschap ---------- */

type fakeClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *fakeClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *fakeClock) advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.t = c.t.Add(d)
}

// de grenzen van voor ze instellingen werden: de tests die een tabel vullen,
// houden zo hun getallen
const (
	maxRooms   = 64
	maxWsConns = 160
	maxPending = 256
	maxBuses   = 512
	maxPotjes  = 1024
)

func newTestServer(t *testing.T, mut func(*config)) (*server, *fakeClock) {
	t.Helper()
	clk := &fakeClock{t: time.Date(2026, 8, 17, 12, 0, 0, 0, time.UTC)}
	cfg := config{
		dataDir:     t.TempDir(),
		origins:     []string{"https://evert.lammerts.online", "schaakheld://app"},
		redeemDelay: 0,
		redeemSlots: 8,
		maxAccounts: 64,
		maxRooms:    maxRooms,
		maxWs:       maxWsConns,
		maxPending:  maxPending,
		maxBuses:    maxBuses,
		maxPotjes:   maxPotjes,
		// de tests die een tabel vullen komen van een adres; de tests van de
		// quota zetten kleine grenzen
		perAdres: adresLimieten{Kamers: 1 << 20, Halven: 1 << 20, Bussen: 1 << 20, Potjes: 1 << 20, Koppelcodes: 1 << 20, Profielen: 1 << 20, Wissen: 1 << 20, Verhuis: 1 << 20, Verbindingen: 1 << 20},
		now:      clk.now,
		// op macOS kost een fsync zo'n 8 ms en de grenstests schrijven duizenden
		// bestanden; de schijftests zetten hem weer aan met fsync nil
		fsync: func(*os.File) error { return nil },
	}
	if mut != nil {
		mut(&cfg)
	}
	s, err := newServer(cfg)
	if err != nil {
		t.Fatal(err)
	}
	return s, clk
}

func do(t *testing.T, s *server, method, path, auth string, body []byte) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewReader(body))
	if auth != "" {
		req.Header.Set("Authorization", "Bearer "+auth)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}

func jsonBody(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

const testSecret = "dit-is-een-lang-genoeg-testsecret"

/* ---------- koppelcodes ---------- */

func TestLinkRedeemEenmalig(t *testing.T) {
	s, _ := newTestServer(t, nil)
	w := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "geheim-blobje"}))
	if w.Code != 204 {
		t.Fatalf("registreren: status %d", w.Code)
	}
	w = do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim"}))
	if w.Code != 200 {
		t.Fatalf("inwisselen: status %d", w.Code)
	}
	var out struct{ Payload string }
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || out.Payload != "geheim-blobje" {
		t.Fatalf("inwisselen: payload %q, err %v", out.Payload, err)
	}
	w = do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim"}))
	if w.Code != 404 {
		t.Fatalf("tweede keer inwisselen moet 404 zijn, kreeg %d", w.Code)
	}
}

func TestRedeemOnbekend(t *testing.T) {
	s, _ := newTestServer(t, nil)
	w := do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "boom-roos-vis-vuur"}))
	if w.Code != 404 {
		t.Fatalf("status %d", w.Code)
	}
}

func TestLinkTTL(t *testing.T) {
	s, clk := newTestServer(t, nil)
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "x"}))
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "kat-vis-boom-lamp", "payload": "y"}))
	clk.advance(10*time.Minute - time.Second)
	w := do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim"}))
	if w.Code != 200 {
		t.Fatalf("een seconde voor tien minuten moet de code nog werken, kreeg %d", w.Code)
	}
	clk.advance(time.Second)
	w = do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "kat-vis-boom-lamp"}))
	if w.Code != 404 {
		t.Fatalf("op tien minuten moet de code op zijn, kreeg %d", w.Code)
	}
	s.mu.Lock()
	n := len(s.links)
	s.mu.Unlock()
	if n != 0 {
		t.Fatalf("verlopen entries niet opgeruimd: %d over", n)
	}
}

func TestLinkGrensBovenWatEenSpuiterHaalt(t *testing.T) {
	// wie zo snel registreert als de server toelaat, krijgt de tabel niet
	// vol: anders krijgt een echt kind 429 op zijn koppelcode
	if linkTabelTeKlein(defaultDelay, defaultSlots, defaultMaxLinks) {
		t.Fatalf("met de standaardinstellingen krijgt een spuiter de tabel vol")
	}
	// wie de vlaggen zelf zet, krijgt bij het starten een waarschuwing
	for _, geval := range []struct {
		delay    time.Duration
		slots    int
		maxLinks int
		teKlein  bool
	}{
		{defaultDelay, defaultSlots, 6000, true},
		{defaultDelay, defaultSlots, 6001, false},
		{190 * time.Millisecond, defaultSlots, 6316, true},
		{defaultDelay, 4, defaultMaxLinks, true},
		{100 * time.Millisecond, defaultSlots, defaultMaxLinks, true},
		{0, defaultSlots, defaultMaxLinks, true},
	} {
		if got := linkTabelTeKlein(geval.delay, geval.slots, geval.maxLinks); got != geval.teKlein {
			t.Errorf("%v, %d plekken, %d codes: te klein %v, wil %v", geval.delay, geval.slots, geval.maxLinks, got, geval.teKlein)
		}
	}
}

func TestLinkOverschrijven(t *testing.T) {
	s, _ := newTestServer(t, nil)
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "eerste"}))
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "tweede"}))
	w := do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim"}))
	var out struct{ Payload string }
	json.Unmarshal(w.Body.Bytes(), &out)
	if out.Payload != "tweede" {
		t.Fatalf("laatste registratie moet winnen, kreeg %q", out.Payload)
	}
}

func TestLinkValidatie(t *testing.T) {
	s, _ := newTestServer(t, nil)
	for _, code := range []string{"", "ab", "HOOFDLETTERS!", "spaties erin", strings.Repeat("a", 65)} {
		w := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
			"code": code, "payload": "x"}))
		// hoofdletters en spaties rond de code normaliseert de server zelf,
		// dus alleen echt ongeldige vormen horen 400 te geven
		norm := strings.ToLower(strings.TrimSpace(code))
		wantBad := !codeRe.MatchString(norm)
		if wantBad && w.Code != 400 {
			t.Errorf("code %q: status %d, wil 400", code, w.Code)
		}
	}
	w := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": ""}))
	if w.Code != 400 {
		t.Errorf("lege payload: status %d, wil 400", w.Code)
	}
	w = do(t, s, "POST", "/v1/link", "", []byte("geen json"))
	if w.Code != 400 {
		t.Errorf("kapotte json: status %d, wil 400", w.Code)
	}
}

func TestRedeemVasteVertraging(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.redeemDelay = 30 * time.Millisecond })
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "x"}))
	for name, code := range map[string]string{"raak": "aap-noot-mies-wim", "mis": "boom-roos-vis-vuur"} {
		start := time.Now()
		do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{"code": code}))
		if d := time.Since(start); d < 30*time.Millisecond {
			t.Errorf("%s: antwoord na %v, vertraging hoort minstens 30ms te zijn", name, d)
		}
	}
}

func TestRedeemGelijktijdigheidslimiet(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) {
		c.redeemDelay = 100 * time.Millisecond
		c.redeemSlots = 1
		c.queueWait = 10 * time.Millisecond
	})
	var wg sync.WaitGroup
	codes := make(chan int, 3)
	for i := 0; i < 3; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
				"code": "boom-roos-vis-vuur"}))
			codes <- w.Code
		}()
	}
	wg.Wait()
	close(codes)
	got429 := false
	for c := range codes {
		if c == 429 {
			got429 = true
		}
	}
	if !got429 {
		t.Error("met 1 slot en 3 gelijktijdige pogingen hoort er minstens 1 een 429 te krijgen")
	}
}

func TestLinkBegrensd(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.maxLinks = 2 })
	for _, code := range []string{"code-een", "code-twee"} {
		w := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
			"code": code, "payload": "x"}))
		if w.Code != 204 {
			t.Fatalf("registreren %s: status %d", code, w.Code)
		}
	}
	w := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "code-drie", "payload": "x"}))
	if w.Code != 429 {
		t.Errorf("boven de limiet: status %d, wil 429", w.Code)
	}
	// vol is vol, ook voor een bestaande code: een ander antwoord voor
	// bestaand-vs-nieuw zou een orakel zijn voor welke codes bestaan
	w = do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "code-een", "payload": "vers"}))
	if w.Code != 429 {
		t.Errorf("herregistreren bij volle tabel: status %d, wil 429", w.Code)
	}
	// en wat er stond is niet overschreven door de geweigerde poging
	w = do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{
		"code": "code-een"}))
	var out struct{ Payload string }
	json.Unmarshal(w.Body.Bytes(), &out)
	if out.Payload != "x" {
		t.Errorf("payload veranderd door geweigerde registratie: %q", out.Payload)
	}
}

func TestLinkEnPutVasteVertraging(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.redeemDelay = 30 * time.Millisecond })
	start := time.Now()
	do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{
		"code": "aap-noot-mies-wim", "payload": "x"}))
	if d := time.Since(start); d < 30*time.Millisecond {
		t.Errorf("registreren na %v, vertraging hoort minstens 30ms te zijn", d)
	}
	start = time.Now()
	do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("blob"))
	if d := time.Since(start); d < 30*time.Millisecond {
		t.Errorf("put na %v, vertraging hoort minstens 30ms te zijn", d)
	}
}

/* ---------- profielblobs ---------- */

func TestProfielRoundTrip(t *testing.T) {
	s, _ := newTestServer(t, nil)
	id := "a1b2c3d4e5f6a7b8"
	w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("versleuteld-blob-1"))
	if w.Code != 204 {
		t.Fatalf("eerste PUT: status %d", w.Code)
	}
	w = do(t, s, "GET", "/v1/profile/"+id, testSecret, nil)
	if w.Code != 200 || w.Body.String() != "versleuteld-blob-1" {
		t.Fatalf("GET: status %d, body %q", w.Code, w.Body.String())
	}
	w = do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("versleuteld-blob-2"))
	if w.Code != 204 {
		t.Fatalf("tweede PUT: status %d", w.Code)
	}
	w = do(t, s, "GET", "/v1/profile/"+id, testSecret, nil)
	if body := w.Body.String(); body != "versleuteld-blob-2" {
		t.Fatalf("na update: body %q", body)
	}
}

func TestProfielFoutIsOnbekend(t *testing.T) {
	s, _ := newTestServer(t, nil)
	id := "a1b2c3d4e5f6a7b8"
	do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob"))

	// fout secret, onbekend id, ongeldig id en ontbrekende auth: allemaal
	// exact hetzelfde antwoord, dus niets valt te peilen
	responses := []*httptest.ResponseRecorder{
		do(t, s, "GET", "/v1/profile/"+id, "een-ander-fout-secret-hier", nil),
		do(t, s, "GET", "/v1/profile/ffffffffffffffff", testSecret, nil),
		// ".." zelf komt nooit bij de handler (de mux herschrijft het pad),
		// maar een id met punten wel en dat moet de validatie tegenhouden
		do(t, s, "GET", "/v1/profile/heeft.punten.hier", testSecret, nil),
		do(t, s, "GET", "/v1/profile/"+id, "", nil),
	}
	for i, w := range responses {
		if w.Code != 404 {
			t.Errorf("geval %d: status %d, wil 404", i, w.Code)
		}
		if w.Body.String() != responses[0].Body.String() {
			t.Errorf("geval %d: ander body dan geval 0", i)
		}
	}
	// en het blob is niet aangeraakt door de foute PUT-poging
	w := do(t, s, "PUT", "/v1/profile/"+id, "een-ander-fout-secret-hier", []byte("kaping"))
	if w.Code != 404 {
		t.Fatalf("PUT met fout secret: status %d", w.Code)
	}
	w = do(t, s, "GET", "/v1/profile/"+id, testSecret, nil)
	if w.Body.String() != "blob" {
		t.Fatalf("blob veranderd door foute PUT: %q", w.Body.String())
	}
}

func TestProfielLimieten(t *testing.T) {
	s, _ := newTestServer(t, nil)
	id := "a1b2c3d4e5f6a7b8"
	w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, bytes.Repeat([]byte("x"), maxBlob+1))
	if w.Code != 413 {
		t.Errorf("te groot blob: status %d, wil 413", w.Code)
	}
	w = do(t, s, "PUT", "/v1/profile/"+id, testSecret, nil)
	if w.Code != 400 {
		t.Errorf("leeg blob: status %d, wil 400", w.Code)
	}
	w = do(t, s, "PUT", "/v1/profile/"+id, "kort", []byte("blob"))
	if w.Code != 404 {
		t.Errorf("te kort secret: status %d, wil 404", w.Code)
	}
}

func TestProfielAccountsBegrensd(t *testing.T) {
	dir := t.TempDir()
	s, _ := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	for _, id := range []string{"a1b2c3d4e5f6a7b8", "b1b2c3d4e5f6a7b8"} {
		w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob"))
		if w.Code != 204 {
			t.Fatalf("aanmaken %s: status %d", id, w.Code)
		}
		// een tweede schrijven bevestigt: alleen bevestigde profielen houden een nieuw id tegen
		if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != 204 {
			t.Fatalf("bevestigen %s: status %d", id, w.Code)
		}
	}
	// vol geeft hetzelfde 404 als elk ander falen: geen vol-orakel
	w := do(t, s, "PUT", "/v1/profile/d1b2c3d4e5f6a7b8", testSecret, []byte("blob"))
	if w.Code != 404 {
		t.Errorf("derde account boven limiet: status %d, wil 404", w.Code)
	}
	// bestaande accounts blijven gewoon schrijfbaar
	w = do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("update"))
	if w.Code != 204 {
		t.Errorf("update binnen limiet: status %d, wil 204", w.Code)
	}
	// en de teller telt bestaande bestanden mee na een herstart
	s2, _ := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	w = do(t, s2, "PUT", "/v1/profile/d1b2c3d4e5f6a7b8", testSecret, []byte("blob"))
	if w.Code != 404 {
		t.Errorf("na herstart boven limiet: status %d, wil 404", w.Code)
	}
}

func TestProfielOverleeftHerstart(t *testing.T) {
	dir := t.TempDir()
	s1, _ := newTestServer(t, func(c *config) { c.dataDir = dir })
	id := "a1b2c3d4e5f6a7b8"
	do(t, s1, "PUT", "/v1/profile/"+id, testSecret, []byte("blijvend-blob"))

	s2, _ := newTestServer(t, func(c *config) { c.dataDir = dir })
	w := do(t, s2, "GET", "/v1/profile/"+id, testSecret, nil)
	if w.Code != 200 || w.Body.String() != "blijvend-blob" {
		t.Fatalf("na herstart: status %d, body %q", w.Code, w.Body.String())
	}
}

func profielBestaatOpSchijf(t *testing.T, dir, id string) bool {
	t.Helper()
	_, err := os.Stat(filepath.Join(dir, id+".json"))
	return err == nil
}

// Een profiel waar een jaar niet in geschreven is, bestaat niet meer: lezen
// geeft hetzelfde antwoord als een onbekend profiel, het id is weer vrij, en
// het bestand gaat van de schijf zonder plek in de limiet te houden.
func TestProfielVerlooptNaEenJaarZonderSchrijven(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	oud, vers := "a1b2c3d4e5f6a7b8", "b1b2c3d4e5f6a7b8"
	if w := do(t, s, "PUT", "/v1/profile/"+oud, testSecret, []byte("oud-blob")); w.Code != 204 {
		t.Fatalf("aanmaken: status %d", w.Code)
	}
	if w := do(t, s, "PUT", "/v1/profile/"+oud, testSecret, []byte("oud-blob")); w.Code != 204 {
		t.Fatalf("bevestigen: status %d", w.Code)
	}
	klok.advance(200 * 24 * time.Hour)
	if w := do(t, s, "PUT", "/v1/profile/"+vers, testSecret, []byte("vers-blob")); w.Code != 204 {
		t.Fatalf("tweede aanmaken: status %d", w.Code)
	}
	if w := do(t, s, "PUT", "/v1/profile/"+vers, testSecret, []byte("vers-blob")); w.Code != 204 {
		t.Fatalf("tweede bevestigen: status %d", w.Code)
	}

	// lezen houdt een profiel niet in leven: alleen schrijven telt
	klok.advance(165*24*time.Hour - time.Second)
	if w := do(t, s, "GET", "/v1/profile/"+oud, testSecret, nil); w.Code != 200 || w.Body.String() != "oud-blob" {
		t.Fatalf("een seconde voor het jaar om is: status %d, body %q", w.Code, w.Body.String())
	}
	klok.advance(time.Second)
	if w := do(t, s, "GET", "/v1/profile/"+oud, testSecret, nil); w.Code != 404 {
		t.Errorf("een jaar na het laatste schrijven: status %d, wil 404 zoals een onbekend profiel", w.Code)
	}
	if w := do(t, s, "GET", "/v1/profile/"+vers, testSecret, nil); w.Code != 200 {
		t.Errorf("een profiel van 165 dagen: status %d, wil 200", w.Code)
	}

	// de limiet is 2 en beide plekken staan nog op schijf: een derde profiel
	// past alleen als het verlopen profiel zijn plek vrijgeeft
	derde := "c1b2c3d4e5f6a7b8"
	if w := do(t, s, "PUT", "/v1/profile/"+derde, testSecret, []byte("derde-blob")); w.Code != 204 {
		t.Errorf("nieuw profiel naast een verlopen profiel bij een volle limiet: status %d, wil 204", w.Code)
	}
	if profielBestaatOpSchijf(t, dir, oud) {
		t.Errorf("het verlopen profiel staat nog op schijf")
	}
	if !profielBestaatOpSchijf(t, dir, vers) || !profielBestaatOpSchijf(t, dir, derde) {
		t.Errorf("een levend profiel is van de schijf verdwenen")
	}

	// het id van het verlopen profiel is vrij: een ander secret claimt het,
	// en het oude secret komt er niet meer in
	ander := "een-ander-lang-genoeg-testsecret"
	if w := do(t, s, "PUT", "/v1/profile/"+vers, testSecret, []byte("vers-2")); w.Code != 204 {
		t.Fatalf("schrijven in een levend profiel: status %d", w.Code)
	}
	klok.advance(365 * 24 * time.Hour)
	if w := do(t, s, "PUT", "/v1/profile/"+vers, ander, []byte("nieuw-eigenaar")); w.Code != 204 {
		t.Errorf("een verlopen id opnieuw claimen bij een volle limiet: status %d, wil 204", w.Code)
	}
	if w := do(t, s, "GET", "/v1/profile/"+vers, testSecret, nil); w.Code != 404 {
		t.Errorf("het oude secret op een opnieuw geclaimd id: status %d, wil 404", w.Code)
	}
	if w := do(t, s, "GET", "/v1/profile/"+vers, ander, nil); w.Code != 200 || w.Body.String() != "nieuw-eigenaar" {
		t.Errorf("het nieuwe secret: status %d, body %q", w.Code, w.Body.String())
	}
}

// Een server die start, laat een verlopen profiel niet op schijf en telt
// het niet mee in de limiet.
func TestProfielVerlopenBijStart(t *testing.T) {
	dir := t.TempDir()
	s1, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 1 })
	oud := "a1b2c3d4e5f6a7b8"
	if w := do(t, s1, "PUT", "/v1/profile/"+oud, testSecret, []byte("oud-blob")); w.Code != 204 {
		t.Fatalf("aanmaken: status %d", w.Code)
	}
	nu := klok.now().Add(365 * 24 * time.Hour)
	s2, err := newServer(config{dataDir: dir, origins: s1.cfg.origins, redeemSlots: 8, maxAccounts: 1,
		now: func() time.Time { return nu }, fsync: func(*os.File) error { return nil }})
	if err != nil {
		t.Fatal(err)
	}
	if profielBestaatOpSchijf(t, dir, oud) {
		t.Errorf("na de start staat het verlopen profiel nog op schijf")
	}
	if s2.accounts != 0 {
		t.Errorf("na de start telt de server %d profielen, wil 0", s2.accounts)
	}
}

// Tussen twee keer opruimen staat een verlopen profiel nog op schijf en telt
// het mee; wie het id dan claimt, krijgt het ook als de limiet vol is, en de
// telling blijft gelijk. Opruimen gebeurt hoogstens eens per dag, en een
// herstart telt wat leeft en wat niet te lezen is.
func TestProfielVerlopenTussenTweeKeerOpruimen(t *testing.T) {
	dir := t.TempDir()
	s, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxAccounts = 2 })
	a, b, los, kapot := "a1b2c3d4e5f6a7b8", "b1b2c3d4e5f6a7b8", "c1b2c3d4e5f6a7b8", "d1b2c3d4e5f6a7b8"
	ander := "een-ander-secret-dat-ook-lang-genoeg-is"
	put := func(id, secret, wat string, wil int) {
		t.Helper()
		if w := do(t, s, "PUT", "/v1/profile/"+id, secret, []byte("blob")); w.Code != wil {
			t.Errorf("%s: status %d, wil %d", wat, w.Code, wil)
		} else if wil == 204 {
			do(t, s, "PUT", "/v1/profile/"+id, secret, []byte("blob")) // bevestigt
		}
	}
	put(a, testSecret, "a aanmaken", 204)
	klok.advance(365*24*time.Hour - time.Hour)
	put(b, testSecret, "b aanmaken, en opruimen terwijl a nog leeft", 204)
	klok.advance(2 * time.Hour)
	put(a, ander, "het verlopen id a claimen met de limiet vol", 204)
	if s.accounts != 2 {
		t.Errorf("na het claimen telt de server %d profielen, wil 2", s.accounts)
	}
	put("e1b2c3d4e5f6a7b8", testSecret, "een nieuw profiel met de limiet vol", 404)

	oudBestand := fmt.Sprintf(`{"secret_hash":"x","blob":"","updated":%d}`, klok.now().Add(-400*24*time.Hour).Unix())
	if err := os.WriteFile(filepath.Join(dir, los+".json"), []byte(oudBestand), 0o600); err != nil {
		t.Fatal(err)
	}
	klok.advance(21 * time.Hour)
	put(b, testSecret, "b schrijven binnen een dag na het opruimen", 204)
	if !profielBestaatOpSchijf(t, dir, los) {
		t.Errorf("binnen een dag na het opruimen is er opnieuw opgeruimd")
	}
	klok.advance(2 * time.Hour)
	put(b, testSecret, "b schrijven na een dag", 204)
	if profielBestaatOpSchijf(t, dir, los) {
		t.Errorf("na een dag is het verlopen profiel niet opgeruimd")
	}

	if err := os.WriteFile(filepath.Join(dir, kapot+".json"), []byte("geen json"), 0o600); err != nil {
		t.Fatal(err)
	}
	nu := klok.now()
	s2, err := newServer(config{dataDir: dir, origins: s.cfg.origins, redeemSlots: 8, maxAccounts: 2,
		now: func() time.Time { return nu }, fsync: func(*os.File) error { return nil }})
	if err != nil {
		t.Fatal(err)
	}
	if s2.accounts != 3 || !profielBestaatOpSchijf(t, dir, kapot) || !profielBestaatOpSchijf(t, dir, a) || !profielBestaatOpSchijf(t, dir, b) {
		t.Errorf("na een herstart: %d profielen, wil 3 (a, b en het onleesbare bestand, dat blijft staan)", s2.accounts)
	}
}

func toegangBody(t string) []byte {
	b, _ := json.Marshal(map[string]string{"toegang": t})
	return b
}

// Een profiel krijgt een andere sleutel: wie de sleutel van nu toont, zet er
// een nieuwe voor in de plaats. Daarna werkt alleen de nieuwe. Een sleutel of
// profiel dat niet klopt, geeft hetzelfde 404 als elk ander falen; een body
// die geen geldige vraag is, 400 nog voor de sleutel bekeken wordt. Geen van
// beide verandert iets.
func TestProfielKrijgtEenAndereSleutel(t *testing.T) {
	s, klok := newTestServer(t, nil)
	id := "a1b2c3d4e5f6a7b8"
	nieuw := "de-nieuwe-toegang-is-ook-lang-genoeg"
	pad := "/v1/profile/" + id + "/toegang"
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != 204 {
		t.Fatalf("aanmaken: status %d", w.Code)
	}
	if w := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("blob")); w.Code != 204 {
		t.Fatalf("bevestigen: status %d", w.Code)
	}
	nogOud := func(wat string) {
		t.Helper()
		if w := do(t, s, "GET", "/v1/profile/"+id, testSecret, nil); w.Code != 200 || w.Body.String() != "blob" {
			t.Errorf("%s: de oude sleutel werkt niet meer (status %d)", wat, w.Code)
		}
		if w := do(t, s, "GET", "/v1/profile/"+id, nieuw, nil); w.Code != 404 {
			t.Errorf("%s: de nieuwe sleutel werkt al (status %d)", wat, w.Code)
		}
	}
	for _, geval := range []struct {
		wat, pad, auth string
		body           []byte
	}{
		{"zonder sleutel", pad, "", toegangBody(nieuw)},
		{"met een verkeerde sleutel", pad, "een-verkeerd-maar-lang-genoeg-secret", toegangBody(nieuw)},
		{"voor een onbekend profiel", "/v1/profile/b1b2c3d4e5f6a7b8/toegang", testSecret, toegangBody(nieuw)},
		{"met een te korte nieuwe sleutel", pad, testSecret, toegangBody("kort")},
		{"met een te lange nieuwe sleutel", pad, testSecret, toegangBody(strings.Repeat("x", 129))},
		{"zonder nieuwe sleutel", pad, testSecret, []byte(`{}`)},
	} {
		if w := do(t, s, "POST", geval.pad, geval.auth, geval.body); w.Code != 404 {
			t.Errorf("%s: status %d, wil 404", geval.wat, w.Code)
		}
		nogOud(geval.wat)
	}
	for _, geval := range []struct {
		wat  string
		body []byte
	}{
		{"met een onbekend veld", []byte(`{"toegang":"` + nieuw + `","secret":"x"}`)},
		{"zonder json", []byte("toegang=" + nieuw)},
		{"met tekst na het object", []byte(`{"toegang":"` + nieuw + `"} {}`)},
	} {
		if w := do(t, s, "POST", pad, testSecret, geval.body); w.Code != 400 {
			t.Errorf("%s: status %d, wil 400", geval.wat, w.Code)
		}
		nogOud(geval.wat)
	}

	klok.advance(300 * 24 * time.Hour)
	if w := do(t, s, "POST", pad, testSecret, toegangBody(nieuw)); w.Code != 204 {
		t.Fatalf("de sleutel wisselen: status %d, wil 204", w.Code)
	}
	if w := do(t, s, "GET", "/v1/profile/"+id, testSecret, nil); w.Code != 404 {
		t.Errorf("de oude sleutel na het wisselen: status %d, wil 404", w.Code)
	}
	if w := do(t, s, "POST", pad, testSecret, toegangBody(nieuw)); w.Code != 404 {
		t.Errorf("nog eens wisselen met de oude sleutel: status %d, wil 404", w.Code)
	}
	if w := do(t, s, "GET", "/v1/profile/"+id, nieuw, nil); w.Code != 200 || w.Body.String() != "blob" {
		t.Errorf("de nieuwe sleutel leest: status %d, body %q", w.Code, w.Body.String())
	}
	if w := do(t, s, "PUT", "/v1/profile/"+id, nieuw, []byte("blob-2")); w.Code != 204 {
		t.Errorf("de nieuwe sleutel schrijft: status %d", w.Code)
	}

	// een verlopen profiel wisselt niet meer van sleutel
	klok.advance(364 * 24 * time.Hour)
	if w := do(t, s, "GET", "/v1/profile/"+id, nieuw, nil); w.Code != 200 {
		t.Errorf("364 dagen na het laatste schrijven: status %d, wil 200", w.Code)
	}
	klok.advance(24 * time.Hour)
	if w := do(t, s, "POST", pad, nieuw, toegangBody("nog-een-nieuwe-lange-genoeg-toegang")); w.Code != 404 {
		t.Errorf("de sleutel van een verlopen profiel wisselen: status %d, wil 404", w.Code)
	}
}

/* ---------- CORS en gezondheid ---------- */

func TestCORS(t *testing.T) {
	s, _ := newTestServer(t, nil)
	vraag := func(methode, pad, origin string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(methode, pad, nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		return w
	}
	corsKoppen := func(w *httptest.ResponseRecorder) []string {
		var koppen []string
		for k := range w.Header() {
			if strings.HasPrefix(k, "Access-Control-") {
				koppen = append(koppen, k)
			}
		}
		return koppen
	}

	for _, o := range []string{"https://evert.lammerts.online", "schaakheld://app"} {
		w := vraag("OPTIONS", "/v1/link", o)
		if w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != o {
			t.Errorf("preflight van %s: status %d, ACAO %q", o, w.Code, w.Header().Get("Access-Control-Allow-Origin"))
		}
		if m := w.Header().Get("Access-Control-Allow-Methods"); m != "GET, PUT, POST, DELETE, OPTIONS" {
			t.Errorf("%s: allow-methods %q", o, m)
		}
		if h := w.Header().Get("Access-Control-Allow-Headers"); !strings.Contains(h, "Authorization") {
			t.Errorf("%s: Authorization mist in allow-headers: %q", o, h)
		}
		if v := w.Header().Get("Vary"); v != "Origin" {
			t.Errorf("%s: Vary %q, wil Origin", o, v)
		}
		w = vraag("GET", "/healthz", o)
		if w.Code != 200 || w.Header().Get("Access-Control-Allow-Origin") != o || w.Header().Get("Vary") != "Origin" {
			t.Errorf("GET van %s: status %d, ACAO %q, Vary %q", o, w.Code, w.Header().Get("Access-Control-Allow-Origin"), w.Header().Get("Vary"))
		}
	}

	// alleen precies een origin van de lijst telt: een ander schema, een
	// andere poort, een slash erachter, een langere host of hoofdletters niet
	for _, o := range []string{
		"https://kwaadaardig.example",
		"http://evert.lammerts.online",
		"https://evert.lammerts.online:8443",
		"https://evert.lammerts.online/",
		"https://evert.lammerts.online.kwaadaardig.example",
		"HTTPS://EVERT.LAMMERTS.ONLINE",
		"schaakheld://app.example",
		"SCHAAKHELD://APP",
		"null",
	} {
		for _, w := range []*httptest.ResponseRecorder{vraag("OPTIONS", "/v1/link", o), vraag("GET", "/healthz", o)} {
			if k := corsKoppen(w); len(k) != 0 {
				t.Errorf("vreemde origin %s kreeg CORS-koppen %v", o, k)
			}
			if v := w.Header().Get("Vary"); v != "Origin" {
				t.Errorf("%s: Vary %q, wil Origin", o, v)
			}
		}
	}

	w := vraag("OPTIONS", "/v1/link", "")
	if k := corsKoppen(w); len(k) != 0 || w.Header().Get("Vary") != "" {
		t.Errorf("zonder Origin: CORS-koppen %v, Vary %q", k, w.Header().Get("Vary"))
	}
}

// [8.9] zonder -origin laat de server het eigen adres schaakdraak.app, de twee adressen van daarvoor en de iOS-app toe,
// voor een verzoek en voor de relay
func TestStandaardOriginsKennenElkAdres(t *testing.T) {
	origins, err := leesOrigins(standaardOrigins)
	if err != nil {
		t.Fatal(err)
	}
	s, _ := newTestServer(t, func(c *config) { c.origins = origins })
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, o := range []string{"https://schaakdraak.app", "https://schaakheld.app", "https://evert.lammerts.online", "schaakheld://app"} {
		req := httptest.NewRequest("OPTIONS", "/v1/profile/abcdefgh12345678", nil)
		req.Header.Set("Origin", o)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != o {
			t.Errorf("preflight van %s: status %d, ACAO %q", o, w.Code, w.Header().Get("Access-Control-Allow-Origin"))
		}
		c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(ts.URL, "http")+"/v1/room/ws",
			&websocket.DialOptions{HTTPHeader: http.Header{"Origin": {o}}})
		if err != nil {
			t.Errorf("origin %s: de relay ging niet open: %v", o, err)
			continue
		}
		c.CloseNow()
	}
}

func TestOriginLijst(t *testing.T) {
	goed := []struct {
		in  string
		uit []string
	}{
		{standaardOrigins, []string{"https://schaakdraak.app", "https://schaakheld.app", "https://evert.lammerts.online", "schaakheld://app"}},
		{"https://evert.lammerts.online", []string{"https://evert.lammerts.online"}},
		{"http://127.0.0.1:8719", []string{"http://127.0.0.1:8719"}},
		{" https://a.example ,  schaakheld://app ", []string{"https://a.example", "schaakheld://app"}},
		{"HTTPS://Evert.Lammerts.Online,SchaakHeld://App", []string{"https://evert.lammerts.online", "schaakheld://app"}},
	}
	for _, g := range goed {
		uit, err := leesOrigins(g.in)
		if err != nil || !reflect.DeepEqual(uit, g.uit) {
			t.Errorf("leesOrigins(%q) = %q, %v; wil %q", g.in, uit, err, g.uit)
		}
	}

	for _, f := range []string{
		"", " ", ",", "https://a.example,", "https://a.example,,schaakheld://app",
		"evert.lammerts.online", "https://", "://a.example", "*",
		"https://a.example/", "https://a.example/schaakheld", "https://a.example?x=1",
		"https://a.example#x", "https://iemand@a.example", "https://*.example",
		"https://a.example:", "https://a.example:poort", "https://[::1]:8484",
	} {
		if uit, err := leesOrigins(f); err == nil {
			t.Errorf("leesOrigins(%q) = %q, wil een fout", f, uit)
		}
	}

	if _, err := leesOrigins("https://a.example, HTTPS://B.example/ "); err == nil || !strings.Contains(err.Error(), `"HTTPS://B.example/"`) {
		t.Errorf("de fout noemt de origin niet zoals hij getypt is: %v", err)
	}
}

func TestGeenOpsomming(t *testing.T) {
	// de kernbelofte: er bestaat geen pad dat iets teruggeeft zonder dat je
	// vooraf een code of secret bezit
	s, _ := newTestServer(t, nil)
	do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("blob"))
	for _, path := range []string{"/v1/profile", "/v1/profile/", "/v1/link", "/v1", "/"} {
		w := do(t, s, "GET", path, "", nil)
		if w.Code == 200 {
			t.Errorf("GET %s gaf 200; body: %q", path, w.Body.String())
		}
		if strings.Contains(w.Body.String(), "a1b2c3d4") {
			t.Errorf("GET %s lekt een account-id", path)
		}
	}
}

func TestHealthz(t *testing.T) {
	s, _ := newTestServer(t, nil)
	w := do(t, s, "GET", "/healthz", "", nil)
	if w.Code != 200 {
		t.Fatalf("status %d", w.Code)
	}
	if body, _ := io.ReadAll(w.Body); string(body) != "ok\n" {
		t.Fatalf("body %q", body)
	}
}

func TestSchrijvenSpoeltBestandEnMap(t *testing.T) {
	dir := t.TempDir()
	var gespoeld []string
	s, _ := newTestServer(t, func(c *config) {
		c.dataDir = dir
		c.fsync = func(f *os.File) error { gespoeld = append(gespoeld, f.Name()); return nil }
	})
	eerstBestandDanMap := func(wat, waar string) {
		t.Helper()
		if len(gespoeld) != 2 || filepath.Dir(gespoeld[0]) != waar ||
			!strings.HasPrefix(filepath.Base(gespoeld[0]), ".tmp-") || gespoeld[1] != waar {
			t.Fatalf("%s spoelde %q; wil eerst het tijdelijke bestand, dan de map %s", wat, gespoeld, waar)
		}
		gespoeld = nil
	}
	bewijs, bus := potjeBus("a")
	if a := schrijfPotjeAls(s, bewijs, bus, "staat", ""); a.code != 204 {
		t.Fatalf("een staat schrijven: %+v", a)
	}
	eerstBestandDanMap("een staat schrijven", filepath.Join(dir, "potjes"))
	if c := do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("profiel")).Code; c != 204 {
		t.Fatalf("een profiel bewaren: %d", c)
	}
	eerstBestandDanMap("een profiel bewaren", dir)
}

func TestZonderInstellingSpoeltDeServerEcht(t *testing.T) {
	s, err := newServer(config{dataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if reflect.ValueOf(s.cfg.fsync).Pointer() != reflect.ValueOf((*os.File).Sync).Pointer() {
		t.Fatal("zonder instelling hoort de server te spoelen met (*os.File).Sync")
	}
}
