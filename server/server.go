package main

// Vijf principes, uit het ontwerp-memo:
//   - geen enkel endpoint dat iets opsomt: kinderen zijn niet vindbaar
//   - bezit van code of secret is de autorisatie, geen accounts of sessies
//   - "fout" en "bestaat niet" zijn niet te onderscheiden (zelfde status)
//   - inwisselen is eenmalig, met vaste vertraging en een kleine
//     gelijktijdigheidslimiet: gokken op woordcodes loont niet
//   - de server ziet alleen versleutelde bytes, nooit inhoud

import (
	"bytes"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

const (
	linkTTL = 10 * time.Minute
	// een profiel waarin een jaar niemand schreef, is van niemand meer
	profielTTL = 365 * 24 * time.Hour
	// opruimen leest elk profiel; vaker dan eens per dag hoeft niet
	profielVeegElke = 24 * time.Hour
	maxPayload      = 4 << 10  // versleutelde credentials in een koppelcode
	maxBlob         = 64 << 10 // versleuteld profielblob
	// een profiel dat nog niet twee keer geschreven is en geen andere sleutel
	// kreeg, leeft kort: een verzonnen profiel krijgt zelden een tweede write
	onbevestigdTTL = 24 * time.Hour
	// zo ver leest de veeg van een profielbestand: tot en met de kleine velden
	kopBytes = 512
	// base64 van maxBlob plus de JSON eromheen
	profielBytesMax = (maxBlob+2)/3*4 + 512
)

// Registreren gaat door defaultSlots plekken die elk defaultDelay bezet
// zijn, dus er leven hoogstens linkTTL/defaultDelay*defaultSlots codes
// tegelijk (6000). defaultMaxLinks ligt daarboven: anders houdt een spuiter
// de tabel vol en krijgt een echt kind 429.
const (
	defaultDelay    = 200 * time.Millisecond
	defaultSlots    = 2
	defaultMaxLinks = 8192
)

const (
	defaultMaxAccounts = 65536
	defaultMaxRooms    = 1024
	defaultMaxWs       = 2048
	defaultMaxPending  = 1024
	defaultMaxBuses    = 8192
	defaultMaxPotjes   = 16384
	defaultMaxVerhuis  = 64
	defaultStopWacht   = 10 * time.Second
	defaultCheckSlots  = 64
)

// hoogstensInVenster: zoveel verzoeken kan een pad met slots plekken die
// elk delay bezet zijn, hoogstens afmaken binnen een venster van die lengte
func hoogstensInVenster(venster, delay time.Duration, slots int) int {
	return int((venster+delay-1)/delay) * slots
}

// linkTabelTeKlein: kan iedereen samen, zo snel als de rem toelaat, de
// tabel met koppelcodes vol houden? Dan krijgt een echt kind 429.
func linkTabelTeKlein(delay time.Duration, slots, maxLinks int) bool {
	if delay <= 0 {
		return true
	}
	return hoogstensInVenster(linkTTL, delay, slots) >= maxLinks
}

// busTabelTeKlein: kan iemand met de rem van POST /v1/bus de tabel met
// uitnodigingen binnen hun leven vol zetten? Dan krijgt een echt kind 429.
func busTabelTeKlein(delay time.Duration, slots, maxBuses int) bool {
	if delay <= 0 {
		return true
	}
	return hoogstensInVenster(busTTL, delay, slots) >= maxBuses
}

var (
	codeRe   = regexp.MustCompile(`^[a-z0-9-]{4,64}$`)
	idRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	originRe = regexp.MustCompile(`^[a-z][a-z0-9+.-]*://[a-z0-9.-]+(:[0-9]+)?$`)
)

// schaakdraak.app is het eigen adres van de app; schaakheld.app en evert.lammerts.online zijn de adressen van daarvoor,
// waar apparaten die nog niet verhuisd zijn blijven spelen; schaakheld://app is de iOS-app: die toont de pagina onder dat
// adres.
const standaardOrigins = "https://schaakdraak.app,https://schaakheld.app,https://evert.lammerts.online,schaakheld://app"

// CORS en de relay vergelijken de Origin-header precies met de lijst, en een
// browser stuurt schema en host in kleine letters; daarom staan ze zo in de
// lijst.
func leesOrigins(lijst string) ([]string, error) {
	var origins []string
	for _, getypt := range strings.Split(lijst, ",") {
		getypt = strings.TrimSpace(getypt)
		o := strings.ToLower(getypt)
		if !originRe.MatchString(o) {
			return nil, fmt.Errorf("-origin: %q is geen origin (schema://host of schema://host:poort)", getypt)
		}
		origins = append(origins, o)
	}
	return origins, nil
}

type config struct {
	dataDir     string
	origins     []string
	redeemDelay time.Duration
	redeemSlots int
	maxLinks    int                  // max openstaande koppelcodes tegelijk
	maxAccounts int                  // max profielen op schijf
	maxRooms    int                  // max kamers tegelijk
	maxWs       int                  // max websocket-verbindingen tegelijk
	maxPending  int                  // max helften en matches van woordcodes tegelijk
	maxBuses    int                  // max uitnodigingen tegelijk
	maxPotjes   int                  // max staten van een paar
	maxVerhuis  int                  // max verhuisdozen tegelijk
	checkSlots  int                  // gelijktijdige bus-checks
	perAdres    adresLimieten        // nieuwe entries en verbindingen per client-adres
	overdracht  string               // pad van het overdrachtsbestand; leeg is geen overdracht
	stopWacht   time.Duration        // hoe lang een stop op lopende verzoeken wacht
	queueWait   time.Duration        // hoe lang een verzoek op een slot wacht
	now         func() time.Time     // injecteerbaar voor de TTL-tests
	fsync       func(*os.File) error // injecteerbaar: de tests met duizenden bestanden slaan hem over
	verwijder   func(string) error   // injecteerbaar: een profielbestand dat niet weg kan
}

type linkEntry struct {
	payload string
	expires time.Time
}

type server struct {
	cfg config
	mux *http.ServeMux
	m   *metrics

	mu          sync.Mutex // beschermt alle tabellen hieronder en hun bestanden op schijf
	links       map[string]linkEntry
	accounts    int               // aantal profielbestanden, begrensd door maxAccounts
	kandidaten  []ruimteKandidaat // onbevestigde profielen, oudste eerst: wie plaats maakt in een volle tabel
	gelezen     atomic.Int64      // bytes die profielbestanden lazen, voor de tests van wat de veeg leest
	mapLezingen atomic.Int64      // keren dat de profielmap werd doorlopen
	profielVeeg time.Time         // wanneer veegProfielenLocked het laatst liep
	rooms       map[string]*room
	pending     map[string]*pendingPair
	buses       map[string]busEntry
	potjes      map[string]potjeEntry
	dozen       map[string]doosEntry // de verhuisdozen; de bytes staan alleen op schijf

	// losse semaforen (elk cfg.redeemSlots breed) voor de
	// onge-authenticeerde schrijfpaden, zodat een vloed op het ene pad
	// het andere niet meesleept
	redeemC chan struct{}
	linkC   chan struct{}
	putC    chan struct{}
	roomC   chan struct{}
	pairC   chan struct{}
	busC    chan struct{}
	checkC  chan struct{}
	potjeC  chan struct{}
	doosC   chan struct{}
	claimC  chan struct{}

	adressen *adressen

	wsActive atomic.Int32 // gelijktijdige websocket-verbindingen, begrensd door cfg.maxWs

	// de kamerverbindingen die een stop moet sluiten en afwachten; eigen
	// slot, zodat de stop ze sluit zonder s.mu vast te houden
	wsMu    sync.Mutex
	wsConns map[*websocket.Conn]struct{}
	wsStop  bool
	wsLoopt sync.WaitGroup
}

func newServer(cfg config) (*server, error) {
	if cfg.now == nil {
		cfg.now = time.Now
	}
	if cfg.fsync == nil {
		cfg.fsync = (*os.File).Sync
	}
	if cfg.verwijder == nil {
		cfg.verwijder = os.Remove
	}
	if cfg.redeemSlots <= 0 {
		cfg.redeemSlots = defaultSlots
	}
	if cfg.maxLinks <= 0 {
		cfg.maxLinks = defaultMaxLinks
	}
	if cfg.maxAccounts <= 0 {
		cfg.maxAccounts = defaultMaxAccounts
	}
	if cfg.maxRooms <= 0 {
		cfg.maxRooms = defaultMaxRooms
	}
	if cfg.maxWs <= 0 {
		cfg.maxWs = defaultMaxWs
	}
	if cfg.maxPending <= 0 {
		cfg.maxPending = defaultMaxPending
	}
	if cfg.maxBuses <= 0 {
		cfg.maxBuses = defaultMaxBuses
	}
	if cfg.maxPotjes <= 0 {
		cfg.maxPotjes = defaultMaxPotjes
	}
	if cfg.maxVerhuis <= 0 {
		cfg.maxVerhuis = defaultMaxVerhuis
	}
	if cfg.checkSlots <= 0 {
		cfg.checkSlots = defaultCheckSlots
	}
	cfg.perAdres = cfg.perAdres.metStandaard()
	if cfg.stopWacht <= 0 {
		cfg.stopWacht = defaultStopWacht
	}
	if cfg.queueWait <= 0 {
		cfg.queueWait = 2 * time.Second
	}
	if err := os.MkdirAll(cfg.dataDir, 0o700); err != nil {
		return nil, err
	}
	s := &server{
		cfg:      cfg,
		m:        newMetrics(),
		links:    map[string]linkEntry{},
		rooms:    map[string]*room{},
		pending:  map[string]*pendingPair{},
		buses:    map[string]busEntry{},
		potjes:   map[string]potjeEntry{},
		dozen:    map[string]doosEntry{},
		wsConns:  map[*websocket.Conn]struct{}{},
		adressen: nieuweAdressen(cfg.perAdres),
		redeemC:  make(chan struct{}, cfg.redeemSlots),
		linkC:    make(chan struct{}, cfg.redeemSlots),
		putC:     make(chan struct{}, cfg.redeemSlots),
		roomC:    make(chan struct{}, cfg.redeemSlots),
		pairC:    make(chan struct{}, cfg.redeemSlots),
		busC:     make(chan struct{}, cfg.redeemSlots),
		checkC:   make(chan struct{}, cfg.checkSlots),
		potjeC:   make(chan struct{}, cfg.redeemSlots),
		doosC:    make(chan struct{}, cfg.redeemSlots),
		claimC:   make(chan struct{}, cfg.redeemSlots),
	}
	entries, err := os.ReadDir(cfg.dataDir)
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		// door een crash achtergebleven tempbestanden opruimen
		if strings.HasPrefix(e.Name(), ".tmp-") {
			os.Remove(filepath.Join(cfg.dataDir, e.Name()))
		}
	}
	s.veegProfielenLocked()
	if err := s.laadPotjes(); err != nil {
		return nil, err
	}
	if err := s.laadDozen(); err != nil {
		return nil, err
	}
	s.leesOverdracht()
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/link", s.handleLink)
	mux.HandleFunc("POST /v1/link/redeem", s.handleRedeem)
	mux.HandleFunc("GET /v1/profile/{id}", s.handleProfileGet)
	mux.HandleFunc("PUT /v1/profile/{id}", s.handleProfilePut)
	mux.HandleFunc("DELETE /v1/profile/{id}", s.handleProfileDelete)
	mux.HandleFunc("POST /v1/profile/{id}/toegang", s.handleToegang)
	mux.HandleFunc("POST /v1/room", s.handleRoomCreate)
	mux.HandleFunc("POST /v1/pair", s.handlePair)
	mux.HandleFunc("GET /v1/room/ws", s.handleRoomWS)
	mux.HandleFunc("POST /v1/bus", s.handleBusPost)
	mux.HandleFunc("POST /v1/bus/check", s.handleBusCheck)
	mux.HandleFunc("POST /v1/potje", s.handlePotjePost)
	mux.HandleFunc("PUT /v1/verhuis/{id}", s.handleDoosPut)
	mux.HandleFunc("GET /v1/verhuis/{id}", s.handleDoosGet)
	mux.HandleFunc("DELETE /v1/verhuis/{id}", s.handleDoosDelete)
	mux.HandleFunc(routeGezond, func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, "ok\n")
	})
	s.mux = mux
	return s, nil
}

