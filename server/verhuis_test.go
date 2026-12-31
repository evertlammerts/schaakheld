package main

import (
	"bytes"
	"fmt"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"testing/iotest"
	"time"
)

// Een verhuisdoos: het oude adres van de app legt alles wat een apparaat
// heeft versleuteld op de server, het nieuwe adres leest hem en claimt hem
// door hem te wissen. De server kent alleen het id en de hash van de sleutel.

const (
	doosID      = "Zm9vYmFyZGVlbG51bDAwMQ"
	doosAnder   = "QmFyYmF6ZGVlbG51bDAwMg"
	doosSleutel = "de-toegang-van-de-doos-is-lang-genoeg"
)

func doosPad(id string) string { return "/v1/verhuis/" + id }

func doosOpSchijf(t *testing.T, s *server, id string) bool {
	t.Helper()
	_, err := os.Stat(filepath.Join(s.cfg.dataDir, verhuisMap, id))
	return err == nil
}

func zetDoosOp(t *testing.T, s *server, id string, inhoud []byte) {
	t.Helper()
	if w := do(t, s, "PUT", doosPad(id), doosSleutel, inhoud); w.Code != 204 {
		t.Fatalf("een doos zetten: status %d, wil 204", w.Code)
	}
}

func leesDoosTerug(t *testing.T, s *server, id string) (int, []byte) {
	t.Helper()
	w := do(t, s, "GET", doosPad(id), doosSleutel, nil)
	return w.Code, w.Body.Bytes()
}

// Lezen en wissen vragen de sleutel; een verkeerde, ontbrekende of te korte
// sleutel en een onbekend id geven hetzelfde 404 en laten de doos staan.
func TestDoosVraagtDeSleutel(t *testing.T) {
	s, _ := newTestServer(t, nil)
	if w := do(t, s, "PUT", doosPad(doosID), "", []byte("doos")); w.Code != 404 {
		t.Errorf("zetten zonder sleutel: status %d, wil 404", w.Code)
	}
	if w := do(t, s, "PUT", doosPad("..%2fx"), doosSleutel, []byte("doos")); w.Code != 404 {
		t.Errorf("zetten met een id met een punt: status %d, wil 404", w.Code)
	}
	if c, _ := leesDoosTerug(t, s, doosID); c != 404 {
		t.Fatalf("na zetten zonder sleutel staat er een doos: status %d", c)
	}
	zetDoosOp(t, s, doosID, []byte("de inhoud"))
	w := do(t, s, "GET", doosPad(doosID), doosSleutel, nil)
	if w.Code != 200 || w.Body.String() != "de inhoud" || w.Header().Get("Content-Type") != "application/octet-stream" {
		t.Fatalf("lezen: status %d, %q, %q", w.Code, w.Body.String(), w.Header().Get("Content-Type"))
	}
	for _, g := range []struct{ wat, id, auth string }{
		{"zonder sleutel", doosID, ""},
		{"met een verkeerde sleutel", doosID, "een-verkeerde-maar-lang-genoeg-sleutel"},
		{"met een te korte sleutel", doosID, "kort"},
		{"van een onbekend id", doosAnder, doosSleutel},
		{"met een id met een punt", "..%2fx", doosSleutel},
	} {
		for _, methode := range []string{"GET", "DELETE"} {
			if w := do(t, s, methode, doosPad(g.id), g.auth, nil); w.Code != 404 || w.Body.String() != "niet gevonden\n" {
				t.Errorf("%s %s: status %d %q, wil 404", methode, g.wat, w.Code, w.Body.String())
			}
		}
		if c, b := leesDoosTerug(t, s, doosID); c != 200 || string(b) != "de inhoud" {
			t.Errorf("na %s is de doos weg of anders: status %d", g.wat, c)
		}
	}
}

