package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

// doVan doet een verzoek zoals nginx het doorgeeft: van de eigen machine, met het echte adres in X-Real-IP
func doVan(s *server, method, path, adres, auth string, body []byte) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(string(body)))
	req.RemoteAddr = "127.0.0.1:4000"
	req.Header.Set("X-Real-IP", adres)
	if auth != "" {
		req.Header.Set("Authorization", "Bearer "+auth)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}

func TestClientAdres(t *testing.T) {
	maak := func(remote, header string) *http.Request {
		r := httptest.NewRequest("GET", "/healthz", nil)
		r.RemoteAddr = remote
		if header != "" {
			r.Header.Set("X-Real-IP", header)
		}
		return r
	}
	for _, c := range []struct{ remote, header, wil string }{
		{"127.0.0.1:5000", "203.0.113.7", "203.0.113.7"},
		{"[::1]:5000", "203.0.113.7", "203.0.113.7"},
		{"127.0.0.1:5000", "", "127.0.0.1"},
		{"127.0.0.1:5000", "onzin", "127.0.0.1"},
		{"198.51.100.4:5000", "203.0.113.7", "198.51.100.4"},
		{"198.51.100.4:5000", "", "198.51.100.4"},
	} {
		if got := clientAdres(maak(c.remote, c.header)); got != c.wil {
			t.Errorf("van %s met X-Real-IP %q: %q, wil %q", c.remote, c.header, got, c.wil)
		}
	}
}

// een verzoek van elders mag zijn adres niet kiezen: wie X-Real-IP verandert, blijft hetzelfde adres
func TestQuotaVreemdeHeaderTeltNiet(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Kamers = 2 })
	for i := 0; i < 3; i++ {
		req := httptest.NewRequest("POST", "/v1/room", nil)
		req.RemoteAddr = "198.51.100.4:4000"
		req.Header.Set("X-Real-IP", fmt.Sprintf("203.0.113.%d", i))
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		if want := map[bool]int{true: 200, false: 429}[i < 2]; w.Code != want {
			t.Fatalf("verzoek %d: status %d, wil %d", i, w.Code, want)
		}
	}
}

type quotaSoortTest struct {
	naam    string
	kind    string // het label van schaakheld_quota_refused_total
	stel    func(*config, int)
	maak    func(s *server, ip, naam string, i int) int
	weiger  int
	venster time.Duration
}

func idVan(naam string, i int) string { return fmt.Sprintf("%s%04d", naam, i) }

var quotaSoorten = []quotaSoortTest{
	{"halve speelcodes", "halves", func(c *config, n int) { c.perAdres.Halven = n },
		func(s *server, ip, naam string, i int) int {
			return doVan(s, "POST", "/v1/pair", ip, "", jsonBodyZonderT(map[string]string{
				"mine": "mijn-" + idVan(naam, i) + "-xxxx", "theirs": "hun-" + idVan(naam, i) + "-yyyyy"})).Code
		}, 429, 5 * time.Minute},
	{"kamers", "rooms", func(c *config, n int) { c.perAdres.Kamers = n },
		func(s *server, ip, naam string, i int) int { return doVan(s, "POST", "/v1/room", ip, "", nil).Code },
		429, time.Hour},
	{"bussen", "buses", func(c *config, n int) { c.perAdres.Bussen = n },
		func(s *server, ip, naam string, i int) int {
			b := "bewijs-" + idVan(naam, i) + "-0123456789abcdef"
			return doVan(s, "POST", "/v1/bus", ip, "", jsonBodyZonderT(map[string]string{"bus": busID(b), "bewijs": b, "blob": "x"})).Code
		}, 429, busTTL},
	{"potjes", "potjes", func(c *config, n int) { c.perAdres.Potjes = n },
		func(s *server, ip, naam string, i int) int {
			b, id := potjeBus(idVan(naam, i))
			return doVan(s, "POST", "/v1/potje", ip, "", jsonBodyZonderT(map[string]any{"bus": id, "bewijs": b, "blob": "x", "als": ""})).Code
		}, 429, 24 * time.Hour},
	{"koppelcodes", "links", func(c *config, n int) { c.perAdres.Koppelcodes = n },
		func(s *server, ip, naam string, i int) int {
			return doVan(s, "POST", "/v1/link", ip, "", jsonBodyZonderT(map[string]string{"code": "code-" + idVan(naam, i), "payload": "x"})).Code
		}, 429, linkTTL},
	// een geweigerd profiel ziet er hetzelfde uit als een volle tabel en als een fout geheim: 404
	{"profielen", "accounts", func(c *config, n int) { c.perAdres.Profielen = n },
		func(s *server, ip, naam string, i int) int {
			return doVan(s, "PUT", "/v1/profile/"+idVan("profiel"+naam, i), ip, testSecret, []byte("blob")).Code
		}, 404, 24 * time.Hour},
}

