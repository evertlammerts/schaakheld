package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"regexp"
	"runtime/debug"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"
	"unsafe"

	"github.com/coder/websocket"
)

/* gereedschap */

type meting struct {
	tekst    string
	waarden  map[string]float64
	typen    map[string]string
	help     map[string]int
	volgorde []string // de families in de volgorde van de uitvoer
	sleutels []string // de samples in de volgorde van de uitvoer
}

var (
	meetNaam   = `[a-zA-Z_:][a-zA-Z0-9_:]*`
	meetLabel  = `[a-zA-Z_][a-zA-Z0-9_]*="(?:[^"\\\n]|\\["\\n])*"`
	meetSample = regexp.MustCompile(`^(` + meetNaam + `(?:\{` + meetLabel + `(?:,` + meetLabel + `)*\})?) (\S+)$`)
	meetHelp   = regexp.MustCompile(`^# HELP (` + meetNaam + `) .+$`)
	meetType   = regexp.MustCompile(`^# TYPE (` + meetNaam + `) (counter|gauge)$`)
)

func meetSleutel(naam string, kv ...string) string {
	if len(kv) == 0 {
		return naam
	}
	var delen []string
	for i := 0; i < len(kv); i += 2 {
		delen = append(delen, kv[i]+`="`+kv[i+1]+`"`)
	}
	return naam + "{" + strings.Join(delen, ",") + "}"
}

func scrape(t *testing.T, s *server) meting {
	t.Helper()
	w := httptest.NewRecorder()
	s.metricsHandler().ServeHTTP(w, httptest.NewRequest("GET", "/metrics", nil))
	if w.Code != 200 {
		t.Fatalf("GET /metrics: status %d", w.Code)
	}
	if ct := w.Header().Get("Content-Type"); ct != "text/plain; version=0.0.4; charset=utf-8" {
		t.Fatalf("content type %q", ct)
	}
	return leesMeting(t, w.Body.String())
}

func leesMeting(t *testing.T, tekst string) meting {
	t.Helper()
	m := meting{tekst: tekst, waarden: map[string]float64{}, typen: map[string]string{}, help: map[string]int{}}
	if !strings.HasSuffix(tekst, "\n") {
		t.Fatalf("de uitvoer eindigt niet op een regeleinde")
	}
	for _, regel := range strings.Split(strings.TrimSuffix(tekst, "\n"), "\n") {
		if g := meetHelp.FindStringSubmatch(regel); g != nil {
			m.help[g[1]]++
			continue
		}
		if g := meetType.FindStringSubmatch(regel); g != nil {
			if _, dubbel := m.typen[g[1]]; dubbel {
				t.Fatalf("TYPE van %s staat twee keer", g[1])
			}
			m.typen[g[1]] = g[2]
			m.volgorde = append(m.volgorde, g[1])
			continue
		}
		g := meetSample.FindStringSubmatch(regel)
		if g == nil {
			t.Fatalf("regel is geen commentaar en geen sample: %q", regel)
		}
		v, err := strconv.ParseFloat(g[2], 64)
		if err != nil {
			t.Fatalf("waarde van %q: %v", regel, err)
		}
		if _, dubbel := m.waarden[g[1]]; dubbel {
			t.Fatalf("sample %s staat twee keer", g[1])
		}
		m.waarden[g[1]] = v
		m.sleutels = append(m.sleutels, g[1])
	}
	return m
}

func (m meting) wil(t *testing.T, sleutel string, waarde float64) {
	t.Helper()
	if v, ok := m.waarden[sleutel]; !ok || v != waarde {
		t.Errorf("%s = %v (aanwezig %v), wil %v", sleutel, v, ok, waarde)
	}
}

func (m meting) wilNiet(t *testing.T, sleutel string) {
	t.Helper()
	if v, ok := m.waarden[sleutel]; ok {
		t.Errorf("%s = %v, hoort er niet te zijn", sleutel, v)
	}
}

// alle samples van een familie, met hun waarde
func (m meting) familie(naam string) map[string]float64 {
	uit := map[string]float64{}
	for k, v := range m.waarden {
		if k == naam || strings.HasPrefix(k, naam+"{") {
			uit[k] = v
		}
	}
	return uit
}

func wachtOp(t *testing.T, s *server, sleutel string, waarde float64) meting {
	t.Helper()
	var m meting
	for i := 0; i < 400; i++ {
		m = scrape(t, s)
		if v, ok := m.waarden[sleutel]; ok && v == waarde {
			return m
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("%s werd %v niet; nu %v", sleutel, waarde, m.waarden[sleutel])
	return m
}

var (
	meetTabellen = []string{"accounts", "boxes", "buses", "links", "pending", "potjes", "rooms", "websockets"}
	meetVol      = []string{"accounts", "boxes", "buses", "links", "potjes", "rooms", "websockets"}
	meetQuota    = []string{"accounts", "boxes", "buses", "halves", "links", "potjes", "rooms", "websockets", "wissen"}
	meetWeg      = []string{"accounts", "pending", "potjes", "rooms"}
	meetWachtrij = []string{"box", "bus", "buscheck", "claim", "link", "pair", "potje", "put", "redeem", "room"}
)

func stilleLog(t *testing.T) {
	t.Helper()
	log.SetOutput(io.Discard)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
}

func doeMetOrigin(s *server, method, path, origin string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return w
}

func linkPost(t *testing.T, s *server, code string) int {
	t.Helper()
	return do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{"code": code, "payload": "x"})).Code
}