// Een doos wordt een keer geschreven: een tweede PUT naar hetzelfde id, met
// welke sleutel ook, verandert niets.
func TestDoosEenKeerSchrijven(t *testing.T) {
	s, _ := newTestServer(t, nil)
	zetDoosOp(t, s, doosID, []byte("eerst"))
	for _, auth := range []string{doosSleutel, "een-andere-sleutel-die-lang-genoeg-is"} {
		if w := do(t, s, "PUT", doosPad(doosID), auth, []byte("daarna")); w.Code != 409 {
			t.Errorf("een tweede PUT: status %d, wil 409", w.Code)
		}
	}
	if c, b := leesDoosTerug(t, s, doosID); c != 200 || string(b) != "eerst" {
		t.Errorf("na een tweede PUT: status %d, %q, wil de eerste inhoud", c, b)
	}
	if n := s.dozenNu(); n != 1 {
		t.Errorf("%d dozen, wil 1", n)
	}
}

// Wissen claimt de doos: 200 alleen voor wie hem weghaalde, daarna 404. Van
// twee wissers tegelijk krijgt precies een 200.
func TestDoosClaimPreciesEen(t *testing.T) {
	s, _ := newTestServer(t, nil)
	zetDoosOp(t, s, doosID, []byte("doos"))
	if w := do(t, s, "DELETE", doosPad(doosID), doosSleutel, nil); w.Code != 200 {
		t.Fatalf("wissen: status %d, wil 200", w.Code)
	}
	if doosOpSchijf(t, s, doosID) {
		t.Error("na het wissen staat de doos nog op schijf")
	}
	for _, methode := range []string{"GET", "DELETE"} {
		if w := do(t, s, methode, doosPad(doosID), doosSleutel, nil); w.Code != 404 {
			t.Errorf("%s na het wissen: status %d, wil 404", methode, w.Code)
		}
	}
	for ronde := 0; ronde < 20; ronde++ {
		zetDoosOp(t, s, doosID, []byte("doos"))
		var wg sync.WaitGroup
		codes := make([]int, 2)
		for i := range codes {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				codes[i] = do(t, s, "DELETE", doosPad(doosID), doosSleutel, nil).Code
			}(i)
		}
		wg.Wait()
		if !(codes[0] == 200 && codes[1] == 404 || codes[0] == 404 && codes[1] == 200) {
			t.Fatalf("ronde %d: twee wissers kregen %v, wil een 200 en een 404", ronde, codes)
		}
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "claimed"), 21)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "boxes"), 0)
}

// Een doos leeft een dag vanaf zijn PUT. Een verlopen doos is er niet meer,
// ook niet op schijf, en de veeg van de profielen haalt hem ook weg.
func TestDoosLeeftEenDag(t *testing.T) {
	s, klok := newTestServer(t, nil)
	zetDoosOp(t, s, doosID, []byte("doos"))
	klok.advance(verhuisTTL - time.Second)
	if c, _ := leesDoosTerug(t, s, doosID); c != 200 {
		t.Fatalf("een seconde voor het einde: status %d, wil 200", c)
	}
	klok.advance(time.Second)
	for _, methode := range []string{"DELETE", "GET"} {
		if w := do(t, s, methode, doosPad(doosID), doosSleutel, nil); w.Code != 404 {
			t.Errorf("%s na een dag: status %d, wil 404", methode, w.Code)
		}
	}
	if doosOpSchijf(t, s, doosID) {
		t.Error("een verlopen doos staat nog op schijf")
	}
	zetDoosOp(t, s, doosID, []byte("een nieuwe doos onder hetzelfde id"))

	zetDoosOp(t, s, doosAnder, []byte("doos"))
	klok.advance(verhuisTTL)
	s.mu.Lock()
	s.veegProfielenLocked()
	s.mu.Unlock()
	if doosOpSchijf(t, s, doosAnder) || doosOpSchijf(t, s, doosID) {
		t.Error("na de veeg van de profielen staat een verlopen doos nog op schijf")
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "expired"), 3)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "stored"), 3)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "claimed"), 0)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "boxes"), 0)
}