func jsonBodyZonderT(v any) []byte {
	return []byte(strings.TrimSpace(string(mustJSON(v))))
}

func TestQuotaPerSoort(t *testing.T) {
	for _, k := range quotaSoorten {
		t.Run(k.naam, func(t *testing.T) {
			s, clk := newTestServer(t, func(c *config) { k.stel(c, 3) })
			ok := func(code int) bool { return code == 204 || code == 200 }
			for i := 0; i < 3; i++ {
				if code := k.maak(s, "203.0.113.1", "a", i); !ok(code) {
					t.Fatalf("nieuwe entry %d van het eerste adres: status %d", i, code)
				}
			}
			if code := k.maak(s, "203.0.113.1", "a", 3); code != k.weiger {
				t.Fatalf("de vierde van hetzelfde adres: status %d, wil %d", code, k.weiger)
			}
			scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", k.kind), 1)
			if code := k.maak(s, "203.0.113.2", "b", 0); !ok(code) {
				t.Fatalf("een tweede adres: status %d, wil dat het niet merkt dat het eerste vol zit", code)
			}
			clk.advance(k.venster - time.Second)
			if code := k.maak(s, "203.0.113.1", "a", 4); code != k.weiger {
				t.Fatalf("net voor het einde van het venster: status %d, wil %d", code, k.weiger)
			}
			scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", k.kind), 2)
			clk.advance(2 * time.Second)
			if code := k.maak(s, "203.0.113.1", "a", 5); !ok(code) {
				t.Fatalf("na het venster: status %d, wil dat het adres weer past", code)
			}
		})
	}
}

func TestQuotaVergeetAdressenNaHetVenster(t *testing.T) {
	s, clk := newTestServer(t, func(c *config) { c.perAdres.Kamers = 2 })
	for i := 0; i < 10; i++ {
		doVan(s, "POST", "/v1/room", fmt.Sprintf("203.0.113.%d", i), "", nil)
	}
	if n := s.adressen.aantalAdressen(); n != 10 {
		t.Fatalf("%d adressen onthouden, wil 10", n)
	}
	clk.advance(time.Hour + adresVeegElke)
	doVan(s, "POST", "/v1/room", "203.0.113.200", "", nil)
	if n := s.adressen.aantalAdressen(); n != 1 {
		t.Fatalf("%d adressen onthouden na het venster, wil alleen het nieuwe", n)
	}
}

func TestQuotaKamersTeltBeideWegen(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Kamers = 2 })
	pair := func(ip, mine, theirs string) int {
		return doVan(s, "POST", "/v1/pair", ip, "", jsonBodyZonderT(map[string]string{"mine": mine, "theirs": theirs})).Code
	}
	if c := doVan(s, "POST", "/v1/room", "203.0.113.1", "", nil).Code; c != 200 {
		t.Fatalf("kamer 1: %d", c)
	}
	// de eerste helft maakt geen kamer en telt dus niet, ook niet voor wie er vijf keer naar kijkt
	for i := 0; i < 5; i++ {
		if c := pair("203.0.113.1", "aaaaaaaa1", "bbbbbbbb1"); c != 204 {
			t.Fatalf("eerste helft %d: %d", i, c)
		}
	}
	if c := pair("203.0.113.1", "bbbbbbbb1", "aaaaaaaa1"); c != 200 {
		t.Fatalf("de speelcode die de kamer afmaakt: %d, wil 200 (de tweede kamer van dit adres)", c)
	}
	// dezelfde match nog eens ophalen is geen nieuwe kamer
	if c := pair("203.0.113.1", "bbbbbbbb1", "aaaaaaaa1"); c != 200 {
		t.Fatalf("de match opnieuw ophalen: %d, wil 200", c)
	}
	if c := doVan(s, "POST", "/v1/room", "203.0.113.1", "", nil).Code; c != 429 {
		t.Fatalf("derde kamer: %d, wil 429", c)
	}
	pair("203.0.113.2", "aaaaaaaa2", "bbbbbbbb2")
	if c := pair("203.0.113.1", "bbbbbbbb2", "aaaaaaaa2"); c != 429 {
		t.Fatalf("een speelcode die een derde kamer zou maken: %d, wil 429", c)
	}
	if n := aantalKamers(s); n != 2 {
		t.Fatalf("%d kamers, wil 2", n)
	}
}

