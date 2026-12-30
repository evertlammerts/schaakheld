package main

// Kamers en samenspelen (endpoint 4 en 5 uit het memo). Een kamer is
// (id, twee stoeltokens); bezit van een stoeltoken is het stoeltje.
// Kamers leven alleen in het geheugen: een potje is een sessie, geen
// administratie. Er is niets dat kamers of spelers opsomt.
//
// Twee routes naar een kamer:
//   - QR (bij elkaar in de kamer): de host maakt een kamer aan en krijgt
//     beide tokens; het gasttoken gaat in de QR, dus via het scherm, nooit
//     via een server.
//   - Wederzijdse woordcodes (op afstand): beide kinderen genereren twee
//     woorden en typen die van de ander. De server ziet alleen hashes en
//     koppelt pas bij wederzijds aanwijzen: A zegt (ik=a, ander=b) en B
//     zegt (ik=b, ander=a). Wie een code raadt maar niet aangewezen wordt
//     matcht nooit (pinning); een kaping vergt beide codes binnen het
//     venster, tegen dezelfde rem als elk onge-authenticeerd schrijfpad.
//
// De relay is dom: berichten gaan ongelezen naar het andere stoeltje.
// Het zetprotocol (zet, kleurtoewijzing, hersync via FEN, revanche) leeft
// in de client en is transport-onafhankelijk, zoals het memo wil.

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// newToken: 128 bits random, in hetzelfde tekenrepertoire als idRe.
func newToken() string {
	b := make([]byte, 16)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// Een kamer waar beide stoeltjes ooit verbonden waren, heeft een potje en
// overleeft het avondeten en de nacht. Een kamer zonder tweede stoel (een
// onbeantwoorde uitnodiging, een ongebruikte speelcode) houdt het korte
// leven, anders vullen die de kamertabel.
const (
	pairTTL      = 5 * time.Minute
	roomIdle     = 15 * time.Minute
	roomMaxAge   = 3 * time.Hour // harde bovengrens, ook voor een openbaar gehouden socket
	gameIdle     = 12 * time.Hour
	kamerStilMax = 12 * time.Hour // de privacypagina belooft dit
	gameMaxAge   = 48 * time.Hour
	evictMinAge  = 3 * time.Second // een net uitgedeelde kamer wijkt niet voor zijn eerste stoel verbonden is
	maxWsBytes   = 4 << 10
	joinTimeout  = 10 * time.Second
	writeWait    = 10 * time.Second
	pingEvery    = 30 * time.Second
	pingWait     = 10 * time.Second

	kamerVeegElke = time.Minute
)

type seat struct {
	token string
	live  atomic.Bool // heeft dit stoeltje een levende verbinding? (lockvrij leesbaar)

	// beschermt conn en houdt live gelijk met conn. Nooit vastgehouden
	// tijdens netwerkverkeer, dus mag hij onder s.mu genomen worden; s.mu
	// onder mu nemen mag nooit.
	mu   sync.Mutex
	conn *websocket.Conn
}

// write stuurt een bericht naar de bezetter van dit stoeltje, met een eigen
// deadline. Een peer die niet meer leest (dood, kwaadaardig) blokkeert zo
// niet de schrijver: de write verloopt en de verbinding gaat dicht, wat de
// leeslus van die peer wakker maakt om op te ruimen.
func (st *seat) write(data []byte) {
	st.mu.Lock()
	c := st.conn
	st.mu.Unlock()
	writeConn(c, data)
}

func writeConn(c *websocket.Conn, data []byte) {
	if c == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), writeWait)
	defer cancel()
	if err := c.Write(ctx, websocket.MessageText, data); err != nil {
		c.CloseNow()
	}
}

type room struct {
	id      string
	seats   [2]*seat
	created time.Time
	touched time.Time // aanmaak of laatste vertrek; stil telt alleen als er niemand in zit
	joined  [2]bool   // per stoeltje: ooit verbonden geweest

	bericht atomic.Int64 // unix-nanoseconden van het laatste doorgestuurde bericht; pings tellen niet
}

func (r *room) hasGame() bool { return r.joined[0] && r.joined[1] }

// live verandert alleen onder s.mu, dus onder s.mu is dit exact
func (r *room) occupied() bool { return r.seats[0].live.Load() || r.seats[1].live.Load() }