const routeGezond = "GET /healthz"

func (s *server) ServeHTTP(rw http.ResponseWriter, r *http.Request) {
	w := &statusWriter{ResponseWriter: rw}
	_, route := s.mux.Handler(r)
	// Een onbekend pad telt niet: bots vragen die onder elke naam, en dan lijkt een naam die geen app meer gebruikt nooit
	// stil. De teller loopt voor het antwoord, want een verbinding van de relay blijft uren open.
	if route != "" && route != routeGezond {
		s.m.namen.plus(serverNaam(r.Host))
	}
	if !s.cors(w, r) {
		http.Error(w, "origin niet toegestaan", http.StatusForbidden)
		if route == "" {
			route = "other"
		}
		s.m.verzoek(route, w.code())
		return
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		s.m.verzoek("OPTIONS", w.code())
		return
	}
	s.mux.ServeHTTP(w, r)
	route = r.Pattern
	if route == "" {
		route = "other"
	}
	s.m.verzoek(route, w.code())
}

// cors staat alleen de origins van -origin toe en zegt false bij een andere:
// die krijgt geen handler, want een webpagina van een ander kan anders de
// browsers van zijn bezoekers kamers en uitnodigingen laten maken. Zonder
// Origin-header (curl, de app zelf) doen we niets.
func (s *server) cors(w http.ResponseWriter, r *http.Request) bool {
	o := r.Header.Get("Origin")
	if o == "" {
		return true
	}
	w.Header().Add("Vary", "Origin")
	if !slices.Contains(s.cfg.origins, o) {
		s.m.origin.Add(1)
		return false
	}
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", o)
	h.Set("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
	h.Set("Access-Control-Max-Age", "86400")
	return true
}

/* ---------- koppelcodes (endpoint 1 en 2) ---------- */

// acquire pakt een plekje in een semafoor of wacht daar kort op; wie na
// queueWait nog geen plek heeft krijgt 429. Zo overleeft normaal gebruik
// een korte piek, terwijl een vloed geen eindeloze wachtrij opbouwt.
func (s *server) acquire(w http.ResponseWriter, c chan struct{}) bool {
	select {
	case c <- struct{}{}:
		return true
	case <-time.After(s.cfg.queueWait):
		s.m.druk.plus(s.wachtrijNaam(c))
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return false
	}
}

func (s *server) wachtrijNaam(c chan struct{}) string {
	switch c {
	case s.redeemC:
		return "redeem"
	case s.linkC:
		return "link"
	case s.putC:
		return "put"
	case s.roomC:
		return "room"
	case s.pairC:
		return "pair"
	case s.busC:
		return "bus"
	case s.checkC:
		return "buscheck"
	case s.potjeC:
		return "potje"
	case s.doosC:
		return "box"
	case s.claimC:
		return "claim"
	}
	return ""
}

// handleLink registreert {code -> versleutelde credentials} met een TTL.
// Opnieuw registreren onder dezelfde code overschrijft: de code is
// hoog-entropisch en machine-gegenereerd, wie hem kent mag hem zetten.
// Registreren krijgt dezelfde rem als inwisselen (het is even
// onge-authenticeerd), en een volle tabel geeft ALLES 429, ook een
// bestaande code: anders was vol-zijn een orakel voor welke codes bestaan.
func (s *server) handleLink(w http.ResponseWriter, r *http.Request) {
	var in struct{ Code, Payload string }
	if !readJSON(w, r, maxPayload+1024, &in) {
		return
	}
	in.Code = strings.ToLower(strings.TrimSpace(in.Code))
	if !codeRe.MatchString(in.Code) || in.Payload == "" || len(in.Payload) > maxPayload {
		http.Error(w, "ongeldig verzoek", http.StatusBadRequest)
		return
	}
	if !s.acquire(w, s.linkC) {
		return
	}
	defer func() { <-s.linkC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	s.sweepLocked()
	// begrensd: wie het endpoint bespuit met verzonnen codes vult anders
	// onbeperkt geheugen binnen een TTL-venster
	vol := len(s.links) >= s.cfg.maxLinks
	// een adres over zijn grens krijgt ook voor een bestaande code 429, net als bij een volle tabel
	adres, now := clientAdres(r), s.cfg.now()
	pas := s.adressen.past(quotaKoppelcodes, adres, now)
	if !vol && pas {
		if _, bestaat := s.links[in.Code]; !bestaat {
			s.adressen.tel(quotaKoppelcodes, adres, now)
		}
		s.links[in.Code] = linkEntry{payload: in.Payload, expires: now.Add(linkTTL)}
	}
	s.mu.Unlock()
	if vol {
		s.m.vol.plus("links")
	} else if !pas {
		s.m.quota.plus("links")
	}
	if vol || !pas {
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleRedeem wisselt een koppelcode eenmalig in. Elke uitkomst duurt even
// lang (vaste vertraging) en de semafoor begrenst hoeveel pogingen er
// tegelijk lopen, dus ook hoeveel er per seconde kunnen.
func (s *server) handleRedeem(w http.ResponseWriter, r *http.Request) {
	// eerst de body lezen, dan pas een slot pakken: anders houdt een
	// traag-druppelende client een slot de volle ReadTimeout bezet en is
	// de gelijktijdigheidslimiet zelf een denial-of-service-knop
	var in struct{ Code string }
	if !readJSON(w, r, 4096, &in) {
		return
	}
	in.Code = strings.ToLower(strings.TrimSpace(in.Code))
	if !s.acquire(w, s.redeemC) {
		return
	}
	defer func() { <-s.redeemC }()
	time.Sleep(s.cfg.redeemDelay)
	payload := ""
	s.mu.Lock()
	if e, ok := s.links[in.Code]; ok && s.cfg.now().Before(e.expires) {
		payload = e.payload
	}
	delete(s.links, in.Code) // eenmalig, ook een verlopen entry gaat weg
	s.sweepLocked()
	s.mu.Unlock()
	if payload == "" {
		http.Error(w, "onbekende of verlopen code", http.StatusNotFound)
		return
	}
	writeJSON(w, map[string]string{"payload": payload})
}

func (s *server) sweepLocked() {
	now := s.cfg.now()
	for c, e := range s.links {
		if !now.Before(e.expires) {
			delete(s.links, c)
		}
	}
}

/* ---------- profielblobs (endpoint 3) ---------- */

func profielLeeft(pf profileFile, now time.Time) bool {
	ttl := profielTTL
	if pf.Onbevestigd {
		ttl = onbevestigdTTL
	}
	return now.Before(time.Unix(pf.Updated, 0).Add(ttl))
}

// leesKop leest van een profielbestand alleen de kleine velden die voor de
// blob staan. Een bestand van voor die volgorde, of dat niet te lezen is,
// leest hij helemaal.
func (s *server) leesKop(id string) (pf profileFile, exists bool, err error) {
	f, err := os.Open(s.profilePath(id))
	if errors.Is(err, os.ErrNotExist) {
		return pf, false, nil
	}
	if err != nil {
		s.m.opslag.plus("read")
		return pf, false, err
	}
	buf := make([]byte, kopBytes)
	n, _ := io.ReadFull(f, buf)
	f.Close()
	s.gelezen.Add(int64(n))
	if pf, ok := kopVan(buf[:n]); ok {
		return pf, true, nil
	}
	return s.loadStored(id)
}

func kopVan(kop []byte) (pf profileFile, ok bool) {
	dec := json.NewDecoder(bytes.NewReader(kop))
	if t, err := dec.Token(); err != nil || t != json.Delim('{') {
		return pf, false
	}
	gezien := false
	for dec.More() {
		t, err := dec.Token()
		sleutel, _ := t.(string)
		if err != nil {
			return pf, false
		}
		switch sleutel {
		case "blob":
			return pf, gezien
		case "updated":
			err = dec.Decode(&pf.Updated)
			gezien = err == nil
		case "onbevestigd":
			err = dec.Decode(&pf.Onbevestigd)
		default:
			var weg json.RawMessage
			err = dec.Decode(&weg)
		}
		if err != nil {
			return pf, false
		}
	}
	return pf, gezien
}

// veegProfielenLocked haalt verlopen profielen van de schijf, telt de rest
// opnieuw en bouwt de lijst op van onbevestigde profielen die plaats kunnen
// maken; een bestand dat niet te lezen is, blijft staan en telt mee.
func (s *server) veegProfielenLocked() {
	now := s.cfg.now()
	s.profielVeeg = now
	s.mapLezingen.Add(1)
	entries, err := os.ReadDir(s.cfg.dataDir)
	if err != nil {
		return
	}
	n := 0
	var kandidaten []ruimteKandidaat
	for _, e := range entries {
		id, isJSON := strings.CutSuffix(e.Name(), ".json")
		if !isJSON || e.IsDir() {
			continue
		}
		pf, exists, err := s.leesKop(id)
		if err == nil && exists && !profielLeeft(pf, now) && s.cfg.verwijder(s.profilePath(id)) == nil {
			if pf.Onbevestigd {
				s.m.onbevestigdVerlopen.Add(1)
			}
			continue
		}
		if err == nil && exists && pf.Onbevestigd {
			kandidaten = append(kandidaten, ruimteKandidaat{id, pf.Updated})
		}
		n++
	}
	s.accounts = n
	s.veegDozenLocked()
	sort.SliceStable(kandidaten, func(i, j int) bool { return kandidaten[i].updated < kandidaten[j].updated })
	s.kandidaten = kandidaten
}

type ruimteKandidaat struct {
	id      string
	updated int64
}

// kiesPlaatsLocked geeft het oudste onbevestigde profiel dat nog zo op
// schijf staat als de lijst zegt; wat intussen bevestigd of overschreven is,
// gaat van de lijst. Het profiel blijft staan: het gaat pas weg als het
// nieuwe bestand er is.
func (s *server) kiesPlaatsLocked() (pf profileFile, ok bool) {
	for len(s.kandidaten) > 0 {
		k := s.kandidaten[0]
		pf, exists, err := s.leesKop(k.id)
		if err == nil && exists && pf.Onbevestigd && pf.Updated == k.updated {
			return pf, true
		}
		s.kandidaten = s.kandidaten[1:]
	}
	return pf, false
}

// maakPlaatsLocked haalt het profiel weg dat kiesPlaatsLocked gaf. Het gaat
// ook van de lijst als het niet weg kan, anders houdt het elke volgende plaats
// vast en groeit de tabel voorbij zijn grens.
func (s *server) maakPlaatsLocked(pf profileFile) {
	k := s.kandidaten[0]
	s.kandidaten = s.kandidaten[1:]
	if s.cfg.verwijder(s.profilePath(k.id)) != nil {
		return
	}
	s.accounts--
	if profielLeeft(pf, s.cfg.now()) {
		s.m.plaats.plus("accounts")
	} else {
		s.m.onbevestigdVerlopen.Add(1)
	}
}

// De kleine velden staan voor de blob: de veeg leest alleen het begin van
// het bestand.
type profileFile struct {
	Updated int64 `json:"updated"`
	// ontbreekt in een bestand van voor de bevestiging: dat telt als bevestigd
	Onbevestigd bool   `json:"onbevestigd,omitempty"`
	SecretHash  string `json:"secret_hash"`
	Blob        string `json:"blob"`
}

// bearerHash haalt het accountSecret uit de Authorization-header en hasht
// het meteen: het secret zelf raakt verder niets aan.
func bearerHash(r *http.Request) (string, bool) {
	h := r.Header.Get("Authorization")
	const p = "Bearer "
	if !strings.HasPrefix(h, p) {
		return "", false
	}
	secret := strings.TrimSpace(h[len(p):])
	if len(secret) < 16 || len(secret) > 128 {
		return "", false
	}
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:]), true
}

// idRe staat geen punten of schuine strepen toe, dus het pad blijft binnen
// de datamap.
func (s *server) profilePath(id string) string {
	return filepath.Join(s.cfg.dataDir, id+".json")
}

// notFound is het enige foutantwoord op de profiel-endpoints: een fout
// secret, een onbekend account en een kapot verzoek zien er identiek uit.
func notFound(w http.ResponseWriter) {
	http.Error(w, "niet gevonden", http.StatusNotFound)
}

// loadStored leest een profielbestand. Corrupt telt als onbestaand (het is
// hetzelfde antwoord waard); alleen echte IO-fouten komen als error terug.
func (s *server) loadStored(id string) (pf profileFile, exists bool, err error) {
	data, err := os.ReadFile(s.profilePath(id))
	if errors.Is(err, os.ErrNotExist) {
		return pf, false, nil
	}
	if err != nil {
		s.m.opslag.plus("read")
		return pf, false, err
	}
	s.gelezen.Add(int64(len(data)))
	if json.Unmarshal(data, &pf) != nil {
		return pf, false, nil
	}
	return pf, true, nil
}

// dummyHash zorgt dat een onbekend account dezelfde vergelijking doorloopt
// als een bestaand account: het hash-vergelijk verraadt zo geen bestaan.
// Het bestandslees-verschil ervoor is niet volledig glad te strijken; dat
// is acceptabel omdat account-ids 128-bit random zijn en er dus geen
// afloopbare id-ruimte bestaat.
var dummyHash = func() string {
	sum := sha256.Sum256([]byte("schaakheld-dummy"))
	return hex.EncodeToString(sum[:])
}()

// secretOK is de ENIGE plek waar het secret gecontroleerd wordt; GET en
// PUT delen hem zodat hun autorisatie nooit uiteen kan lopen.
func secretOK(pf profileFile, exists bool, hash string) bool {
	stored := dummyHash
	if exists {
		stored = pf.SecretHash
	}
	return subtle.ConstantTimeCompare([]byte(stored), []byte(hash)) == 1 && exists
}

func (s *server) handleProfileGet(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	pf, exists, err := s.loadStored(id)
	if err != nil {
		log.Printf("profiel lezen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	exists = exists && profielLeeft(pf, s.cfg.now())
	if !secretOK(pf, exists, hash) {
		notFound(w)
		return
	}
	blob, err := base64.StdEncoding.DecodeString(pf.Blob)
	if err != nil {
		notFound(w)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Write(blob)
}

// handleProfilePut maakt het account bij de eerste PUT (het secret claimt
// het id, tot maxAccounts) en eist daarna hetzelfde secret voor elke
// overschrijving.
func (s *server) handleProfilePut(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(onderliggend(w), r.Body, maxBlob))
	if err != nil {
		http.Error(w, "te groot", http.StatusRequestEntityTooLarge)
		return
	}
	if len(body) == 0 {
		http.Error(w, "leeg", http.StatusBadRequest)
		return
	}
	// dezelfde rem als op de koppelcodes: aanmaken is onge-authenticeerd,
	// en doordat ELKE put erdoorheen gaat valt uit het tijdsverschil ook
	// niet af te lezen of een id bestond
	if !s.acquire(w, s.putC) {
		return
	}
	defer func() { <-s.putC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cfg.now().Sub(s.profielVeeg) >= profielVeegElke {
		s.veegProfielenLocked()
	}
	pf, exists, err := s.loadStored(id)
	if err != nil {
		log.Printf("profiel lezen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	// een verlopen profiel staat nog op schijf en telt al mee, maar het id
	// is vrij: dit schrijven claimt het opnieuw
	verlopen := exists && !profielLeeft(pf, s.cfg.now())
	exists = exists && !verlopen
	if exists && !secretOK(pf, true, hash) {
		notFound(w)
		return
	}
	// een adres dat zijn nieuwe profielen op heeft, krijgt hetzelfde antwoord
	adres, now := clientAdres(r), s.cfg.now()
	if !exists && !s.adressen.past(quotaProfielen, adres, now) {
		s.m.quota.plus("accounts")
		notFound(w)
		return
	}
	// begrensd: anders schrijft een spuiter met verzonnen ids de schijf
	// vol. Zelfde antwoord als elk ander falen, dus geen vol-orakel; dat
	// het echt vol raakt ziet de monitoring op de homelab, niet de klant.
	// Een volle tabel geeft een plek aan het oudste onbevestigde profiel,
	// maar pas als het nieuwe bestand er staat.
	var plaats profileFile
	maaktPlaats := false
	if !exists && !verlopen && s.accounts >= s.cfg.maxAccounts {
		if plaats, maaktPlaats = s.kiesPlaatsLocked(); !maaktPlaats {
			s.m.vol.plus("accounts")
			notFound(w)
			return
		}
	}
	out := profileFile{
		SecretHash: hash,
		Blob:       base64.StdEncoding.EncodeToString(body),
		Updated:    s.cfg.now().Unix(),
		// een tweede schrijven met het juiste secret bevestigt
		Onbevestigd: !exists,
	}
	if err := s.writeFileAtomic(s.profilePath(id), out); err != nil {
		log.Printf("profiel schrijven: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	if !exists && !verlopen {
		s.accounts++
	}
	if !exists {
		s.adressen.tel(quotaProfielen, adres, now)
		s.kandidaten = append(s.kandidaten, ruimteKandidaat{id, out.Updated})
	}
	if maaktPlaats {
		s.maakPlaatsLocked(plaats)
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleToegang zet een andere sleutel op een profiel: wie de sleutel van nu
// toont, krijgt de nieuwe ervoor in de plaats. Zo kan een apparaat dat met
// het geheim van het account zelf binnenkwam, overstappen op een sleutel
// waar de server dat geheim niet uit leert.
func (s *server) handleToegang(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	var in struct {
		Toegang string `json:"toegang"`
	}
	if !readJSONStrict(w, r, 1024, &in) {
		return
	}
	nieuw := strings.TrimSpace(in.Toegang)
	if len(nieuw) < 16 || len(nieuw) > 128 {
		notFound(w)
		return
	}
	if !s.acquire(w, s.putC) {
		return
	}
	defer func() { <-s.putC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	defer s.mu.Unlock()
	pf, exists, err := s.loadStored(id)
	if err != nil {
		log.Printf("profiel lezen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	exists = exists && profielLeeft(pf, s.cfg.now())
	if !secretOK(pf, exists, hash) {
		notFound(w)
		return
	}
	sum := sha256.Sum256([]byte(nieuw))
	pf.SecretHash = hex.EncodeToString(sum[:])
	pf.Updated = s.cfg.now().Unix()
	pf.Onbevestigd = false
	if err := s.writeFileAtomic(s.profilePath(id), pf); err != nil {
		log.Printf("profiel schrijven: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleProfileDelete wist een profiel voor wie de sleutel van nu toont en
// geeft zijn plek in de tabel vrij. Zonder dat de sleutel klopt verandert er
// niets, en een mislukte poging telt in een grens van zichzelf: een adres dat
// die op heeft krijgt 429 nog voor het id bekeken wordt.
func (s *server) handleProfileDelete(w http.ResponseWriter, r *http.Request) {
	adres, now := clientAdres(r), s.cfg.now()
	if !s.adressen.past(quotaWissen, adres, now) {
		s.m.quota.plus("wissen")
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return
	}
	id := r.PathValue("id")
	hash, ok := bearerHash(r)
	if !ok || !idRe.MatchString(id) {
		notFound(w)
		return
	}
	if !s.acquire(w, s.putC) {
		return
	}
	defer func() { <-s.putC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	defer s.mu.Unlock()
	pf, exists, err := s.loadStored(id)
	if err != nil {
		log.Printf("profiel lezen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	exists = exists && profielLeeft(pf, now)
	if !secretOK(pf, exists, hash) {
		s.adressen.tel(quotaWissen, adres, now)
		notFound(w)
		return
	}
	if err := os.Remove(s.profilePath(id)); err != nil {
		s.m.opslag.plus("write")
		log.Printf("profiel wissen: %v", zonderPad(err))
		http.Error(w, "opslag mislukt", http.StatusInternalServerError)
		return
	}
	s.accounts--
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) writeFileAtomic(path string, v any) (err error) {
	defer func() {
		if err != nil {
			s.m.opslag.plus("write")
		}
	}()
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return s.schrijfAtomisch(path, data)
}

func (s *server) schrijfAtomisch(path string, data []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	// fsync van bestand en map: zonder dit kan een stroomstoring vlak na
	// de rename een leeg of ontbrekend profiel achterlaten, en de
	// eerstvolgende restic-run is pas dagen later
	if err := s.cfg.fsync(tmp); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmp.Name(), 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp.Name(), path); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(path))
	if err != nil {
		return err
	}
	defer dir.Close()
	return s.cfg.fsync(dir)
}

/* ---------- kleine helpers ---------- */

func readJSON(w http.ResponseWriter, r *http.Request, limit int64, v any) bool {
	body, err := io.ReadAll(http.MaxBytesReader(onderliggend(w), r.Body, limit))
	if err != nil {
		http.Error(w, "body te groot", http.StatusRequestEntityTooLarge)
		return false
	}
	if err := json.Unmarshal(body, v); err != nil {
		http.Error(w, "geen geldige json", http.StatusBadRequest)
		return false
	}
	return true
}

// readJSONStrict weigert ook een veld dat v niet kent en alles na het
// object: wat de server niet nodig heeft, hoort hij niet te krijgen.
func readJSONStrict(w http.ResponseWriter, r *http.Request, limit int64, v any) bool {
	body, err := io.ReadAll(http.MaxBytesReader(onderliggend(w), r.Body, limit))
	if err != nil {
		http.Error(w, "body te groot", http.StatusRequestEntityTooLarge)
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	// json.Valid en niet dec.More: More ziet tekst die met } of ] begint niet
	if !json.Valid(body) || dec.Decode(v) != nil {
		http.Error(w, "geen geldige json", http.StatusBadRequest)
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, v any) {
	writeJSONStatus(w, http.StatusOK, v)
}

func writeJSONStatus(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("json schrijven: %v", err)
	}
}