func TestQuotaVervangenTeltNiet(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Bussen, c.perAdres.Potjes, c.perAdres.Profielen = 2, 2, 2 })
	ip := "203.0.113.1"
	t.Run("bussen", func(t *testing.T) {
		for i := 0; i < 2; i++ {
			if c := doVan(s, "POST", "/v1/bus", ip, "", jsonBodyZonderT(map[string]string{"bus": busID(bewijsA), "bewijs": bewijsA, "blob": fmt.Sprint("v", i)})).Code; c != 204 {
				t.Fatalf("vervangen %d: %d", i, c)
			}
		}
		for i := 0; i < 5; i++ {
			if c := doVan(s, "POST", "/v1/bus", ip, "", jsonBodyZonderT(map[string]string{"bus": busID(bewijsA), "bewijs": bewijsA, "blob": "w"})).Code; c != 204 {
				t.Fatalf("vervangen %d na de eerste: %d", i, c)
			}
		}
		if c := doVan(s, "POST", "/v1/bus", ip, "", jsonBodyZonderT(map[string]string{"bus": busID(bewijsB), "bewijs": bewijsB, "blob": "w"})).Code; c != 204 {
			t.Fatalf("tweede bus: %d, wil 204", c)
		}
	})
	t.Run("potjes", func(t *testing.T) {
		b, id := potjeBus("vast")
		vorige := ""
		for i := 0; i < 5; i++ {
			blob := fmt.Sprint("staat", i)
			if c := doVan(s, "POST", "/v1/potje", ip, "", jsonBodyZonderT(map[string]any{"bus": id, "bewijs": b, "blob": blob, "als": vorige})).Code; c != 204 {
				t.Fatalf("schrijven %d: %d", i, c)
			}
			vorige = versieVan(blob)
		}
	})
	t.Run("profielen", func(t *testing.T) {
		for i := 0; i < 5; i++ {
			if c := doVan(s, "PUT", "/v1/profile/vastprofiel01", ip, testSecret, []byte("blob")).Code; c != 204 {
				t.Fatalf("schrijven %d: %d", i, c)
			}
		}
	})
}

func TestQuotaKoppelcodeOpnieuwRegistrerenTeltNiet(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Koppelcodes = 3 })
	ip := "203.0.113.1"
	post := func(code string) int {
		return doVan(s, "POST", "/v1/link", ip, "", jsonBodyZonderT(map[string]string{"code": code, "payload": "x"})).Code
	}
	for i := 0; i < 5; i++ {
		if c := post("code-vast"); c != 204 {
			t.Fatalf("dezelfde code %d keer: %d", i+1, c)
		}
	}
	for _, code := range []string{"code-een", "code-twee"} {
		if c := post(code); c != 204 {
			t.Fatalf("%s: %d, de herhalingen mogen niet geteld zijn", code, c)
		}
	}
	if c := post("code-vier"); c != 429 {
		t.Fatalf("de vierde nieuwe code: %d, wil 429", c)
	}
	// wie over de grens zit, krijgt ook voor een bestaande code 429: anders was het antwoord een orakel
	if c := post("code-vast"); c != 429 {
		t.Fatalf("een bestaande code bij een vol adres: %d, wil 429", c)
	}
}