func (r *room) lifetimes() (idle, maxAge time.Duration) {
	if r.hasGame() {
		return gameIdle, gameMaxAge
	}
	return roomIdle, roomMaxAge
}

type pendingPair struct {
	dirA    string // hash van de richting (ik, ander) van de eerste inzender
	expires time.Time

	// gezet zodra de tweede kant matcht; beide kanten halen daarna hun
	// eigen stoel idempotent op tot de TTL om is (een verloren antwoord of
	// een even weggeklikte iPad strandt zo niemand)
	roomID string
	seatA  string // stoel voor dirA (de host, eerste inzender)
	seatB  string // stoel voor de andere richting (de gast)
}

func newSeat() *seat { return &seat{token: newToken()} }

// de reden dat er geen kamer kwam
type kamerWeigering int

const (
	kamerGemaakt kamerWeigering = iota
	kamerTabelVol
	kamerAdresVol
)

func (s *server) newRoomLocked(adres string) (*room, kamerWeigering) {
	s.sweepRoomsLocked()
	now := s.cfg.now()
	if !s.adressen.past(quotaKamers, adres, now) {
		s.m.quota.plus("rooms")
		return nil, kamerAdresVol
	}
	if len(s.rooms) >= s.cfg.maxRooms && !s.evictRoomLocked() {
		return nil, kamerTabelVol
	}
	s.adressen.tel(quotaKamers, adres, now)
	r := &room{id: newToken(), seats: [2]*seat{newSeat(), newSeat()}, created: now, touched: now}
	r.bericht.Store(now.UnixNano())
	s.rooms[r.id] = r
	return r, kamerGemaakt
}

// verwijderKamerLocked haalt een kamer uit de tabel en sluit zijn verbindingen:
// zonder kamer zou de relay anders blijven doorsturen. De stoelen laten hun
// verbinding synchroon los, zodat er na de verwijdering geen bericht meer
// aankomt; het sluiten zelf wacht op de handdruk en loopt dus apart.
func (s *server) verwijderKamerLocked(r *room) {
	delete(s.rooms, r.id)
	for _, st := range r.seats {
		st.mu.Lock()
		c := st.conn
		st.conn = nil
		st.live.Store(false)
		st.mu.Unlock()
		if c != nil {
			go c.Close(websocket.StatusPolicyViolation, "onbekend")
		}
	}
}

// een kamer met iemand erin waarin twaalf uur geen bericht doorging en niemand
// verbond, is voorbij; zonder iemand erin telt de stilte vanaf het vertrek
func (r *room) stil(now time.Time) bool {
	return r.occupied() && now.Sub(time.Unix(0, r.bericht.Load())) >= kamerStilMax
}

// evictRoomLocked maakt plaats in een volle tabel. Weigeren zou bij kamers
// met een potje een halve dag geen nieuw potje betekenen, voor iedereen. Een
// kamer waar iemand in zit wijkt nooit; wie zijn kamer zo kwijt is, krijgt
// bij terugkomen hetzelfde antwoord als bij een verlopen kamer.
func (s *server) evictRoomLocked() bool {
	now := s.cfg.now()
	var weg *room
	for _, r := range s.rooms {
		if r.occupied() || now.Sub(r.created) < evictMinAge {
			continue
		}
		if weg == nil || wijktEerder(r, weg) {
			weg = r
		}
	}
	if weg == nil {
		return false
	}
	s.verwijderKamerLocked(weg)
	s.m.plaats.plus("rooms")
	return true
}

// kamerTabelTeKlein: kunnen er in evictMinAge zoveel kamers bijkomen dat
// de tabel vol verse kamers staat? Dan geeft een vloed iedereen 429. Twee
// paden maken kamers, elk op volle snelheid: POST /v1/room, en de
// speelcode die een paar afmaakt (de eerste helften kunnen al klaarliggen).
func kamerTabelTeKlein(delay time.Duration, slots, maxRooms int) bool {
	if delay <= 0 {
		return true
	}
	return 2*hoogstensInVenster(evictMinAge, delay, slots) >= maxRooms
}

// een kamer zonder potje (die leeft toch maar een kwartier) voor een
// gepauzeerd potje, en daarbinnen de langst stille
func wijktEerder(a, b *room) bool {
	if a.hasGame() != b.hasGame() {
		return !a.hasGame()
	}
	return a.touched.Before(b.touched)
}