/* vorm */

func TestMetricsVorm(t *testing.T) {
	s, _ := newTestServer(t, nil)
	do(t, s, "GET", "/healthz", "", nil)
	m := scrape(t, s)
	for naam := range m.typen {
		if m.help[naam] != 1 {
			t.Errorf("%s heeft %d HELP-regels, wil 1", naam, m.help[naam])
		}
	}
	for naam := range m.help {
		if _, ok := m.typen[naam]; !ok {
			t.Errorf("%s heeft HELP maar geen TYPE", naam)
		}
	}
	if !sort.StringsAreSorted(m.volgorde) {
		t.Errorf("families niet gesorteerd: %v", m.volgorde)
	}
	// elke sample hoort bij een familie, en binnen een familie staan de
	// labelsets gesorteerd
	laatste := map[string]string{}
	for _, k := range m.sleutels {
		naam, _, _ := strings.Cut(k, "{")
		if _, ok := m.typen[naam]; !ok {
			t.Errorf("sample %s zonder TYPE", k)
		}
		if k < laatste[naam] {
			t.Errorf("%s staat na %s", k, laatste[naam])
		}
		laatste[naam] = k
	}
	for naam, soort := range m.typen {
		if soort == "counter" && !strings.HasSuffix(naam, "_total") {
			t.Errorf("counter %s eindigt niet op _total", naam)
		}
	}
	if len(m.typen) < 12 {
		t.Errorf("%d families, wil er twaalf", len(m.typen))
	}
	if strings.Count(m.tekst, "\n\n") != 0 {
		t.Errorf("lege regel in de uitvoer")
	}
	a := httptest.NewRecorder()
	s.metricsHandler().ServeHTTP(a, httptest.NewRequest("GET", "/metrics", nil))
	b := httptest.NewRecorder()
	s.metricsHandler().ServeHTTP(b, httptest.NewRequest("GET", "/metrics", nil))
	strip := func(t string) string {
		var uit []string
		for _, r := range strings.Split(t, "\n") {
			if !strings.HasPrefix(r, "go_") {
				uit = append(uit, r)
			}
		}
		return strings.Join(uit, "\n")
	}
	if strip(a.Body.String()) != strip(b.Body.String()) {
		t.Errorf("twee scrapes van een stille server verschillen buiten de runtime-getallen")
	}
}

/* een verse server */

func TestMetricsVerseServer(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.maxAccounts = 5; c.maxLinks = 7 })
	m := scrape(t, s)
	caps := map[string]float64{"accounts": 5, "links": 7, "rooms": maxRooms, "pending": maxPending,
		"websockets": maxWsConns, "buses": maxBuses, "potjes": maxPotjes, "boxes": defaultMaxVerhuis}
	for _, tb := range meetTabellen {
		m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 0)
		m.wil(t, meetSleutel("schaakheld_capacity", "table", tb), caps[tb])
	}
	if n := len(m.familie("schaakheld_entries")); n != len(meetTabellen) {
		t.Errorf("entries heeft %d labelsets, wil %d", n, len(meetTabellen))
	}
	if n := len(m.familie("schaakheld_full_total")); n != len(meetVol) {
		t.Errorf("full heeft %d labelsets, wil %d", n, len(meetVol))
	}
	for _, tb := range meetVol {
		m.wil(t, meetSleutel("schaakheld_full_total", "table", tb), 0)
	}
	if n := len(m.familie("schaakheld_quota_refused_total")); n != len(meetQuota) {
		t.Errorf("quota_refused heeft %d labelsets, wil %d", n, len(meetQuota))
	}
	for _, k := range meetQuota {
		m.wil(t, meetSleutel("schaakheld_quota_refused_total", "kind", k), 0)
	}
	if n := len(m.familie("schaakheld_evictions_total")); n != len(meetWeg) {
		t.Errorf("evictions heeft %d labelsets, wil %d", n, len(meetWeg))
	}
	for _, tb := range meetWeg {
		m.wil(t, meetSleutel("schaakheld_evictions_total", "table", tb), 0)
	}
	if n := len(m.familie("schaakheld_busy_total")); n != len(meetWachtrij) {
		t.Errorf("busy heeft %d labelsets, wil %d", n, len(meetWachtrij))
	}
	for _, q := range meetWachtrij {
		m.wil(t, meetSleutel("schaakheld_busy_total", "queue", q), 0)
	}
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "read"), 0)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "write"), 0)
	m.wil(t, "schaakheld_origin_refused_total", 0)
	m.wil(t, "schaakheld_profiles_expired_unconfirmed_total", 0)
	if n := len(m.familie("schaakheld_requests_total")); n != 0 {
		t.Errorf("requests heeft %d labelsets op een verse server, wil 0", n)
	}
	if m.waarden["process_start_time_seconds"] <= 0 || m.waarden["go_goroutines"] <= 0 || m.waarden["go_memstats_heap_alloc_bytes"] <= 0 {
		t.Errorf("runtime-getallen ontbreken: %v %v %v", m.waarden["process_start_time_seconds"],
			m.waarden["go_goroutines"], m.waarden["go_memstats_heap_alloc_bytes"])
	}
	bi := m.familie("schaakheld_build_info")
	if len(bi) != 1 {
		t.Fatalf("build_info: %v", bi)
	}
	for k, v := range bi {
		if v != 1 || !strings.Contains(k, `revision="`) || !strings.Contains(k, `modified="`) || !strings.Contains(k, `goversion="go`) {
			t.Errorf("build_info %s = %v", k, v)
		}
	}
	for naam, soort := range map[string]string{"schaakheld_build_info": "gauge", "go_goroutines": "gauge",
		"process_start_time_seconds": "gauge", "go_memstats_heap_alloc_bytes": "gauge", "schaakheld_entries": "gauge",
		"schaakheld_capacity": "gauge", "schaakheld_full_total": "counter", "schaakheld_requests_total": "counter"} {
		if m.typen[naam] != soort {
			t.Errorf("%s is %q, wil %q", naam, m.typen[naam], soort)
		}
	}
}