func TestQuotaRelayVerbindingen(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Verbindingen = 2 })
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	u := "ws" + strings.TrimPrefix(ts.URL, "http") + "/v1/room/ws"
	open := func(ip string) (*websocket.Conn, *http.Response, error) {
		return websocket.Dial(ctx, u, &websocket.DialOptions{HTTPHeader: http.Header{"X-Real-IP": {ip}}})
	}
	a1, _, err := open("203.0.113.1")
	if err != nil {
		t.Fatal(err)
	}
	defer a1.CloseNow()
	a2, _, err := open("203.0.113.1")
	if err != nil {
		t.Fatal(err)
	}
	defer a2.CloseNow()
	if c, resp, err := open("203.0.113.1"); err == nil {
		c.CloseNow()
		t.Fatalf("een derde verbinding van hetzelfde adres ging open")
	} else if resp == nil || resp.StatusCode != 429 {
		t.Fatalf("derde verbinding: %v, wil 429", err)
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "websockets"), 1)
	b, _, err := open("203.0.113.2")
	if err != nil {
		t.Fatalf("een ander adres: %v", err)
	}
	defer b.CloseNow()
	// sluiten geeft de plek vrij, ook voor een verbinding die nooit joinde
	a1.CloseNow()
	var c *websocket.Conn
	for i := 0; i < 200; i++ {
		if c, _, err = open("203.0.113.1"); err == nil {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err != nil {
		t.Fatalf("na sluiten bleef de plek bezet: %v", err)
	}
	c.CloseNow()
}

func TestQuotaRelayVerbindingVrijNaWeigeren(t *testing.T) {
	// een verbinding die de join niet haalt (fout token) geeft zijn plek ook terug
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Verbindingen = 1 })
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for i := 0; i < 3; i++ {
		c := wsDial(t, ctx, ts, "onbekend-kamer-id", "onbekend-stoel-id")
		c.Read(ctx)
		c.CloseNow()
		for j := 0; j < 200 && s.adressen.verbondenNu("127.0.0.1") > 0; j++ {
			time.Sleep(10 * time.Millisecond)
		}
		if n := s.adressen.verbondenNu("127.0.0.1"); n != 0 {
			t.Fatalf("na poging %d staan er nog %d verbindingen op het adres", i, n)
		}
	}
}

/* ---------- een volle tabel met friend games weigert ---------- */

func TestPotjeTabelVolWeigertEnVerdringtNiets(t *testing.T) {
	s, clk := newTestServer(t, nil)
	var bussen []string
	for i := 0; i < maxPotjes; i++ {
		b, id := potjeBus(fmt.Sprintf("v%04d", i))
		if c := schrijfPotje(s, b, id, "x"); c != 204 {
			t.Fatalf("potje %d: %d", i, c)
		}
		bussen = append(bussen, id)
		clk.advance(time.Second)
	}
	b, id := potjeBus("nieuw")
	if a := schrijfPotjeAls(s, b, id, "y", ""); a.code != 429 {
		t.Fatalf("een nieuw potje bij een volle tabel: %+v, wil 429", a)
	}
	for i := 0; i < len(bussen); i += maxBusCheck {
		deel := bussen[i:min(i+maxBusCheck, len(bussen))]
		if g := leesPotjes(s, deel...); len(g.Blobs) != len(deel) {
			t.Fatalf("na het weigeren is een potje verdwenen: %d van %d leesbaar", len(g.Blobs), len(deel))
		}
	}
	if g := leesPotjes(s, id); len(g.Blobs) != 0 {
		t.Fatalf("het geweigerde potje staat toch in de tabel")
	}
	// een bestaand potje schrijven mag nog, en na het verlopen van het eerste is er weer plek
	b0, id0 := potjeBus("v0000")
	if c := schrijfPotje(s, b0, id0, "z"); c != 204 {
		t.Fatalf("een bestaand potje bij een volle tabel: %d", c)
	}
	clk.advance(potjeTTL - time.Second*time.Duration(maxPotjes-2))
	if a := schrijfPotjeAls(s, b, id, "y", ""); a.code != 204 {
		t.Fatalf("na het verlopen van de oudste potjes: %+v, wil 204", a)
	}
}