func (s *server) sweepRoomsLocked() {
	now := s.cfg.now()
	for _, r := range s.rooms {
		idle, maxAge := r.lifetimes()
		// harde bovengrens ongeacht activiteit: anders houdt een
		// opengehouden socket zijn kamer voor eeuwig bezet en is de
		// kamer-cap uit te putten
		if now.Sub(r.created) >= maxAge || r.stil(now) {
			s.verwijderKamerLocked(r)
			continue
		}
		if now.Sub(r.touched) < idle {
			continue
		}
		if !r.occupied() {
			s.verwijderKamerLocked(r)
		}
	}
	for k, p := range s.pending {
		if !now.Before(p.expires) {
			delete(s.pending, k)
		}
	}
}

/* ---------- kamer maken (QR-route, endpoint 4) ---------- */

func (s *server) handleRoomCreate(w http.ResponseWriter, r *http.Request) {
	if !s.acquire(w, s.roomC) {
		return
	}
	defer func() { <-s.roomC }()
	time.Sleep(s.cfg.redeemDelay)
	s.mu.Lock()
	rm, weigering := s.newRoomLocked(clientAdres(r))
	s.mu.Unlock()
	if weigering != kamerGemaakt {
		if weigering == kamerTabelVol {
			s.m.vol.plus("rooms")
		}
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return
	}
	writeJSON(w, map[string]string{
		"room":  rm.id,
		"seat":  rm.seats[0].token,
		"guest": rm.seats[1].token,
	})
}

/* ---------- wederzijdse woordcodes (endpoint 4, afstandsroute) ---------- */

// handlePair: {mine, theirs} zijn hashes van de eigen en de overgetypte
// woordcode. Herhaald insturen van hetzelfde paar is pollen. Antwoorden:
// 200 met kamer en stoel bij een match, 204 zolang de ander er nog niet
// is. Meer smaken zijn er niet, dus er valt ook niets af te lezen.
func (s *server) handlePair(w http.ResponseWriter, r *http.Request) {
	var in struct{ Mine, Theirs string }
	if !readJSON(w, r, 4096, &in) {
		return
	}
	if !idRe.MatchString(in.Mine) || !idRe.MatchString(in.Theirs) || in.Mine == in.Theirs {
		http.Error(w, "ongeldig verzoek", http.StatusBadRequest)
		return
	}
	if !s.acquire(w, s.pairC) {
		return
	}
	defer func() { <-s.pairC }()
	time.Sleep(s.cfg.redeemDelay)

	// dezelfde sleutel voor beide richtingen, plus de richting apart:
	// zo matcht alleen wederzijds aanwijzen
	lo, hi := in.Mine, in.Theirs
	if lo > hi {
		lo, hi = hi, lo
	}
	key := lo + "|" + hi
	dir := in.Mine

	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepRoomsLocked()
	now := s.cfg.now()
	p, bestaat := s.pending[key]

	switch {
	case !bestaat:
		// de tabel is een cache, geen grootboek: bij vol gooien we de
		// oudste eruit in plaats van elke nieuwe koppeling te weigeren.
		// Een legitiem paar matcht binnen een pollcyclus en wordt anders
		// gewoon opnieuw ingestuurd; een spuiter kan zo het koppelen niet
		// vijf minuten platleggen.
		if !s.adressen.past(quotaHalven, clientAdres(r), now) {
			s.m.quota.plus("halves")
			http.Error(w, "te druk", http.StatusTooManyRequests)
			return
		}
		s.adressen.tel(quotaHalven, clientAdres(r), now)
		if len(s.pending) >= s.cfg.maxPending {
			s.evictOldestPendingLocked()
		}
		s.pending[key] = &pendingPair{dirA: dir, expires: now.Add(pairTTL)}
		w.WriteHeader(http.StatusNoContent)

	case p.roomID != "":
		// de match is er al; elke kant haalt idempotent zijn eigen stoel
		// op, de hele TTL lang. dir is per constructie of dirA of de
		// complementaire richting.
		if dir == p.dirA {
			writeJSON(w, map[string]any{"room": p.roomID, "seat": p.seatA, "host": true})
		} else {
			writeJSON(w, map[string]any{"room": p.roomID, "seat": p.seatB, "host": false})
		}

	case p.dirA == dir:
		// zelfde kant polt opnieuw; TTL loopt gewoon door
		w.WriteHeader(http.StatusNoContent)

	default:
		// complementaire richting: wederzijds aangewezen, kamer maken.
		// Beide stoelen blijven in de entry staan zodat een verloren
		// antwoord idempotent opnieuw op te halen is.
		rm, weigering := s.newRoomLocked(clientAdres(r))
		if weigering != kamerGemaakt {
			if weigering == kamerTabelVol {
				s.m.vol.plus("rooms")
			}
			http.Error(w, "te druk", http.StatusTooManyRequests)
			return
		}
		p.roomID = rm.id
		p.seatA = rm.seats[0].token
		p.seatB = rm.seats[1].token
		p.expires = now.Add(pairTTL) // vanaf de match nog een volle TTL om op te halen
		writeJSON(w, map[string]any{"room": rm.id, "seat": p.seatB, "host": false})
	}
}