/* een van elk */

func TestMetricsEenVanElk(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if c := linkPost(t, s, "aap-noot-mies-wim"); c != 204 {
		t.Fatalf("link: %d", c)
	}
	if c := do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("profiel")).Code; c != 204 {
		t.Fatalf("profiel: %d", c)
	}
	room, seat, _ := nieuweKamer(s)
	if c := pairDo(t, s, codeA, codeB).Code; c != 204 {
		t.Fatalf("eerste helft: %d", c)
	}
	bus := busID(bewijsA)
	if c := busPost(t, s, bus, bewijsA, "x"); c != 204 {
		t.Fatalf("bus: %d", c)
	}
	pb, pbus := potjeBus("a")
	if c := schrijfPotje(s, pb, pbus, "x"); c != 204 {
		t.Fatalf("potje: %d", c)
	}
	zetDoosOp(t, s, doosID, []byte("doos"))
	c := verbind(t, ctx, ts, room, seat)

	m := scrape(t, s)
	for _, tb := range meetTabellen {
		m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 1)
	}

	c.CloseNow()
	m = wachtOp(t, s, meetSleutel("schaakheld_entries", "table", "websockets"), 0)
	for _, tb := range meetTabellen {
		if tb != "websockets" {
			m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 1)
		}
	}
}

/* verlopen telt niet */

func TestMetricsVerlopenTeltNiet(t *testing.T) {
	s, clk := newTestServer(t, nil)
	linkPost(t, s, "aap-noot-mies-wim")
	nieuweKamer(s)
	pairDo(t, s, codeA, codeB)
	busPost(t, s, busID(bewijsA), bewijsA, "x")
	pb, pbus := potjeBus("a")
	schrijfPotje(s, pb, pbus, "x")

	m := scrape(t, s)
	for _, tb := range []string{"links", "rooms", "pending", "buses", "potjes"} {
		m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 1)
	}

	clk.advance(busTTL + time.Second)
	m = scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "links"), 0)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "buses"), 0)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "pending"), 0)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "rooms"), 1)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "potjes"), 1)

	clk.advance(roomIdle)
	m = scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "rooms"), 0)

	clk.advance(potjeTTL)
	m = scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_entries", "table", "potjes"), 0)
}

/* vol */

func alleenDit(t *testing.T, m meting, naam, tabel string, waarde float64) {
	t.Helper()
	for k, v := range m.familie(naam) {
		want := 0.0
		if k == meetSleutel(naam, "table", tabel) {
			want = waarde
		}
		if v != want {
			t.Errorf("%s = %v, wil %v", k, v, want)
		}
	}
}