/* ---------- de check heeft zijn eigen plekken ---------- */

func TestBusCheckEigenSemafoor(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) {
		c.redeemDelay = 200 * time.Millisecond
		c.redeemSlots = 1
		c.queueWait = 50 * time.Millisecond
	})
	// de plek van POST /v1/bus is bezet: checks wachten daar niet op
	s.busC <- struct{}{}
	start := time.Now()
	var wg sync.WaitGroup
	codes := make([]int, 64)
	for i := range codes {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = do(t, s, "POST", "/v1/bus/check", "", jsonBody(t, map[string]any{"bussen": []string{busID(bewijsA)}})).Code
		}()
	}
	wg.Wait()
	for i, c := range codes {
		if c != 200 {
			t.Fatalf("check %d van 64 gelijktijdig: %d, wil 200", i, c)
		}
	}
	if d := time.Since(start); d >= 150*time.Millisecond {
		t.Fatalf("64 checks kostten %v: ze wachten op de vaste vertraging", d)
	}
	if c := busPost(t, s, busID(bewijsA), bewijsA, "x"); c != 429 {
		t.Fatalf("POST /v1/bus bij een bezette plek: %d, wil 429: de rem blijft", c)
	}
	<-s.busC
	// precies 64 plekken
	for i := 0; i < 63; i++ {
		s.checkC <- struct{}{}
	}
	if c := do(t, s, "POST", "/v1/bus/check", "", jsonBody(t, map[string]any{"bussen": []string{}})).Code; c != 200 {
		t.Fatalf("de 64e plek: %d, wil 200", c)
	}
	s.checkC <- struct{}{}
	if c := do(t, s, "POST", "/v1/bus/check", "", jsonBody(t, map[string]any{"bussen": []string{}})).Code; c != 429 {
		t.Fatalf("de 65e gelijktijdige check: %d, wil 429", c)
	}
}

/* ---------- de tabel met uitnodigingen past bij de rem ---------- */

func TestBusTabelTeKlein(t *testing.T) {
	if !busTabelTeKlein(defaultDelay, defaultSlots, 4096) {
		t.Fatalf("met de rem van nu kan een spuiter 6000 bussen in tien minuten zetten: 4096 is te klein")
	}
	if busTabelTeKlein(defaultDelay, defaultSlots, defaultMaxBuses) {
		t.Fatalf("de standaard %d past niet bij de standaardrem", defaultMaxBuses)
	}
	if !busTabelTeKlein(0, defaultSlots, defaultMaxBuses) {
		t.Fatalf("zonder vertraging is elke tabel te klein")
	}
	s, _ := newTestServer(t, func(c *config) { c.maxBuses = 0 })
	if s.cfg.maxBuses != 8192 {
		t.Fatalf("standaard maxBuses %d, wil 8192", s.cfg.maxBuses)
	}
}

/* ---------- een kamer eindigt met zijn verbindingen ---------- */

// stuur laat een kamer een bericht doorgeven, zodat het laatste bericht van nu is
func stuur(t *testing.T, ctx context.Context, van, naar *websocket.Conn, tekst string) {
	t.Helper()
	if err := van.Write(ctx, websocket.MessageText, []byte(tekst)); err != nil {
		t.Fatal(err)
	}
	if got := wsRead(t, ctx, naar); got != tekst {
		t.Fatalf("verwacht %q, kreeg %q", tekst, got)
	}
}

// beide verbonden, en de eerste ontvangt het peer-bericht van de tweede
func tweeVerbonden(t *testing.T, ctx context.Context, s *server, ts *httptest.Server) (room string, host, gast *websocket.Conn) {
	t.Helper()
	room, hs, gs := nieuweKamer(s)
	host = verbind(t, ctx, ts, room, hs)
	gast = verbind(t, ctx, ts, room, gs)
	if got := wsRead(t, ctx, host); !strings.Contains(got, `"peer"`) {
		t.Fatalf("verwacht peer, kreeg %q", got)
	}
	return room, host, gast
}