func (s *server) evictOldestPendingLocked() {
	var oudsteKey string
	var oudste time.Time
	for k, p := range s.pending {
		if oudsteKey == "" || p.expires.Before(oudste) {
			oudsteKey, oudste = k, p.expires
		}
	}
	if oudsteKey != "" {
		delete(s.pending, oudsteKey)
		s.m.plaats.plus("pending")
	}
}

/* ---------- de relay (endpoint 5) ---------- */

// handleRoomWS: na de upgrade stuurt de client als eerste bericht
// {"room": ..., "seat": ...}; een geldig stoeltoken is de toegang. Daarna
// gaan tekstberichten ongelezen naar het andere stoeltje. Opnieuw
// verbinden met hetzelfde token neemt het stoeltje over (hersync doet de
// client zelf, via FEN). Het andere stoeltje hoort komen en gaan via
// {"t":"peer","aan":bool}.
func (s *server) handleRoomWS(w http.ResponseWriter, r *http.Request) {
	// globale bovengrens op gelijktijdige verbindingen: het enige
	// onge-authenticeerde pad zonder semafoor mag geen goroutine- en
	// fd-lek worden
	if int(s.wsActive.Add(1)) > s.cfg.maxWs {
		s.wsActive.Add(-1)
		s.m.vol.plus("websockets")
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return
	}
	defer s.wsActive.Add(-1)

	los, ok := s.adressen.verbind(clientAdres(r))
	if !ok {
		s.m.quota.plus("websockets")
		http.Error(w, "te druk", http.StatusTooManyRequests)
		return
	}
	defer los()

	// De origin is al in ServeHTTP gecontroleerd. De eigen controle van de
	// bibliotheek staat uit: die laat ook een origin met de host van de server
	// zelf toe.
	c, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true})
	if err != nil {
		return
	}
	if !s.wsAan(c) {
		c.Close(websocket.StatusServiceRestart, "herstart")
		return
	}
	defer s.wsUit(c)
	c.SetReadLimit(maxWsBytes)
	ctx := r.Context()

	jctx, cancel := context.WithTimeout(ctx, joinTimeout)
	typ, data, err := c.Read(jctx)
	cancel()
	var join struct{ Room, Seat string }
	if err != nil || typ != websocket.MessageText || json.Unmarshal(data, &join) != nil {
		c.Close(websocket.StatusPolicyViolation, "eerst joinen")
		return
	}

	s.mu.Lock()
	// verlopen is verlopen, ook als er sindsdien geen kamer bij kwam
	s.sweepRoomsLocked()
	rm := s.rooms[join.Room]
	var mine, peer *seat
	var old *websocket.Conn
	var peerLive bool
	if rm != nil {
		if rm.seats[0].token == join.Seat {
			mine, peer = rm.seats[0], rm.seats[1]
			rm.joined[0] = true
		} else if rm.seats[1].token == join.Seat {
			mine, peer = rm.seats[1], rm.seats[0]
			rm.joined[1] = true
		}
	}
	if mine != nil {
		// stoel innemen onder s.mu: anders telt de kamer even als leeg en
		// kan hij precies dan plaats moeten maken. Een oude verbinding (tab
		// kwijt, wifi weg) wordt vervangen door de nieuwe.
		mine.mu.Lock()
		old = mine.conn
		mine.conn = c
		mine.live.Store(true)
		mine.mu.Unlock()
		rm.bericht.Store(s.cfg.now().UnixNano())
		// onder s.mu gelezen, waar ook de ander zijn stoel inneemt: wie als tweede binnenkomt, ziet de eerste
		peerLive = peer.live.Load()
	}
	s.mu.Unlock()
	if mine == nil {
		// onbekende kamer en fout token zijn hetzelfde antwoord
		c.Close(websocket.StatusPolicyViolation, "onbekend")
		return
	}
	if old != nil {
		// zeg erbij waarom we sluiten. Zonder dat kan de oude kant niet
		// zien of zijn wifi hikte of dat een ander apparaat het stoeltje
		// overnam, en verbindt hij dus opnieuw - waarmee hij de nieuwe
		// eruit gooit, die weer terugkomt, eindeloos. Twee apparaten van
		// hetzelfde kind (dezelfde uitnodiging, allebei aangenomen) doen
		// dat zonder dit bericht om de paar honderd milliseconden.
		writeConn(old, []byte(`{"t":"stoel"}`))
		old.CloseNow()
	}
	// eerst het eigen welkom, dan pas de peer porren: anders kan een
	// relay-bericht of het hallo-antwoord van de peer vóór het welkom
	// binnenkomen, en juist het welkom triggert de hersync bij herverbinden.
	// Het welkom zegt of de ander er nu is: wie opnieuw verbindt, hoort anders
	// nooit dat de ander intussen wegging.
	mine.write([]byte(`{"t":"welkom","peer":` + strconv.FormatBool(peerLive) + `}`))
	peer.write([]byte(`{"t":"peer","aan":true}`))

	// keepalive: ping de peer periodiek zodat een half-open verbinding
	// (kind loopt uit wifi-bereik) binnen seconden opvalt in plaats van
	// pas als TCP het opgeeft. Nadenken tijdens een potje is prima: pongs
	// worden automatisch beantwoord, alleen een dode lijn faalt de ping.
	stopPing := make(chan struct{})
	go func() {
		t := time.NewTicker(pingEvery)
		defer t.Stop()
		for {
			select {
			case <-stopPing:
				return
			case <-t.C:
				pctx, cancel := context.WithTimeout(context.Background(), pingWait)
				err := c.Ping(pctx)
				cancel()
				if err != nil {
					c.CloseNow()
					return
				}
			}
		}
	}()

	for {
		typ, data, err := c.Read(ctx)
		if err != nil {
			break
		}
		if typ != websocket.MessageText {
			continue
		}
		if serverBericht(data) {
			continue
		}
		rm.bericht.Store(s.cfg.now().UnixNano())
		peer.write(data)
	}
	close(stopPing)

	// alleen opruimen als het stoeltje nog van deze verbinding is; een
	// verbinding die al vervangen is, raakt niets meer aan
	s.mu.Lock()
	mine.mu.Lock()
	nog := mine.conn == c
	if nog {
		mine.conn = nil
		mine.live.Store(false)
		// de stille tijd telt vanaf het vertrek, niet vanaf de laatste zet:
		// een kind dat lang nadenkt en dan de app sluit, verliest die tijd niet
		rm.touched = s.cfg.now()
	}
	mine.mu.Unlock()
	s.mu.Unlock()
	if nog {
		peer.write([]byte(`{"t":"peer","aan":false}`))
	}
	c.CloseNow()
}

// veegKamers ruimt kamers ook op als geen verzoek dat doet, zodat een kamer
// aan het eind van zijn leven zijn verbindingen sluit
func (s *server) veegKamers(ctx context.Context, elke time.Duration) {
	t := time.NewTicker(elke)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			s.mu.Lock()
			s.sweepRoomsLocked()
			s.mu.Unlock()
		}
	}
}

// serverBericht zegt of een bericht van een stoeltje doet alsof het van de
// server komt. De app leest berichten van de server en van de ander in één
// switch, dus de relay laat de soorten van de server niet door.
func serverBericht(data []byte) bool {
	// Zoals JSON.parse in de app: de exacte sleutel t, de laatste wint, en
	// een andere sleutel of waarde verandert niets.
	var velden map[string]json.RawMessage
	if json.Unmarshal(data, &velden) != nil {
		return false
	}
	var t string
	if json.Unmarshal(velden["t"], &t) != nil {
		return false
	}
	return t == "stoel" || t == "welkom" || t == "peer"
}