func TestMetricsVol(t *testing.T) {
	t.Run("koppelcodes", func(t *testing.T) {
		s, _ := newTestServer(t, func(c *config) { c.maxLinks = 2 })
		linkPost(t, s, "code-een")
		linkPost(t, s, "code-twee")
		if c := linkPost(t, s, "code-drie"); c != 429 {
			t.Fatalf("status %d, wil 429", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "links", 1)
		alleenDit(t, m, "schaakheld_evictions_total", "links", 0)
	})
	t.Run("profielen", func(t *testing.T) {
		s, _ := newTestServer(t, func(c *config) { c.maxAccounts = 2 })
		for _, id := range []string{"a1b2c3d4e5f6a7b8", "b1b2c3d4e5f6a7b8"} {
			if c := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("p")).Code; c != 204 {
				t.Fatalf("profiel %s: %d", id, c)
			}
			// een tweede schrijven bevestigt: alleen bevestigde profielen houden een nieuw id tegen
			if c := do(t, s, "PUT", "/v1/profile/"+id, testSecret, []byte("p")).Code; c != 204 {
				t.Fatalf("profiel %s bevestigen: %d", id, c)
			}
		}
		if c := do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("q")).Code; c != 204 {
			t.Fatalf("bestaand profiel bij vol: %d", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "accounts", 0)
		if c := do(t, s, "PUT", "/v1/profile/c1b2c3d4e5f6a7b8", testSecret, []byte("p")).Code; c != 404 {
			t.Fatalf("nieuw profiel bij vol: %d, wil 404", c)
		}
		m = scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "accounts", 1)
	})
	t.Run("kamers", func(t *testing.T) {
		s, _ := newTestServer(t, nil)
		for i := 0; i < maxRooms; i++ {
			nieuweKamer(s)
		}
		if c := do(t, s, "POST", "/v1/room", "", nil).Code; c != 429 {
			t.Fatalf("kamer bij vol: %d, wil 429", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "rooms", 1)
		alleenDit(t, m, "schaakheld_evictions_total", "rooms", 0)
		pairDo(t, s, codeA, codeB)
		if c := pairDo(t, s, codeB, codeA).Code; c != 429 {
			t.Fatalf("koppelen bij vol: %d, wil 429", c)
		}
		m = scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "rooms", 2)
	})
	t.Run("bussen", func(t *testing.T) {
		s, _ := newTestServer(t, nil)
		for i := 0; i < maxBuses; i++ {
			b := fmt.Sprintf("vulling-%04d-0123456789abcdef", i)
			if c := busPost(t, s, busID(b), b, "x"); c != 204 {
				t.Fatalf("vulling %d: %d", i, c)
			}
		}
		extra := "extra-bewijs-0123456789abcdef"
		if c := busPost(t, s, busID(extra), extra, "x"); c != 429 {
			t.Fatalf("bus bij vol: %d, wil 429", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "buses", 1)
	})
	t.Run("websockets", func(t *testing.T) {
		s, _ := newTestServer(t, nil)
		s.wsActive.Store(maxWsConns)
		if c := do(t, s, "GET", "/v1/room/ws", "", nil).Code; c != 429 {
			t.Fatalf("relay bij vol: %d, wil 429", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_full_total", "websockets", 1)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "websockets"), maxWsConns)
	})
}

/* plaatsmaken */

func TestMetricsPlaatsMaken(t *testing.T) {
	t.Run("kamer", func(t *testing.T) {
		s, clk := newTestServer(t, nil)
		for i := 0; i < maxRooms; i++ {
			clk.advance(time.Second)
			nieuweKamer(s)
		}
		scrape(t, s).wil(t, meetSleutel("schaakheld_evictions_total", "table", "rooms"), 0)
		if c := do(t, s, "POST", "/v1/room", "", nil).Code; c != 200 {
			t.Fatalf("kamer bij vol: %d", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_evictions_total", "rooms", 1)
		alleenDit(t, m, "schaakheld_full_total", "rooms", 0)
	})
	t.Run("koppeling", func(t *testing.T) {
		s, _ := newTestServer(t, nil)
		for i := 0; i < maxPending; i++ {
			if c := pairDo(t, s, fmt.Sprintf("mijn-%08d", i), fmt.Sprintf("hun-%09d", i)).Code; c != 204 {
				t.Fatalf("koppeling %d: %d", i, c)
			}
		}
		scrape(t, s).wil(t, meetSleutel("schaakheld_evictions_total", "table", "pending"), 0)
		pairDo(t, s, "mijn-extra-01", "hun-extra-001")
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_evictions_total", "pending", 1)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "pending"), maxPending)
	})
	t.Run("potje weigert bij vol", func(t *testing.T) {
		s, clk := newTestServer(t, nil)
		for i := 0; i < maxPotjes; i++ {
			b, id := potjeBus(fmt.Sprintf("v%04d", i))
			if c := schrijfPotje(s, b, id, "x"); c != 204 {
				t.Fatalf("potje %d: %d", i, c)
			}
			clk.advance(time.Second)
		}
		scrape(t, s).wil(t, meetSleutel("schaakheld_evictions_total", "table", "potjes"), 0)
		b, id := potjeBus("nieuw")
		if c := schrijfPotje(s, b, id, "x"); c != 429 {
			t.Fatalf("potje bij vol: %d, wil 429", c)
		}
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_evictions_total", "potjes", 0)
		alleenDit(t, m, "schaakheld_full_total", "potjes", 1)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "potjes"), maxPotjes)
	})
	t.Run("potjes boven de grens bij de start", func(t *testing.T) {
		dir := t.TempDir()
		_, clk := newTestServer(t, opSchijf(dir, nil))
		for i := 0; i < maxPotjes+6; i++ {
			_, bus := potjeBus(fmt.Sprintf("v%04d", i))
			schrijfBestand(t, potjeBestand(dir, bus), staatOpSchijf(clk.now().Add(time.Hour+time.Duration(i)*time.Second), "x"))
		}
		s, _ := newTestServer(t, opSchijf(dir, clk.now))
		m := scrape(t, s)
		alleenDit(t, m, "schaakheld_evictions_total", "potjes", 6)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "potjes"), maxPotjes)
	})
	t.Run("verlopen is geen plaatsmaken", func(t *testing.T) {
		s, clk := newTestServer(t, nil)
		nieuweKamer(s)
		linkPost(t, s, "aap-noot-mies-wim")
		clk.advance(roomMaxAge + time.Hour)
		nieuweKamer(s)
		m := scrape(t, s)
		for _, tb := range meetWeg {
			m.wil(t, meetSleutel("schaakheld_evictions_total", "table", tb), 0)
		}
	})
}

/* druk */