func wachtOpSluiten(t *testing.T, ctx context.Context, naam string, c *websocket.Conn) {
	t.Helper()
	rctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if _, _, err := c.Read(rctx); err == nil || rctx.Err() != nil {
		t.Fatalf("%s: de verbinding hoort gesloten te zijn door de server, kreeg %v", naam, err)
	}
}

func TestKamerBovenMaximumLeeftiidSluitVerbindingen(t *testing.T) {
	s, clk := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	room, host, gast := tweeVerbonden(t, ctx, s, ts)
	defer host.CloseNow()
	defer gast.CloseNow()
	// elke tien uur een bericht, zodat alleen de leeftijd telt
	for i := 0; i < 4; i++ {
		clk.advance(10 * time.Hour)
		stuur(t, ctx, host, gast, fmt.Sprint("zet", i))
	}
	clk.advance(7 * time.Hour)
	stuur(t, ctx, gast, host, "zet-laat")
	if !kamerBestaat(s, room) {
		t.Fatalf("de kamer is 47 uur oud en hoort er nog te zijn")
	}
	clk.advance(2 * time.Hour)
	veeg(t, s)
	if kamerBestaat(s, room) {
		t.Fatalf("een kamer boven zijn maximum hoort weg te zijn")
	}
	wachtOpSluiten(t, ctx, "host", host)
	wachtOpSluiten(t, ctx, "gast", gast)
}

func TestKamerTwaalfUurStilSluitVerbindingen(t *testing.T) {
	s, clk := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	room, host, gast := tweeVerbonden(t, ctx, s, ts)
	defer host.CloseNow()
	defer gast.CloseNow()
	clk.advance(11*time.Hour + 50*time.Minute)
	stuur(t, ctx, host, gast, "zet")
	clk.advance(11*time.Hour + 50*time.Minute)
	veeg(t, s)
	if !kamerBestaat(s, room) {
		t.Fatalf("elf uur 50 na het laatste bericht hoort de kamer er nog te zijn")
	}
	clk.advance(20 * time.Minute)
	veeg(t, s)
	if kamerBestaat(s, room) {
		t.Fatalf("twaalf uur na het laatste bericht hoort de kamer weg te zijn, ook met twee kinderen erin")
	}
	wachtOpSluiten(t, ctx, "host", host)
	wachtOpSluiten(t, ctx, "gast", gast)
	if err := host.Write(ctx, websocket.MessageText, []byte("nog een zet")); err == nil {
		// de schrijver hoeft de sluiting nog niet te weten, maar de ander ontvangt niets meer
		if _, _, err := gast.Read(ctx); err == nil {
			t.Fatalf("na het sluiten kwam er nog een bericht aan")
		}
	}
}

func TestKamerPingsTellenNietAlsBericht(t *testing.T) {
	s, clk := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	room, host, gast := tweeVerbonden(t, ctx, s, ts)
	defer host.CloseNow()
	defer gast.CloseNow()
	// de bibliotheek beantwoordt een ping alleen terwijl er gelezen wordt
	lezen := func(c *websocket.Conn) {
		for {
			if _, _, err := c.Read(context.Background()); err != nil {
				return
			}
		}
	}
	go lezen(host)
	clk.advance(11 * time.Hour)
	if err := host.Ping(ctx); err != nil {
		t.Fatal(err)
	}
	clk.advance(2 * time.Hour)
	veeg(t, s)
	if kamerBestaat(s, room) {
		t.Fatalf("een ping houdt een stille kamer in leven")
	}
}

func TestKamerGeveegdDoorDeKlok(t *testing.T) {
	s, clk := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	room, host, gast := tweeVerbonden(t, ctx, s, ts)
	defer host.CloseNow()
	defer gast.CloseNow()
	clk.advance(13 * time.Hour)
	vctx, stop := context.WithCancel(ctx)
	defer stop()
	go s.veegKamers(vctx, 10*time.Millisecond)
	wachtOpSluiten(t, ctx, "host", host)
	wachtOpSluiten(t, ctx, "gast", gast)
	if kamerBestaat(s, room) {
		t.Fatalf("de kamer staat er nog nadat de veger liep")
	}
}

