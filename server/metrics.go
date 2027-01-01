package main

// Getallen voor de monitoring, in het tekstformaat van Prometheus (versie
// 0.0.4), op een eigen adres (-metrics-addr). Geen enkel getal of label draagt
// iets wat een client stuurde of kreeg: de labelwaarden komen uit vaste
// lijsten, de patronen van de mux en de build-info.

import (
	"bufio"
	"net"
	"net/http"
	"runtime"
	"runtime/debug"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// revisie wordt bij het linken gezet voor een build zonder git:
// go build -ldflags "-X main.revisie=..."
var revisie string

type teller map[string]*atomic.Int64

func nieuweTeller(sleutels ...string) teller {
	t := teller{}
	for _, k := range sleutels {
		t[k] = new(atomic.Int64)
	}
	return t
}

func (t teller) plus(sleutel string) {
	if c := t[sleutel]; c != nil {
		c.Add(1)
	}
}

// de namen waaronder de server bereikbaar is, de nieuwste eerst; elke andere naam telt als anders
var serverNamen = []string{"api.schaakdraak.app", "schaak.bottledbits.com", "schaak2.bottledbits.com"}

const andereNaam = "anders"

// serverNaam maakt van de Host-header een van serverNamen of andereNaam, zonder poort, hoofdletters of punt aan het eind.
func serverNaam(host string) string {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.TrimSuffix(strings.ToLower(host), ".")
	if slices.Contains(serverNamen, host) {
		return host
	}
	return andereNaam
}

type metrics struct {
	start                    time.Time
	rev, aangepast, goversie string
	vol                      teller
	plaats                   teller
	quota                    teller
	druk                     teller
	opslag                   teller
	dozen                    teller
	namen                    teller
	origin                   atomic.Int64
	onbevestigdVerlopen      atomic.Int64
	mu                       sync.Mutex
	verzoeken                map[[2]string]int64
}

func newMetrics() *metrics {
	rev, aangepast, goversie := bouwInfo(nil, revisie)
	if bi, ok := debug.ReadBuildInfo(); ok {
		rev, aangepast, goversie = bouwInfo(bi, revisie)
	}
	return &metrics{
		start: time.Now(),
		rev:   rev, aangepast: aangepast, goversie: goversie,
		vol:       nieuweTeller("accounts", "boxes", "buses", "links", "potjes", "rooms", "websockets"),
		plaats:    nieuweTeller("accounts", "pending", "potjes", "rooms"),
		quota:     nieuweTeller("accounts", "boxes", "buses", "halves", "links", "potjes", "rooms", "websockets", "wissen"),
		druk:      nieuweTeller("box", "bus", "buscheck", "claim", "link", "pair", "potje", "put", "redeem", "room"),
		opslag:    nieuweTeller("read", "write", "handover-read"),
		dozen:     nieuweTeller("stored", "claimed", "expired", "too_big"),
		namen:     nieuweTeller(append([]string{andereNaam}, serverNamen...)...),
		verzoeken: map[[2]string]int64{},
	}
}

func (m *metrics) verzoek(route string, code int) {
	m.mu.Lock()
	m.verzoeken[[2]string{route, strconv.Itoa(code)}]++
	m.mu.Unlock()
}

// statusWriter onthoudt de status voor de teller. Unwrap laat de relay de
// verbinding nog overnemen. De limieten op een body krijgen hem niet: net/http
// meldt "te groot" via een methode van zijn eigen writer die Unwrap niet volgt.
type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	return w.ResponseWriter.Write(b)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// onderliggend geeft de writer die ServeHTTP kreeg, voor http.MaxBytesReader,
// zodat een 413 de verbinding blijft sluiten.
func onderliggend(w http.ResponseWriter) http.ResponseWriter {
	if sw, ok := w.(*statusWriter); ok {
		return sw.ResponseWriter
	}
	return w
}

func (w *statusWriter) code() int {
	if w.status == 0 {
		return http.StatusOK
	}
	return w.status
}

// bouwInfo kiest wat build_info zegt: de waarde van de linker, anders wat
// go build uit git haalde, anders unknown.
func bouwInfo(bi *debug.BuildInfo, linktijd string) (rev, aangepast, goversie string) {
	rev, aangepast, goversie = "unknown", "unknown", runtime.Version()
	if bi != nil {
		if bi.GoVersion != "" {
			goversie = bi.GoVersion
		}
		for _, s := range bi.Settings {
			switch s.Key {
			case "vcs.revision":
				if s.Value != "" {
					rev = s.Value
				}
			case "vcs.modified":
				if s.Value != "" {
					aangepast = s.Value
				}
			}
		}
	}
	if linktijd != "" {
		rev = linktijd
	}
	return rev, aangepast, goversie
}

type monster struct{ labels, waarde string }

type familie struct {
	naam, help, soort string
	monsters          []monster
}

var labelEscape = strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`)

func labels(kv ...string) string {
	var b strings.Builder
	for i := 0; i < len(kv); i += 2 {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(kv[i] + `="` + labelEscape.Replace(kv[i+1]) + `"`)
	}
	if b.Len() == 0 {
		return ""
	}
	return "{" + b.String() + "}"
}

func (s *server) metricsHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /metrics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		schrijfFamilies(bufio.NewWriter(w), s.verzamel())
	})
	return mux
}

func (s *server) verzamel() []familie {
	m := s.m
	var fams []familie
	voeg := func(naam, help, soort string, ms ...monster) {
		sort.Slice(ms, func(i, j int) bool { return ms[i].labels < ms[j].labels })
		fams = append(fams, familie{naam, help, soort, ms})
	}
	getal := func(n int64) string { return strconv.FormatInt(n, 10) }

	voeg("schaakheld_build_info", "Bouw van deze server.", "gauge",
		monster{labels("revision", m.rev, "modified", m.aangepast, "goversion", m.goversie), "1"})
	voeg("process_start_time_seconds", "Starttijd van de server in unix-seconden.", "gauge",
		monster{"", getal(m.start.Unix())})
	voeg("go_goroutines", "Aantal goroutines.", "gauge", monster{"", getal(int64(runtime.NumGoroutine()))})
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	voeg("go_memstats_heap_alloc_bytes", "Bytes in gebruik op de heap.", "gauge", monster{"", getal(int64(ms.HeapAlloc))})

	// de opruiming die elk verzoek doet, zodat verlopen entries niet meetellen
	s.mu.Lock()
	s.sweepLocked()
	s.sweepRoomsLocked()
	s.sweepBusesLocked()
	s.sweepPotjesLocked()
	s.veegDozenLocked()
	entries := map[string]int64{
		"accounts":   int64(s.accounts),
		"links":      int64(len(s.links)),
		"rooms":      int64(len(s.rooms)),
		"pending":    int64(len(s.pending)),
		"websockets": int64(s.wsActive.Load()),
		"buses":      int64(len(s.buses)),
		"potjes":     int64(len(s.potjes)),
		"boxes":      int64(len(s.dozen)),
	}
	s.mu.Unlock()
	caps := map[string]int64{
		"accounts":   int64(s.cfg.maxAccounts),
		"links":      int64(s.cfg.maxLinks),
		"rooms":      int64(s.cfg.maxRooms),
		"pending":    int64(s.cfg.maxPending),
		"websockets": int64(s.cfg.maxWs),
		"buses":      int64(s.cfg.maxBuses),
		"potjes":     int64(s.cfg.maxPotjes),
		"boxes":      int64(s.cfg.maxVerhuis),
	}
	var ent, capa []monster
	for tabel, n := range entries {
		ent = append(ent, monster{labels("table", tabel), getal(n)})
		capa = append(capa, monster{labels("table", tabel), getal(caps[tabel])})
	}
	voeg("schaakheld_entries", "Levende entries per tabel.", "gauge", ent...)
	voeg("schaakheld_capacity", "Grens van elke tabel.", "gauge", capa...)

	uitTeller := func(t teller, label string) []monster {
		var ms []monster
		for k, c := range t {
			ms = append(ms, monster{labels(label, k), getal(c.Load())})
		}
		return ms
	}
	voeg("schaakheld_full_total", "Verzoeken die een volle tabel weigerde.", "counter", uitTeller(m.vol, "table")...)
	voeg("schaakheld_quota_refused_total", "Verzoeken die een adres over zijn grens weigerde, per soort.", "counter", uitTeller(m.quota, "kind")...)
	voeg("schaakheld_evictions_total", "Entries weggegooid om plaats te maken.", "counter", uitTeller(m.plaats, "table")...)
	voeg("schaakheld_profiles_expired_unconfirmed_total", "Profielen die onbevestigd verliepen.", "counter",
		monster{"", getal(m.onbevestigdVerlopen.Load())})
	voeg("schaakheld_boxes_total", "Verhuisdozen die werden opgeslagen, geclaimd, verliepen of te groot waren.", "counter", uitTeller(m.dozen, "event")...)
	voeg("schaakheld_busy_total", "Verzoeken die na het wachten op een plek 429 kregen.", "counter", uitTeller(m.druk, "queue")...)

	var vz []monster
	m.mu.Lock()
	for k, n := range m.verzoeken {
		vz = append(vz, monster{labels("route", k[0], "code", k[1]), getal(n)})
	}
	m.mu.Unlock()
	voeg("schaakheld_requests_total", "Afgemaakte verzoeken.", "counter", vz...)
	voeg("schaakheld_host_requests_total", "Verzoeken aan de API per naam van de server, zonder healthz.", "counter", uitTeller(m.namen, "host")...)
	voeg("schaakheld_origin_refused_total", "Verzoeken met een Origin die niet op de lijst staat.", "counter",
		monster{"", getal(m.origin.Load())})
	voeg("schaakheld_storage_errors_total", "Mislukte leesacties en schrijfacties van bestanden.", "counter", uitTeller(m.opslag, "op")...)

	sort.Slice(fams, func(i, j int) bool { return fams[i].naam < fams[j].naam })
	return fams
}

func schrijfFamilies(w *bufio.Writer, fams []familie) {
	for _, f := range fams {
		w.WriteString("# HELP " + f.naam + " " + f.help + "\n")
		w.WriteString("# TYPE " + f.naam + " " + f.soort + "\n")
		for _, m := range f.monsters {
			w.WriteString(f.naam + m.labels + " " + m.waarde + "\n")
		}
	}
	w.Flush()
}