func TestMetricsDruk(t *testing.T) {
	s, _ := newTestServer(t, func(c *config) { c.redeemSlots = 1; c.queueWait = 5 * time.Millisecond })
	pb, pbus := potjeBus("a")
	wachtrijen := []struct {
		naam string
		plek chan struct{}
		doe  func() int
	}{
		{"redeem", s.redeemC, func() int {
			return do(t, s, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{"code": "boom-roos-vis-vuur"})).Code
		}},
		{"link", s.linkC, func() int { return linkPost(t, s, "aap-noot-mies-wim") }},
		{"put", s.putC, func() int {
			return do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("p")).Code
		}},
		{"room", s.roomC, func() int { return do(t, s, "POST", "/v1/room", "", nil).Code }},
		{"pair", s.pairC, func() int { return pairDo(t, s, codeA, codeB).Code }},
		{"bus", s.busC, func() int { return busPost(t, s, busID(bewijsA), bewijsA, "x") }},
		{"buscheck", s.checkC, func() int {
			return do(t, s, "POST", "/v1/bus/check", "", jsonBody(t, map[string]any{"bussen": []string{}})).Code
		}},
		{"potje", s.potjeC, func() int {
			return do(t, s, "POST", "/v1/potje", "", jsonBody(t, map[string]string{"bus": pbus, "bewijs": pb, "blob": "x", "als": ""})).Code
		}},
		{"box", s.doosC, func() int { return do(t, s, "PUT", doosPad(doosID), doosSleutel, []byte("doos")).Code }},
		{"claim", s.claimC, func() int { return do(t, s, "DELETE", doosPad(doosID), doosSleutel, nil).Code }},
	}
	telling := map[string]float64{}
	for _, w := range wachtrijen {
		for i := 0; i < cap(w.plek); i++ {
			w.plek <- struct{}{}
		}
		if c := w.doe(); c != 429 {
			t.Fatalf("%s bij een bezette plek: %d, wil 429", w.naam, c)
		}
		for i := 0; i < cap(w.plek); i++ {
			<-w.plek
		}
		telling[w.naam]++
		m := scrape(t, s)
		for _, naam := range meetWachtrij {
			m.wil(t, meetSleutel("schaakheld_busy_total", "queue", naam), telling[naam])
		}
	}
}

/* verzoeken */

func TestMetricsVerzoeken(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	linkPost(t, s, "aap-noot-mies-wim")
	do(t, s, "GET", "/healthz", "", nil)
	do(t, s, "GET", "/healthz", "", nil)
	do(t, s, "GET", "/v1/bestaat-niet", "", nil)
	do(t, s, "DELETE", "/healthz", "", nil)
	doeMetOrigin(s, "OPTIONS", "/v1/link", "https://evert.lammerts.online")
	do(t, s, "GET", "/v1/profile/a1b2c3d4e5f6a7b8", "", nil)

	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "POST /v1/link", "code", "204"), 1)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "GET /healthz", "code", "200"), 2)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "other", "code", "404"), 1)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "other", "code", "405"), 1)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "OPTIONS", "code", "204"), 1)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "GET /v1/profile/{id}", "code", "404"), 1)
	if n := len(m.familie("schaakheld_requests_total")); n != 6 {
		t.Errorf("%d labelsets, wil er zes: %v", n, m.familie("schaakheld_requests_total"))
	}

	room, seat, guest := nieuweKamer(s)
	host := verbind(t, ctx, ts, room, seat)
	gast := verbind(t, ctx, ts, room, guest)
	wsRead(t, ctx, host)
	host.Write(ctx, websocket.MessageText, []byte(`{"t":"hoi"}`))
	if got := wsRead(t, ctx, gast); got != `{"t":"hoi"}` {
		t.Fatalf("de relay gaf %q", got)
	}
	ws := meetSleutel("schaakheld_requests_total", "route", "GET /v1/room/ws", "code", "101")
	scrape(t, s).wilNiet(t, ws)
	host.CloseNow()
	gast.CloseNow()
	wachtOp(t, s, ws, 2)
}

/* de naam waaronder een client de server vond */

func TestMetricsServerNaam(t *testing.T) {
	s, _ := newTestServer(t, nil)
	const familie = "schaakheld_host_requests_total"
	vraag := func(methode, pad, host, origin string) {
		req := httptest.NewRequest(methode, pad, nil)
		req.Host = host
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		s.ServeHTTP(httptest.NewRecorder(), req)
	}
	const profiel = "/v1/profile/a1b2c3d4e5f6a7b8"
	wil := map[string]float64{"api.schaakdraak.app": 0, "schaak.bottledbits.com": 0, "schaak2.bottledbits.com": 0, "anders": 0}
	kijk := func(wat string) {
		t.Helper()
		m := scrape(t, s)
		for naam, n := range wil {
			if kreeg := m.waarden[meetSleutel(familie, "host", naam)]; kreeg != n {
				t.Errorf("%s: %s telt %v, wil %v", wat, naam, kreeg, n)
			}
		}
		if n := len(m.familie(familie)); n != len(wil) {
			t.Errorf("%s: %d labelsets, wil %d: %v", wat, n, len(wil), m.familie(familie))
		}
	}
	kijk("een verse server")

	for _, g := range []struct{ host, naam string }{
		{"api.schaakdraak.app", "api.schaakdraak.app"},
		{"API.Schaakdraak.App", "api.schaakdraak.app"},
		{"api.schaakdraak.app:443", "api.schaakdraak.app"},
		{"api.schaakdraak.app.", "api.schaakdraak.app"},
		{"schaak.bottledbits.com", "schaak.bottledbits.com"},
		{"SCHAAK.BOTTLEDBITS.COM:8443", "schaak.bottledbits.com"},
		{"schaak2.bottledbits.com", "schaak2.bottledbits.com"},
		{"schaakdraak.app", "anders"},
		{"api.schaakdraak.app.kwaadaardig.example", "anders"},
		{"x.api.schaakdraak.app", "anders"},
		{"127.0.0.1:8484", "anders"},
		{"[::1]:8484", "anders"},
		{"anders\"} 99\nvals{x=\"", "anders"},
		{"", "anders"},
	} {
		vraag("GET", profiel, g.host, "")
		wil[g.naam]++
		kijk(fmt.Sprintf("host %q", g.host))
	}

	// een geweigerde origin is ook een client die deze naam gebruikt
	vraag("GET", profiel, "schaak.bottledbits.com", "https://kwaadaardig.example")
	wil["schaak.bottledbits.com"]++
	kijk("een vreemde origin")

	for _, g := range [][3]string{
		{"GET", "/healthz", ""}, {"GET", "/healthz", "https://schaakheld.app"}, {"GET", "/metrics", ""}, {"GET", "/v1/niets", ""},
		{"GET", "/wp-login.php", ""}, {"DELETE", "/healthz", ""}, {"OPTIONS", profiel, "https://schaakheld.app"},
	} {
		vraag(g[0], g[1], "schaak.bottledbits.com", g[2])
		kijk(g[0] + " " + g[1])
	}
}