/* ---------- een vreemde origin draait geen handler ---------- */

func TestOnbekendeOriginKrijgt403ZonderHandler(t *testing.T) {
	s, _ := newTestServer(t, nil)
	for _, o := range []string{"https://kwaadaardig.example", "null", "HTTPS://EVERT.LAMMERTS.ONLINE"} {
		for _, m := range []string{"POST", "OPTIONS"} {
			req := httptest.NewRequest(m, "/v1/room", nil)
			req.Header.Set("Origin", o)
			w := httptest.NewRecorder()
			s.ServeHTTP(w, req)
			if w.Code != 403 {
				t.Errorf("%s met origin %q: status %d, wil 403", m, o, w.Code)
			}
			if w.Header().Get("Access-Control-Allow-Origin") != "" {
				t.Errorf("%s met origin %q kreeg een allow-header", m, o)
			}
		}
	}
	if n := aantalKamers(s); n != 0 {
		t.Fatalf("%d kamers gemaakt door verzoeken met een vreemde origin", n)
	}
	codeVan := func(path, body, origin string) int {
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, req)
		return w.Code
	}
	if c := codeVan("/v1/link", `{"code":"code-vreemd","payload":"x"}`, "https://kwaadaardig.example"); c != 403 {
		t.Fatalf("koppelcode vanaf een vreemde origin: %d", c)
	}
	if c := codeVan("/v1/link/redeem", `{"code":"code-vreemd"}`, ""); c != 404 {
		t.Fatalf("de koppelcode van een vreemde origin staat toch in de tabel: %d", c)
	}
	for _, o := range []string{"", "https://evert.lammerts.online", "schaakheld://app"} {
		if c := codeVan("/v1/room", "", o); c != 200 {
			t.Errorf("origin %q: status %d, wil 200", o, c)
		}
	}
}

func mustJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

// wakker zet het laatste bericht van een kamer op nu: een tijdsprong in een
// test is dan geen twaalf uur stilte
func wakker(s *server, room string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if r := s.rooms[room]; r != nil {
		r.bericht.Store(s.cfg.now().UnixNano())
	}
}

func TestQuotaHalveSpeelcodeAlleenEenNieuweTelt(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Halven = 2 })
	pair := func(ip, mine, theirs string) int {
		return doVan(s, "POST", "/v1/pair", ip, "", jsonBodyZonderT(map[string]string{"mine": mine, "theirs": theirs})).Code
	}
	for i := 0; i < 2; i++ {
		if c := pair("203.0.113.1", fmt.Sprintf("mijn-%08d", i), fmt.Sprintf("hun-%09d", i)); c != 204 {
			t.Fatalf("nieuwe helft %d: %d", i, c)
		}
	}
	// dezelfde helft nog eens insturen is pollen, ook bij de grens
	for i := 0; i < 5; i++ {
		if c := pair("203.0.113.1", "mijn-00000000", "hun-000000000"); c != 204 {
			t.Fatalf("dezelfde helft opnieuw %d: %d, wil 204", i, c)
		}
	}
	if c := pair("203.0.113.1", "mijn-00000009", "hun-000000009"); c != 429 {
		t.Fatalf("een derde nieuwe helft: %d, wil 429", c)
	}
	// een helft die een wachtende afmaakt telt als kamer, niet als helft
	if c := pair("203.0.113.2", "hun-000000000", "mijn-00000000"); c != 200 {
		t.Fatalf("de andere helft van een wachtende: %d, wil 200", c)
	}
	if c := pair("203.0.113.1", "hun-000000001", "mijn-00000001"); c != 200 {
		t.Fatalf("een helft van het eerste adres die een wachtende afmaakt, bij een vol helftenquotum: %d, wil 200", c)
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "halves"), 1)
	scrape(t, s).wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", "rooms"), 0)
}