// Een doos ligt op schijf: een nieuwe start kent hem, met zijn sleutel, zijn
// einde en zijn plek in de grens. Wat geen geldige, levende doos is, gaat weg.
func TestDoosOverleeftEenHerstart(t *testing.T) {
	dir := t.TempDir()
	s1, klok := newTestServer(t, func(c *config) { c.dataDir = dir; c.maxVerhuis = 2 })
	groot := bytes.Repeat([]byte{0, 1, 2, '\n', 255}, 300000)
	zetDoosOp(t, s1, doosID, groot)
	zetDoosOp(t, s1, doosAnder, []byte("de tweede"))
	klok.advance(time.Hour)
	for _, naam := range []string{".tmp-123", "geen-id.txt", "a.b"} {
		if err := os.WriteFile(filepath.Join(dir, verhuisMap, naam), []byte("rommel"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, verhuisMap, "Q2FwdXRkZWVsbnVsMDAzMw"), []byte("geen kop"), 0o600); err != nil {
		t.Fatal(err)
	}
	start := func(nu time.Time) *server {
		s, err := newServer(config{dataDir: dir, origins: s1.cfg.origins, redeemSlots: 8, maxVerhuis: 2,
			perAdres: s1.cfg.perAdres, now: func() time.Time { return nu }, fsync: func(*os.File) error { return nil }})
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	s2 := start(klok.now())
	if c, b := leesDoosTerug(t, s2, doosID); c != 200 || !bytes.Equal(b, groot) {
		t.Fatalf("na de herstart: status %d, %d bytes, wil 200 en dezelfde %d bytes", c, len(b), len(groot))
	}
	if w := do(t, s2, "GET", doosPad(doosID), "een-verkeerde-maar-lang-genoeg-sleutel", nil); w.Code != 404 {
		t.Errorf("na de herstart met een verkeerde sleutel: status %d, wil 404", w.Code)
	}
	if w := do(t, s2, "PUT", doosPad(doosID), doosSleutel, []byte("over")); w.Code != 409 {
		t.Errorf("na de herstart een tweede PUT: status %d, wil 409", w.Code)
	}
	if w := do(t, s2, "PUT", doosPad("TmlldXdlZG9vc251bDAwNA"), doosSleutel, []byte("derde")); w.Code != 503 {
		t.Errorf("na de herstart telt de grens de twee dozen niet: status %d, wil 503", w.Code)
	}
	for _, naam := range []string{".tmp-123", "geen-id.txt", "a.b", "Q2FwdXRkZWVsbnVsMDAzMw"} {
		if _, err := os.Stat(filepath.Join(dir, verhuisMap, naam)); err == nil {
			t.Errorf("na de start staat %s nog in de map", naam)
		}
	}
	if w := do(t, s2, "DELETE", doosPad(doosID), doosSleutel, nil); w.Code != 200 {
		t.Errorf("na de herstart wissen: status %d, wil 200", w.Code)
	}
	s3 := start(klok.now().Add(verhuisTTL))
	if n := s3.dozenNu(); n != 0 {
		t.Errorf("een start na het einde telt %d dozen, wil 0", n)
	}
	if doosOpSchijf(t, s3, doosAnder) {
		t.Error("een start na het einde laat de verlopen doos op schijf")
	}
}

// Een adres zet hoogstens tien nieuwe dozen per dag, met 429 daarboven; een
// ander adres heeft zijn eigen tien, en een dag later mag het weer.
func TestDoosQuotaPerAdres(t *testing.T) {
	s, klok := newTestServer(t, func(c *config) { c.perAdres.Verhuis = 0 })
	var ids []string
	for i := 0; i < 11; i++ {
		ids = append(ids, fmt.Sprintf("ZG9vc251bW1lcjAwMDAw%02d", i))
	}
	for i, id := range ids[:10] {
		if w := doVan(s, "PUT", doosPad(id), "203.0.113.7", doosSleutel, []byte("doos")); w.Code != 204 {
			t.Fatalf("doos %d: status %d, wil 204", i+1, w.Code)
		}
		if i == 0 {
			// een geclaimde doos geeft zijn plek in de quota niet terug
			if w := doVan(s, "DELETE", doosPad(id), "203.0.113.7", doosSleutel, nil); w.Code != 200 {
				t.Fatalf("claimen: status %d", w.Code)
			}
		}
	}
	if w := doVan(s, "PUT", doosPad(ids[10]), "203.0.113.7", doosSleutel, []byte("doos")); w.Code != 429 {
		t.Errorf("een elfde doos van hetzelfde adres: status %d, wil 429", w.Code)
	}
	if c, _ := leesDoosTerug(t, s, ids[10]); c != 404 {
		t.Errorf("de geweigerde doos staat er toch: status %d", c)
	}
	if w := doVan(s, "PUT", doosPad(ids[10]), "198.51.100.9", doosSleutel, []byte("doos")); w.Code != 204 {
		t.Errorf("een doos van een ander adres: status %d, wil 204", w.Code)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "boxes"), 1)
	klok.advance(24 * time.Hour)
	if w := doVan(s, "PUT", doosPad(ids[0]), "203.0.113.7", doosSleutel, []byte("doos")); w.Code != 204 {
		t.Errorf("een dag later: status %d, wil 204", w.Code)
	}
}

// Hoogstens maxVerhuis dozen tegelijk: daarboven 503, tot er een weg is.
func TestDoosVol(t *testing.T) {
	s, klok := newTestServer(t, func(c *config) { c.maxVerhuis = 2 })
	zetDoosOp(t, s, doosID, []byte("een"))
	klok.advance(time.Hour)
	zetDoosOp(t, s, doosAnder, []byte("twee"))
	derde := "RGVyZGVkb29zbnVsMDAwMw"
	if w := do(t, s, "PUT", doosPad(derde), doosSleutel, []byte("drie")); w.Code != 503 {
		t.Fatalf("een derde doos bij een grens van twee: status %d, wil 503", w.Code)
	}
	if c, _ := leesDoosTerug(t, s, doosID); c != 200 {
		t.Errorf("een volle tabel maakt plaats: de eerste doos is weg (status %d)", c)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_full_total", "table", "boxes"), 1)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "boxes"), 2)
	m.wil(t, meetSleutel("schaakheld_capacity", "table", "boxes"), 2)
	if w := do(t, s, "DELETE", doosPad(doosID), doosSleutel, nil); w.Code != 200 {
		t.Fatalf("claimen: status %d", w.Code)
	}
	zetDoosOp(t, s, derde, []byte("drie"))
	klok.advance(verhuisTTL)
	zetDoosOp(t, s, doosID, []byte("vier, op de plek van de verlopen dozen"))
}

// Een doos van hoogstens 4 MiB past; een byte meer krijgt 413 en zet niets.
func TestDoosTeGroot(t *testing.T) {
	s, _ := newTestServer(t, nil)
	precies := bytes.Repeat([]byte{7}, maxVerhuisBlob)
	zetDoosOp(t, s, doosID, precies)
	if c, b := leesDoosTerug(t, s, doosID); c != 200 || !bytes.Equal(b, precies) {
		t.Errorf("een doos van precies de grens: status %d, %d bytes", c, len(b))
	}
	w := do(t, s, "PUT", doosPad(doosAnder), doosSleutel, append(precies, 7))
	if w.Code != 413 {
		t.Errorf("een byte te veel: status %d, wil 413", w.Code)
	}
	if c, _ := leesDoosTerug(t, s, doosAnder); c != 404 {
		t.Errorf("de te grote doos staat er toch: status %d", c)
	}
	if w := do(t, s, "PUT", doosPad(doosAnder), doosSleutel, nil); w.Code != 400 {
		t.Errorf("een lege doos: status %d, wil 400", w.Code)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "too_big"), 1)
	m.wil(t, meetSleutel("schaakheld_boxes_total", "event", "stored"), 1)
}

// Een doos die onderweg afbreekt, is niet te groot: 400, geen doos, en de
// metrics tellen hem niet als te groot.
func TestDoosDieAfbreekt(t *testing.T) {
	s, _ := newTestServer(t, nil)
	req := httptest.NewRequest("PUT", doosPad(doosID), io.MultiReader(bytes.NewReader([]byte("een begin")), iotest.ErrReader(io.ErrUnexpectedEOF)))
	req.Header.Set("Authorization", "Bearer "+doosSleutel)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	if w.Code != 400 {
		t.Errorf("een doos die afbreekt: status %d, wil 400", w.Code)
	}
	if c, _ := leesDoosTerug(t, s, doosID); c != 404 || doosOpSchijf(t, s, doosID) {
		t.Errorf("de afgebroken doos staat er toch: status %d", c)
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_boxes_total", "event", "too_big"), 0)
}

// De grenzen zijn instellingen, met 64 dozen en 10 per adres per dag als
// standaard; de metrics melden de grens die geldt.
func TestDoosGrenzenZijnInstellingen(t *testing.T) {
	s, err := newServer(config{dataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_capacity", "table", "boxes"), 64)
	if s.cfg.perAdres.Verhuis != 10 {
		t.Errorf("standaard %d dozen per adres per dag, wil 10", s.cfg.perAdres.Verhuis)
	}
	s2, _ := newTestServer(t, func(c *config) { c.maxVerhuis = 5 })
	scrape(t, s2).wil(t, meetSleutel("schaakheld_capacity", "table", "boxes"), 5)
}

// telLezer telt hoe vaak de server de body leest.
type telLezer struct {
	r io.Reader
	n atomic.Int32
}

func (l *telLezer) Read(p []byte) (int, error) {
	l.n.Add(1)
	return l.r.Read(p)
}

// wachtLezer sluit begonnen bij de eerste Read en geeft pas bytes als los dicht is.
type wachtLezer struct {
	r        io.Reader
	eenKeer  sync.Once
	begonnen chan struct{}
	los      chan struct{}
}

func (l *wachtLezer) Read(p []byte) (int, error) {
	l.eenKeer.Do(func() { close(l.begonnen) })
	<-l.los
	return l.r.Read(p)
}

func zetMetLezer(s *server, id, adres string, body io.Reader) *httptest.ResponseRecorder {
	req := httptest.NewRequest("PUT", doosPad(id), body)
	req.RemoteAddr = "127.0.0.1:4000"
	req.Header.Set("X-Real-IP", adres)
	req.Header.Set("Authorization", "Bearer "+doosSleutel)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}

// Een PUT die de server toch weigert, leest geen byte van zijn body: niet bij
// een adres over zijn quota, niet bij een volle tabel en niet bij een id dat
// al een doos heeft.
func TestDoosWeigertVoorHetLezen(t *testing.T) {
	const adres = "203.0.113.7"
	for _, g := range []struct {
		wat    string
		mut    func(*config)
		eerst  string
		status int
	}{
		{"een adres over zijn quota", func(c *config) { c.perAdres.Verhuis = 1 }, doosAnder, 429},
		{"een volle tabel", func(c *config) { c.maxVerhuis = 1 }, doosAnder, 503},
		{"een id met een doos", nil, doosID, 409},
	} {
		s, _ := newTestServer(t, g.mut)
		if w := doVan(s, "PUT", doosPad(g.eerst), adres, doosSleutel, []byte("eerst")); w.Code != 204 {
			t.Fatalf("%s: de eerste doos: status %d, wil 204", g.wat, w.Code)
		}
		body := &telLezer{r: bytes.NewReader(bytes.Repeat([]byte{7}, 1<<20))}
		if w := zetMetLezer(s, doosID, adres, body); w.Code != g.status {
			t.Errorf("%s: status %d, wil %d", g.wat, w.Code, g.status)
		}
		if n := body.n.Load(); n != 0 {
			t.Errorf("%s: de server las de body %d keer en weigerde daarna", g.wat, n)
		}
	}
}

// Terwijl een PUT zijn body leest, kan een andere de plek nemen: na het lezen
// kijkt de server opnieuw, en wie dan niet meer past, krijgt dezelfde
// weigering en schrijft niets.
func TestDoosKijktNaHetLezenOpnieuw(t *testing.T) {
	const adres = "203.0.113.7"
	for _, g := range []struct {
		wat    string
		mut    func(*config)
		ander  string
		status int
	}{
		{"het id", nil, doosID, 409},
		{"de quota van het adres", func(c *config) { c.perAdres.Verhuis = 1 }, doosAnder, 429},
		{"de tabel", func(c *config) { c.maxVerhuis = 1 }, doosAnder, 503},
	} {
		s, _ := newTestServer(t, g.mut)
		body := &wachtLezer{r: bytes.NewReader([]byte("de trage doos")), begonnen: make(chan struct{}), los: make(chan struct{})}
		klaar := make(chan int, 1)
		go func() { klaar <- zetMetLezer(s, doosID, adres, body).Code }()
		select {
		case <-body.begonnen:
		case c := <-klaar:
			t.Fatalf("%s: de trage doos kreeg %d voor hij las", g.wat, c)
		}
		if w := doVan(s, "PUT", doosPad(g.ander), adres, doosSleutel, []byte("de snelle doos")); w.Code != 204 {
			t.Fatalf("%s: de snelle doos: status %d, wil 204", g.wat, w.Code)
		}
		close(body.los)
		if c := <-klaar; c != g.status {
			t.Errorf("%s: de trage doos: status %d, wil %d", g.wat, c, g.status)
		}
		if c, b := leesDoosTerug(t, s, g.ander); c != 200 || string(b) != "de snelle doos" {
			t.Errorf("%s: de snelle doos is weg of anders: status %d, %q", g.wat, c, b)
		}
		if g.ander != doosID && doosOpSchijf(t, s, doosID) {
			t.Errorf("%s: de trage doos staat toch op schijf", g.wat)
		}
		scrape(t, s).wil(t, meetSleutel("schaakheld_boxes_total", "event", "stored"), 1)
	}
}

// De nepsleutel van de vergelijking zonder doos is zelf een sleutel die een
// verzoek kan sturen: met hem is een id zonder doos ook niet te claimen.
func TestDoosNepsleutelClaimtNiets(t *testing.T) {
	s, _ := newTestServer(t, nil)
	for _, methode := range []string{"DELETE", "GET"} {
		if w := do(t, s, methode, doosPad(doosID), "schaakheld-dummy", nil); w.Code != 404 {
			t.Errorf("%s van een id zonder doos met de nepsleutel: status %d, wil 404", methode, w.Code)
		}
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_boxes_total", "event", "claimed"), 0)
}

// Een doos die een server zette voordat de klok terugsprong, leeft na een
// herstart nog hoogstens een dag.
func TestDoosNaEenKlokDieTerugsprong(t *testing.T) {
	dir := t.TempDir()
	s1, klok := newTestServer(t, func(c *config) { c.dataDir = dir })
	zetDoosOp(t, s1, doosID, []byte("doos"))
	nu := klok.now().Add(-10 * 24 * time.Hour)
	s2, err := newServer(config{dataDir: dir, origins: s1.cfg.origins, redeemSlots: 8, maxVerhuis: 2,
		perAdres: s1.cfg.perAdres, now: func() time.Time { return nu }, fsync: func(*os.File) error { return nil }})
	if err != nil {
		t.Fatal(err)
	}
	if c, _ := leesDoosTerug(t, s2, doosID); c != 200 {
		t.Fatalf("na de herstart: status %d, wil 200", c)
	}
	nu = nu.Add(verhuisTTL)
	if c, _ := leesDoosTerug(t, s2, doosID); c != 404 {
		t.Errorf("een dag na de herstart: status %d, wil 404", c)
	}
}

// Twee PUTs die hun body nog lezen, houden hun plekken vast; de claim heeft
// een eigen rij en wacht er niet op.
func TestDoosClaimWachtNietOpTragePUTs(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.redeemSlots = 2; c.queueWait = 50 * time.Millisecond })
	zetDoosOp(t, s, doosAnder, []byte("de doos die het kind claimt"))
	var lezers []*wachtLezer
	klaar := make(chan int, 2)
	for _, id := range []string{"VHJhYWdUcmFhZ1RyYWFnMQ", "VHJhYWdUcmFhZ1RyYWFnMg"} {
		l := &wachtLezer{r: bytes.NewReader([]byte("x")), begonnen: make(chan struct{}), los: make(chan struct{})}
		lezers = append(lezers, l)
		go func(id string) { klaar <- zetMetLezer(s, id, "198.51.100.9", l).Code }(id)
		<-l.begonnen
	}
	if w := do(t, s, "DELETE", doosPad(doosAnder), doosSleutel, nil); w.Code != 200 {
		t.Errorf("de claim terwijl twee trage PUTs lezen: status %d, wil 200", w.Code)
	}
	for _, l := range lezers {
		close(l.los)
	}
	<-klaar
	<-klaar
}