// een relayverbinding telt zodra ze opengaat: onder een oude naam blijft ze anders uren onzichtbaar
func TestMetricsServerNaamVanDeRelay(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(ts.URL, "http")+"/v1/room/ws", &websocket.DialOptions{Host: "schaak.bottledbits.com"})
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	scrape(t, s).wil(t, meetSleutel("schaakheld_host_requests_total", "host", "schaak.bottledbits.com"), 1)
}

/* herkomst */

func TestMetricsOriginGeweigerd(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	const sleutel = "schaakheld_origin_refused_total"

	doeMetOrigin(s, "GET", "/healthz", "")
	doeMetOrigin(s, "GET", "/healthz", "https://evert.lammerts.online")
	doeMetOrigin(s, "GET", "/healthz", "schaakheld://app")
	scrape(t, s).wil(t, sleutel, 0)

	if c := doeMetOrigin(s, "GET", "/healthz", "https://kwaadaardig.example").Code; c != 403 {
		t.Fatalf("een vreemde origin: %d, wil 403", c)
	}
	scrape(t, s).wil(t, sleutel, 1)

	u := "ws" + strings.TrimPrefix(ts.URL, "http") + "/v1/room/ws"
	c, resp, err := websocket.Dial(ctx, u, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"https://kwaadaardig.example"}}})
	if err == nil {
		c.CloseNow()
		t.Fatal("de relay ging open")
	}
	if resp == nil || resp.StatusCode != 403 {
		t.Fatalf("relay: %v", err)
	}
	m := scrape(t, s)
	m.wil(t, sleutel, 2)
	m.wil(t, meetSleutel("schaakheld_requests_total", "route", "GET /v1/room/ws", "code", "403"), 1)
}

/* opslagfouten */

func TestMetricsOpslagfouten(t *testing.T) {
	stilleLog(t)
	s, _ := newTestServer(t, func(c *config) {
		c.fsync = func(*os.File) error { return errors.New("schijf weigert") }
	})
	if c := do(t, s, "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, []byte("p")).Code; c != 500 {
		t.Fatalf("PUT bij falende fsync: %d, wil 500", c)
	}
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "write"), 1)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "read"), 0)

	pb, pbus := potjeBus("a")
	if a := schrijfPotjeAls(s, pb, pbus, "x", ""); a.code != 500 {
		t.Fatalf("potje bij falende fsync: %d", a.code)
	}
	scrape(t, s).wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "write"), 2)

	s2, _ := newTestServer(t, nil)
	id := "b1b2c3d4e5f6a7b8"
	if err := os.Mkdir(s2.profilePath(id), 0o700); err != nil {
		t.Fatal(err)
	}
	if c := do(t, s2, "GET", "/v1/profile/"+id, testSecret, nil).Code; c != 500 {
		t.Fatalf("GET op een pad dat niet te lezen is: %d, wil 500", c)
	}
	m = scrape(t, s2)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "read"), 1)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "write"), 0)

	// een ontbrekend of kapot bestand is geen opslagfout
	s3, _ := newTestServer(t, nil)
	do(t, s3, "GET", "/v1/profile/c1b2c3d4e5f6a7b8", testSecret, nil)
	os.WriteFile(s3.profilePath("d1b2c3d4e5f6a7b8"), []byte("{kapot"), 0o600)
	do(t, s3, "GET", "/v1/profile/d1b2c3d4e5f6a7b8", testSecret, nil)
	scrape(t, s3).wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "read"), 0)
}

/* build-info */