func TestQuotaIPv6TeltPerKwartetVan64(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.perAdres.Kamers = 2 })
	kamer := func(ip string) int { return doVan(s, "POST", "/v1/room", ip, "", nil).Code }
	for _, ip := range []string{"2001:db8:1:2::1", "2001:db8:1:2:ffff:ffff:ffff:ffff"} {
		if c := kamer(ip); c != 200 {
			t.Fatalf("%s: %d, wil 200", ip, c)
		}
	}
	if c := kamer("2001:db8:1:2:abcd::9"); c != 429 {
		t.Fatalf("een derde adres in dezelfde /64: %d, wil 429", c)
	}
	if c := kamer("2001:db8:1:3::1"); c != 200 {
		t.Fatalf("een andere /64: %d, wil 200", c)
	}
	// IPv4 blijft per adres
	for i := 0; i < 2; i++ {
		if c := kamer("203.0.113.1"); c != 200 {
			t.Fatalf("IPv4 %d: %d", i, c)
		}
	}
	if c := kamer("203.0.113.1"); c != 429 {
		t.Fatalf("IPv4 derde: %d, wil 429", c)
	}
	if c := kamer("203.0.113.2"); c != 200 {
		t.Fatalf("een ander IPv4-adres: %d, wil 200", c)
	}
}

func TestQuotaIPv6VerbindingenPerKwartetVan64(t *testing.T) {
	a := nieuweAdressen(adresLimieten{Verbindingen: 1})
	los, ok := a.verbind("2001:db8:1:2::1")
	if !ok {
		t.Fatal("de eerste verbinding is geweigerd")
	}
	if _, ok := a.verbind("2001:db8:1:2::2"); ok {
		t.Fatal("een tweede adres in dezelfde /64 kreeg een verbinding")
	}
	if _, ok := a.verbind("2001:db8:1:9::2"); !ok {
		t.Fatal("een andere /64 is geweigerd")
	}
	los()
	if _, ok := a.verbind("2001:db8:1:2::3"); !ok {
		t.Fatal("na het vrijgeven bleef de plek bezet")
	}
}

// een seat die verbindt telt als activiteit: een potje dat uren pauzeerde krijgt zijn twaalf uur vanaf de terugkomst
func TestKamerVerbindenZetDeStilteTerug(t *testing.T) {
	s, clk := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	room, hs, gs := nieuweKamer(s)
	host := verbind(t, ctx, ts, room, hs)
	defer host.CloseNow()
	vertrek(t, s, room, gs, verbind(t, ctx, ts, room, gs))
	clk.advance(11*time.Hour + 50*time.Minute)
	veeg(t, s)
	if !kamerBestaat(s, room) {
		t.Fatalf("elf uur 50 stil hoort de kamer er nog te zijn")
	}
	gast := verbind(t, ctx, ts, room, gs)
	defer gast.CloseNow()
	clk.advance(11*time.Hour + 50*time.Minute)
	veeg(t, s)
	if !kamerBestaat(s, room) {
		t.Fatalf("elf uur 50 na het terugkomen van de gast hoort de kamer er nog te zijn")
	}
	clk.advance(20 * time.Minute)
	veeg(t, s)
	if kamerBestaat(s, room) {
		t.Fatalf("twaalf uur na het laatste verbinden hoort de kamer weg te zijn")
	}
}

func TestPotjeTabelStandaard(t *testing.T) {
	if defaultMaxPotjes != 16384 {
		t.Fatalf("standaard maxPotjes %d, wil 16384", defaultMaxPotjes)
	}
	s, _ := newTestServer(t, func(c *config) { c.maxPotjes = 0 })
	if s.cfg.maxPotjes != 16384 {
		t.Fatalf("maxPotjes zonder instelling %d, wil 16384", s.cfg.maxPotjes)
	}
}

func TestStandaardLimieten(t *testing.T) {
	l := adresLimieten{}.metStandaard()
	want := adresLimieten{Kamers: 120, Halven: 60, Bussen: 60, Potjes: 50, Koppelcodes: 30, Profielen: 20, Wissen: 20, Verhuis: 10, Verbindingen: 32}
	if l != want {
		t.Fatalf("standaardlimieten %+v, wil %+v", l, want)
	}
	if quotaVenster[quotaHalven] != 5*time.Minute {
		t.Fatalf("venster van de halve speelcodes %v, wil 5 minuten", quotaVenster[quotaHalven])
	}
}