func TestMetricsBouwInfo(t *testing.T) {
	bi := func(kv ...string) *debug.BuildInfo {
		b := &debug.BuildInfo{GoVersion: "go1.99"}
		for i := 0; i < len(kv); i += 2 {
			b.Settings = append(b.Settings, debug.BuildSetting{Key: kv[i], Value: kv[i+1]})
		}
		return b
	}
	gevallen := []struct {
		naam               string
		bi                 *debug.BuildInfo
		link               string
		revisie, aangepast string
	}{
		{"de waarde van de linker wint", bi("vcs.revision", "abc123", "vcs.modified", "false"), "def456", "def456", "false"},
		{"vcs zonder linkerwaarde", bi("vcs.revision", "abc123", "vcs.modified", "true"), "", "abc123", "true"},
		{"niets bekend", bi(), "", "unknown", "unknown"},
		{"alleen modified", bi("vcs.modified", "true"), "", "unknown", "true"},
		{"alleen de linker", bi(), "def456", "def456", "unknown"},
		{"lege vcs-revisie", bi("vcs.revision", ""), "", "unknown", "unknown"},
	}
	for _, g := range gevallen {
		r, m, v := bouwInfo(g.bi, g.link)
		if r != g.revisie || m != g.aangepast || v != "go1.99" {
			t.Errorf("%s: (%q, %q, %q), wil (%q, %q, go1.99)", g.naam, r, m, v, g.revisie, g.aangepast)
		}
	}
	if _, _, v := bouwInfo(nil, ""); v == "" {
		t.Errorf("zonder build-info hoort goversion toch gezet te zijn")
	}
}

/* geen persoonlijke waarden */

func TestMetricsGeenPersoonlijkeWaarden(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var geheim []string
	noteer := func(w ...string) { geheim = append(geheim, w...) }

	const code, profielID, kwaad = "aap-noot-mies-wim", "a1b2c3d4e5f6a7b8", "https://kwaadaardig.example"
	linkPost(t, s, code)
	do(t, s, "PUT", "/v1/profile/"+profielID, testSecret, []byte("profiel"))
	do(t, s, "GET", "/v1/profile/"+profielID, "verkeerd-secret-0123456789", nil)
	room, seat, guest := nieuweKamer(s)
	pairDo(t, s, codeA, codeB)
	busPost(t, s, busID(bewijsA), bewijsA, "x")
	pb, pbus := potjeBus("a")
	schrijfPotje(s, pb, pbus, "x")
	doeMetOrigin(s, "GET", "/healthz", kwaad)
	do(t, s, "GET", "/v1/link/"+code, "", nil)
	c := verbind(t, ctx, ts, room, seat)
	c.CloseNow()
	noteer(code, profielID, testSecret, "verkeerd-secret", room, seat, guest, codeA, codeB, bewijsA, busID(bewijsA),
		pb, pbus, kwaad, "evert.lammerts", "192.0.2.1", "127.0.0.1", hashVan(testSecret))
	wachtOp(t, s, meetSleutel("schaakheld_entries", "table", "websockets"), 0)

	tekst := scrape(t, s).tekst
	for _, g := range geheim {
		if strings.Contains(tekst, g) {
			t.Errorf("de metrics bevatten %q", g)
		}
	}
	if strings.Contains(tekst, "/v1/link/") {
		t.Errorf("een pad met een waarde van de client staat in de metrics")
	}
}

func hashVan(secret string) string {
	h, _ := bearerHash(&http.Request{Header: http.Header{"Authorization": {"Bearer " + secret}}})
	return h
}

/* de twee adressen */

func TestMetricsNietOpHetOpenbareAdres(t *testing.T) {
	s, _ := newTestServer(t, nil)
	for _, p := range []string{"/metrics", "/metrics/"} {
		if c := do(t, s, "GET", p, "", nil).Code; c != 404 {
			t.Errorf("GET %s op de openbare handler: %d, wil 404", p, c)
		}
	}
}

func TestMetricsHandlerAlleenOpMetrics(t *testing.T) {
	s, _ := newTestServer(t, nil)
	h := s.metricsHandler()
	for _, p := range []string{"/", "/healthz", "/v1/link", "/metrics/", "/metricsx", "/v1/room/ws"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", p, nil))
		if w.Code != 404 {
			t.Errorf("GET %s op de metrics-handler: %d, wil 404", p, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/metrics", nil))
	if w.Code != 405 {
		t.Errorf("POST /metrics: %d, wil 405", w.Code)
	}
}

/* een te grote body sluit de verbinding */

func TestMetricsTeGroteBodySluitVerbinding(t *testing.T) {
	s, _ := newTestServer(t, nil)
	ts := httptest.NewServer(s)
	defer ts.Close()
	cl := &http.Client{Transport: &http.Transport{}}
	defer cl.CloseIdleConnections()

	for _, tc := range []struct {
		naam, method, pad, auth string
		grootte                 int
	}{
		{"json", "POST", "/v1/bus/check", "", 8192 + 100},
		{"profiel", "PUT", "/v1/profile/a1b2c3d4e5f6a7b8", testSecret, maxBlob + 100},
	} {
		t.Run(tc.naam, func(t *testing.T) {
			req, err := http.NewRequest(tc.method, ts.URL+tc.pad, bytes.NewReader(bytes.Repeat([]byte("x"), tc.grootte)))
			if err != nil {
				t.Fatal(err)
			}
			if tc.auth != "" {
				req.Header.Set("Authorization", "Bearer "+tc.auth)
			}
			resp, err := cl.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			io.Copy(io.Discard, resp.Body)
			if resp.StatusCode != 413 {
				t.Fatalf("status %d, wil 413", resp.StatusCode)
			}
			if !resp.Close {
				t.Errorf("de 413 sluit de verbinding niet (resp.Close false)")
			}
		})
	}
}

/* een potjesbestand dat niet te lezen is */

func TestMetricsPotjeBestandNietTeLezen(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root leest elk bestand")
	}
	dir := t.TempDir()
	_, clk := newTestServer(t, opSchijf(dir, nil))
	_, bus := potjeBus("onleesbaar")
	pad := potjeBestand(dir, bus)
	schrijfBestand(t, pad, staatOpSchijf(clk.now().Add(time.Hour), "x"))
	if err := os.Chmod(pad, 0); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(pad, 0o600) })

	s, _ := newTestServer(t, opSchijf(dir, clk.now))
	m := scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "read"), 1)
	m.wil(t, meetSleutel("schaakheld_storage_errors_total", "op", "write"), 0)
	if !bestaat(pad) {
		t.Errorf("het bestand dat niet te lezen is moet blijven staan")
	}
}

/* de families */

func TestMetricsFamiliesPreciesEnGetypeerd(t *testing.T) {
	s, _ := newTestServer(t, nil)
	m := scrape(t, s)
	soorten := map[string]string{
		"schaakheld_build_info": "gauge", "process_start_time_seconds": "gauge", "go_goroutines": "gauge",
		"go_memstats_heap_alloc_bytes": "gauge", "schaakheld_entries": "gauge", "schaakheld_capacity": "gauge",
		"schaakheld_full_total": "counter", "schaakheld_evictions_total": "counter", "schaakheld_busy_total": "counter",
		"schaakheld_quota_refused_total": "counter", "schaakheld_requests_total": "counter", "schaakheld_origin_refused_total": "counter",
		"schaakheld_storage_errors_total": "counter", "schaakheld_profiles_expired_unconfirmed_total": "counter",
		"schaakheld_boxes_total": "counter", "schaakheld_host_requests_total": "counter",
	}
	if len(m.typen) != len(soorten) {
		t.Errorf("%d families, wil er %d: %v", len(m.typen), len(soorten), m.volgorde)
	}
	for naam, soort := range soorten {
		if m.typen[naam] != soort {
			t.Errorf("%s is %q, wil %q", naam, m.typen[naam], soort)
		}
	}
	for naam, soort := range m.typen {
		if (soort == "counter") != strings.HasSuffix(naam, "_total") {
			t.Errorf("%s is %s: alleen counters eindigen op _total", naam, soort)
		}
	}
}

/* verlopen is geen plaatsmaken, voor elke tabel */

func TestMetricsVerlopenMaaktGeenPlaats(t *testing.T) {
	s, clk := newTestServer(t, nil)
	nieuweKamer(s)
	pairDo(t, s, codeA, codeB)
	pb, pbus := potjeBus("a")
	schrijfPotje(s, pb, pbus, "x")
	m := scrape(t, s)
	for _, tb := range []string{"rooms", "pending", "potjes"} {
		m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 1)
	}
	clk.advance(roomMaxAge + potjeTTL + time.Hour)
	m = scrape(t, s)
	for _, tb := range meetTabellen {
		m.wil(t, meetSleutel("schaakheld_entries", "table", tb), 0)
	}
	for _, tb := range meetWeg {
		m.wil(t, meetSleutel("schaakheld_evictions_total", "table", tb), 0)
	}
}

/* elke wachtrij heeft een naam */

func TestMetricsElkeWachtrijHeeftEenNaam(t *testing.T) {
	s, _ := newTestServer(t, nil)
	typ := reflect.TypeOf(s).Elem()
	waarde := reflect.ValueOf(s).Elem()
	gezien := map[string]bool{}
	want := reflect.TypeOf(make(chan struct{}))
	n := 0
	for i := 0; i < typ.NumField(); i++ {
		if typ.Field(i).Type != want {
			continue
		}
		n++
		f := waarde.Field(i)
		c := reflect.NewAt(f.Type(), unsafe.Pointer(f.UnsafeAddr())).Elem().Interface().(chan struct{})
		naam := s.wachtrijNaam(c)
		if naam == "" {
			t.Errorf("het veld %s heeft geen naam in wachtrijNaam", typ.Field(i).Name)
		}
		if gezien[naam] {
			t.Errorf("de naam %q hoort bij twee velden", naam)
		}
		gezien[naam] = true
		if _, ok := s.m.druk[naam]; !ok {
			t.Errorf("de naam %q van %s staat niet in busy", naam, typ.Field(i).Name)
		}
	}
	if n != len(meetWachtrij) {
		t.Errorf("%d wachtrijen op server, %d in busy", n, len(meetWachtrij))
	}
}

/* labels met een aanhalingsteken, backslash of nieuwe regel */

func TestMetricsLabelsEscapen(t *testing.T) {
	got := labels("a", `x"y\z`+"\n"+`w`, "b", "gewoon")
	want := `{a="x\"y\\z\nw",b="gewoon"}`
	if got != want {
		t.Errorf("labels = %s, wil %s", got, want)
	}
	if !meetSample.MatchString("m" + got + " 1") {
		t.Errorf("%s is geen geldige sample", got)
	}
	if labels() != "" {
		t.Errorf("labels() zonder paren moet leeg zijn")
	}
}
