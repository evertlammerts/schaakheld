package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
)

const fixtuurV1 = "testdata/overdracht-v1.json"

// na het schrijven van de fixture en voor elk moment waarop iets in de fixture verloopt
var fixtuurKlok = time.Date(2026, 12, 29, 12, 0, 30, 0, time.UTC)

var leesFout = meetSleutel("schaakheld_storage_errors_total", "op", "handover-read")

func metOverdracht(pad string, klok func() time.Time, meer ...func(*config)) func(*config) {
	return func(c *config) {
		c.overdracht = pad
		if klok != nil {
			c.now = klok
		}
		for _, m := range meer {
			m(c)
		}
	}
}

func luister(t *testing.T) net.Listener {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	return l
}

// een server die luistert zoals main hem laat luisteren; stop is wat SIGTERM doet
type draaiend struct {
	url   string
	stop  context.CancelFunc
	klaar chan struct{}
	fout  error
}

func draai(t *testing.T, s *server, app, metrics net.Listener) *draaiend {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	d := &draaiend{url: "http://" + app.Addr().String(), stop: cancel, klaar: make(chan struct{})}
	go func() {
		d.fout = s.serve(ctx, app, metrics)
		close(d.klaar)
	}()
	t.Cleanup(func() {
		cancel()
		select {
		case <-d.klaar:
		case <-time.After(15 * time.Second):
		}
		app.Close()
		if metrics != nil {
			metrics.Close()
		}
	})
	select {
	case <-d.klaar:
		t.Fatalf("serve kwam terug zonder stop: %v", d.fout)
	case <-time.After(100 * time.Millisecond):
	}
	return d
}

func (d *draaiend) stopEnWacht(t *testing.T) error {
	t.Helper()
	d.stop()
	select {
	case <-d.klaar:
		return d.fout
	case <-time.After(15 * time.Second):
		t.Fatalf("de server stopte niet binnen 15 seconden")
		return nil
	}
}

func eersteServer(t *testing.T, meer ...func(*config)) (*server, *draaiend, string, *fakeClock) {
	t.Helper()
	pad := filepath.Join(t.TempDir(), "overdracht.json")
	s, clk := newTestServer(t, metOverdracht(pad, nil, meer...))
	return s, draai(t, s, luister(t), nil), pad, clk
}

func herstart(t *testing.T, d *draaiend, pad string, clk *fakeClock) (*server, *draaiend) {
	t.Helper()
	if err := d.stopEnWacht(t); err != nil {
		t.Fatalf("de stop gaf %v, wil nil", err)
	}
	s, _ := newTestServer(t, metOverdracht(pad, clk.now))
	return s, draai(t, s, luister(t), nil)
}

// een eigen verbinding per verzoek: een verbinding uit een pool kan nog van de vorige server zijn
var losseVerbinding = &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}

func vraag(base, method, pad string, body any) (int, string, error) {
	var r io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return 0, "", err
		}
		r = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, base+pad, r)
	if err != nil {
		return 0, "", err
	}
	resp, err := losseVerbinding.Do(req)
	if err != nil {
		return 0, "", err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b), err
}

func vraagAan(t *testing.T, base, method, pad string, body any) (int, string) {
	t.Helper()
	code, tekst, err := vraag(base, method, pad, body)
	if err != nil {
		t.Fatalf("%s %s: %v", method, pad, err)
	}
	return code, tekst
}

func wsAan(t *testing.T, ctx context.Context, base, room, seat string) (*websocket.Conn, string) {
	t.Helper()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(base, "http")+"/v1/room/ws", nil)
	if err != nil {
		t.Fatalf("verbinden: %v", err)
	}
	if err := c.Write(ctx, websocket.MessageText, []byte(`{"room":"`+room+`","seat":"`+seat+`"}`)); err != nil {
		t.Fatalf("aanmelden: %v", err)
	}
	_, data, err := c.Read(ctx)
	if err != nil {
		t.Fatalf("het eerste bericht: %v", err)
	}
	return c, string(data)
}

type sluitBericht struct {
	code  websocket.StatusCode
	reden string
	fout  error
}

// blijft lezen zoals de app, zodat het sluiten van de server een antwoord krijgt
func leesTotDicht(ctx context.Context, c *websocket.Conn) <-chan sluitBericht {
	uit := make(chan sluitBericht, 1)
	go func() {
		for {
			_, _, err := c.Read(ctx)
			if err == nil {
				continue
			}
			var ce websocket.CloseError
			if errors.As(err, &ce) {
				uit <- sluitBericht{code: ce.Code, reden: ce.Reason}
			} else {
				uit <- sluitBericht{fout: err}
			}
			return
		}
	}()
	return uit
}

type tafels struct{ koppelcodes, kamers, paren, uitnodigingen []string }

func tijdTekst(t time.Time) string { return t.UTC().Format(time.RFC3339Nano) }

func kamerRegel(id, stoel0, stoel1 string, gemaakt, verlaten time.Time, verbonden [2]bool) string {
	return fmt.Sprintf("%s %s %s %s %s %v %v", id, stoel0, stoel1, tijdTekst(gemaakt), tijdTekst(verlaten), verbonden[0], verbonden[1])
}

func paarRegel(sleutel, richting string, tot time.Time, kamer, stoelA, stoelB string) string {
	return fmt.Sprintf("%s %s %s %q %q %q", sleutel, richting, tijdTekst(tot), kamer, stoelA, stoelB)
}

func (tf tafels) gesorteerd() tafels {
	for _, l := range [][]string{tf.koppelcodes, tf.kamers, tf.paren, tf.uitnodigingen} {
		sort.Strings(l)
	}
	return tf
}

// de vier tabellen zoals ze in het geheugen staan, zonder op te ruimen
func tafelsVan(s *server) tafels {
	s.mu.Lock()
	defer s.mu.Unlock()
	var tf tafels
	for c, e := range s.links {
		tf.koppelcodes = append(tf.koppelcodes, c+" "+e.payload+" "+tijdTekst(e.expires))
	}
	for id, r := range s.rooms {
		regel := kamerRegel(r.id, r.seats[0].token, r.seats[1].token, r.created, r.touched, r.joined)
		if id != r.id {
			regel = "onder " + id + ": " + regel
		}
		tf.kamers = append(tf.kamers, regel)
	}
	for k, p := range s.pending {
		tf.paren = append(tf.paren, paarRegel(k, p.dirA, p.expires, p.roomID, p.seatA, p.seatB))
	}
	for b, e := range s.buses {
		tf.uitnodigingen = append(tf.uitnodigingen, b+" "+e.blob+" "+tijdTekst(e.expires))
	}
	return tf.gesorteerd()
}

func tafelsUit(o overdrachtV1) tafels {
	var tf tafels
	for _, k := range o.Koppelcodes {
		tf.koppelcodes = append(tf.koppelcodes, k.Code+" "+k.Inhoud+" "+tijdTekst(k.Tot))
	}
	for _, k := range o.Kamers {
		tf.kamers = append(tf.kamers, kamerRegel(k.ID, k.Stoelen[0], k.Stoelen[1], k.Gemaakt, k.Verlaten, [2]bool(k.Verbonden)))
	}
	for _, p := range o.Paren {
		tf.paren = append(tf.paren, paarRegel(p.Sleutel, p.Richting, p.Tot, p.Kamer, p.StoelA, p.StoelB))
	}
	for _, u := range o.Uitnodigingen {
		tf.uitnodigingen = append(tf.uitnodigingen, u.Adres+" "+u.Inhoud+" "+tijdTekst(u.Tot))
	}
	return tf.gesorteerd()
}

func zelfdeTafels(t *testing.T, wat string, got, want tafels) {
	t.Helper()
	for _, l := range []struct {
		naam      string
		got, want []string
	}{
		{"koppelcodes", got.koppelcodes, want.koppelcodes},
		{"kamers", got.kamers, want.kamers},
		{"paren", got.paren, want.paren},
		{"uitnodigingen", got.uitnodigingen, want.uitnodigingen},
	} {
		if g, w := strings.Join(l.got, "\n"), strings.Join(l.want, "\n"); g != w {
			t.Errorf("%s, %s:\n%s\nwil:\n%s", wat, l.naam, g, w)
		}
	}
}

// het bestand zoals versie 1 het beschrijft: één object, geen veld dat de versie niet kent
func leesOverdrachtV1(t *testing.T, data []byte) overdrachtV1 {
	t.Helper()
	var o overdrachtV1
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if !json.Valid(data) || dec.Decode(&o) != nil {
		t.Fatalf("geen overdracht van versie 1: %s", data)
	}
	return o
}

var fixtuurTafels = tafels{
	koppelcodes: []string{"aap-noot-mies-wim Q2lwaGVydGV4dC12YW4tZGUtY3JlZGVudGlhbHM 2026-12-29T12:09:58.123456789Z"},
	kamers: []string{
		"Bv8nC3xZ6mQw1eRt4yUi7o Pk2jH5gF8dSa0lZx3cVb6n Mq9wE2rT5yUi8oPa1sDf4g 2026-12-29T11:59:40.75Z 2026-12-29T11:59:45.000000001Z true false",
		"q7Wm2kRtX0bN9vLc4pHs8A Hn3kP0qZ8wXr5tYb2mVc1Q Lr6sT9uB4eWq7nMz0aJd3g 2026-12-29T10:15:02.5Z 2026-12-29T12:00:00Z true true",
	},
	paren: []string{
		`Aq1sWd2eFr3gTh4yJu5kLo|Zx9cVb8nMm7lKj6hGf5dSa Aq1sWd2eFr3gTh4yJu5kLo 2026-12-29T12:03:12.000123Z "" "" ""`,
		`Gk4tWq9zLm2xVb7nRc5yHs|Tz6wQe3rYu9iOp2aSd5fGh Tz6wQe3rYu9iOp2aSd5fGh 2026-12-29T12:04:40.75Z "Bv8nC3xZ6mQw1eRt4yUi7o" "Pk2jH5gF8dSa0lZx3cVb6n" "Mq9wE2rT5yUi8oPa1sDf4g"`,
	},
	uitnodigingen: []string{"95bb5b51dd8b0878b6148d102c09bc8914c61ce54250f83a10e41f0176e534ab AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8 2026-12-29T12:08:31.5Z"},
}

// een kopie van de fixture, eventueel aangepast: de server haalt het bestand weg dat hij las
func fixtuurOp(t *testing.T, pad string, pas func(m map[string]any)) {
	t.Helper()
	data, err := os.ReadFile(fixtuurV1)
	if err != nil {
		t.Fatal(err)
	}
	if pas != nil {
		var m map[string]any
		if err := json.Unmarshal(data, &m); err != nil {
			t.Fatal(err)
		}
		pas(m)
		if data, err = json.Marshal(m); err != nil {
			t.Fatal(err)
		}
	}
	schrijfBestand(t, pad, string(data))
}

func lijstIn(m map[string]any, naam string) []any { l, _ := m[naam].([]any); return l }

func eersteIn(m map[string]any, naam string) map[string]any {
	e, _ := lijstIn(m, naam)[0].(map[string]any)
	return e
}

func startOp(t *testing.T, pad string, meer ...func(*config)) (*server, *fakeClock) {
	t.Helper()
	klok := &fakeClock{t: fixtuurKlok}
	s, _ := newTestServer(t, metOverdracht(pad, klok.now, meer...))
	return s, klok
}

type logBoek struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *logBoek) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *logBoek) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

func vangLog(t *testing.T) *logBoek {
	t.Helper()
	l := &logBoek{}
	log.SetOutput(l)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return l
}

// zoals systemd een socket houdt: de test houdt een eigen descriptor, elke server krijgt een listener daaruit
func socketBestand(t *testing.T) (*os.File, string) {
	t.Helper()
	l := luister(t)
	f, err := l.(*net.TCPListener).File()
	if err != nil {
		t.Fatal(err)
	}
	adres := l.Addr().String()
	l.Close()
	t.Cleanup(func() { f.Close() })
	return f, adres
}

func uitBestand(t *testing.T, f *os.File) net.Listener {
	t.Helper()
	l, err := net.FileListener(f)
	if err != nil {
		t.Fatal(err)
	}
	return l
}

func isTimeout(err error) bool {
	var ne net.Error
	return errors.As(err, &ne) && ne.Timeout()
}

// een verzoek tussen twee servers in: de kernel neemt de verbinding aan, en er antwoordt nog niemand
func inDeStilte(t *testing.T, adres, verzoek string) net.Conn {
	t.Helper()
	c, err := net.DialTimeout("tcp", adres, 2*time.Second)
	if err != nil {
		t.Fatalf("verbinden tussen de servers in: %v", err)
	}
	t.Cleanup(func() { c.Close() })
	if _, err := io.WriteString(c, verzoek); err != nil {
		t.Fatalf("het verzoek tussen de servers in: %v", err)
	}
	c.SetReadDeadline(time.Now().Add(200 * time.Millisecond))
	if n, err := c.Read(make([]byte, 1)); n > 0 || !isTimeout(err) {
		t.Fatalf("tussen de servers in kwam er antwoord: %d bytes, %v", n, err)
	}
	c.SetReadDeadline(time.Now().Add(10 * time.Second))
	return c
}

func antwoordOp(t *testing.T, c net.Conn) (int, string) {
	t.Helper()
	resp, err := http.ReadResponse(bufio.NewReader(c), nil)
	if err != nil {
		t.Fatalf("geen antwoord: %v", err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func wachtTot(t *testing.T, wat string, klaar func() bool) {
	t.Helper()
	for i := 0; i < 400; i++ {
		if klaar() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("%s gebeurde niet", wat)
}

func TestRestartQueuesNewConnections(t *testing.T) {
	t.Run("de sockets van systemd blijven open en de volgende server antwoordt", func(t *testing.T) {
		pad := filepath.Join(t.TempDir(), "overdracht.json")
		appSocket, appAdres := socketBestand(t)
		metricsSocket, metricsAdres := socketBestand(t)
		s1, clk := newTestServer(t, metOverdracht(pad, nil, func(c *config) { c.redeemDelay = 300 * time.Millisecond }))
		d1 := draai(t, s1, uitBestand(t, appSocket), uitBestand(t, metricsSocket))

		bezig := make(chan int, 1)
		go func() {
			code, _, _ := vraag(d1.url, "POST", "/v1/link", map[string]string{"code": "aap-noot-mies-wim", "payload": "geheime-credentials"})
			bezig <- code
		}()
		wachtTot(t, "het verzoek bereikte de server", func() bool { return len(s1.linkC) == 1 })
		d1.stop()
		select {
		case code := <-bezig:
			if code != 204 {
				t.Errorf("het verzoek dat liep toen de stop begon: %d, wil 204 van de eerste server", code)
			}
		case <-time.After(10 * time.Second):
			t.Fatalf("het verzoek dat liep toen de stop begon, kreeg geen antwoord")
		}
		if err := d1.stopEnWacht(t); err != nil {
			t.Errorf("de eerste server stopte met %v, wil nil", err)
		}

		app := inDeStilte(t, appAdres, "GET /healthz HTTP/1.1\r\nHost: schaakheld\r\nConnection: close\r\n\r\n")
		met := inDeStilte(t, metricsAdres, "GET /metrics HTTP/1.1\r\nHost: schaakheld\r\nConnection: close\r\n\r\n")

		s2, _ := newTestServer(t, metOverdracht(pad, clk.now))
		d2 := draai(t, s2, uitBestand(t, appSocket), uitBestand(t, metricsSocket))
		if code, tekst := antwoordOp(t, app); code != 200 || tekst != "ok\n" {
			t.Errorf("het verzoek uit de stilte: %d %q, wil 200 ok", code, tekst)
		}
		scrape(t, s2).wil(t, meetSleutel("schaakheld_requests_total", "route", "GET /healthz", "code", "200"), 1)
		code, tekst := antwoordOp(t, met)
		if code != 200 || !strings.Contains(tekst, "# TYPE schaakheld_build_info gauge") {
			t.Errorf("de metrics uit de stilte: %d, wil 200 met de families", code)
		}
		if strings.Contains(tekst, `route="POST /v1/link",code="204"`) {
			t.Errorf("de metrics uit de stilte komen van de eerste server")
		}
		if code, tekst := vraagAan(t, d2.url, "POST", "/v1/link/redeem", map[string]string{"code": "aap-noot-mies-wim"}); code != 200 ||
			!strings.Contains(tekst, "geheime-credentials") {
			t.Errorf("de koppelcode van het verzoek dat bij de stop liep: %d %q, wil 200 met de credentials", code, tekst)
		}
		if err := d2.stopEnWacht(t); err != nil {
			t.Errorf("de tweede server stopte met %v, wil nil", err)
		}
	})

	t.Run("zonder systemd luistert de server zelf, en tijdens en na de stop neemt niemand een verbinding aan", func(t *testing.T) {
		s, _ := newTestServer(t, metOverdracht(filepath.Join(t.TempDir(), "overdracht.json"), nil,
			func(c *config) { c.redeemDelay = 300 * time.Millisecond }))
		l := luister(t)
		adres := l.Addr().String()
		d := draai(t, s, l, nil)
		geweigerd := func() bool {
			c, err := net.DialTimeout("tcp", adres, time.Second)
			if err == nil {
				c.Close()
			}
			return err != nil
		}
		bezig := make(chan int, 1)
		go func() {
			code, _, _ := vraag(d.url, "POST", "/v1/link", map[string]string{"code": "aap-noot-mies-wim", "payload": "geheime-credentials"})
			bezig <- code
		}()
		wachtTot(t, "het verzoek bereikte de server", func() bool { return len(s.linkC) == 1 })
		d.stop()
		wachtTot(t, "de server weigerde een nieuwe verbinding", geweigerd)
		select {
		case <-d.klaar:
			t.Errorf("de server was al gestopt toen hij weigerde; wil weigeren terwijl het lopende verzoek nog wacht")
		default:
		}
		if code := <-bezig; code != 204 {
			t.Errorf("het verzoek dat liep toen de stop begon: %d, wil 204", code)
		}
		if err := d.stopEnWacht(t); err != nil {
			t.Errorf("de stop gaf %v, wil nil", err)
		}
		if !geweigerd() {
			t.Errorf("na de stop nam iemand een verbinding aan")
		}
	})
}

func TestStopClosesRoomsWith1012(t *testing.T) {
	s, d, _, _ := eersteServer(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	r1, host1, gast1 := nieuweKamer(s)
	r2, host2, _ := nieuweKamer(s)
	var dicht []<-chan sluitBericht
	for _, st := range [][2]string{{r1, host1}, {r1, gast1}, {r2, host2}} {
		c, eerste := wsAan(t, ctx, d.url, st[0], st[1])
		defer c.CloseNow()
		if !strings.Contains(eerste, `"t":"welkom"`) {
			t.Fatalf("testopzet: het eerste bericht is %q, wil het welkom", eerste)
		}
		dicht = append(dicht, leesTotDicht(ctx, c))
	}

	if err := d.stopEnWacht(t); err != nil {
		t.Errorf("de stop gaf %v, wil nil", err)
	}
	s.mu.Lock()
	for id, r := range s.rooms {
		for i, st := range r.seats {
			if st.live.Load() {
				t.Errorf("kamer %s, stoel %d: nog verbonden toen serve terugkwam", id, i)
			}
		}
	}
	s.mu.Unlock()
	for i, ch := range dicht {
		select {
		case b := <-ch:
			if b.fout != nil || b.code != websocket.StatusServiceRestart || b.reden != "herstart" {
				t.Errorf("verbinding %d: %v %q %v, wil 1012 herstart", i, b.code, b.reden, b.fout)
			}
		case <-ctx.Done():
			t.Fatalf("verbinding %d ging niet dicht", i)
		}
	}
}

func TestStopWritesHandover(t *testing.T) {
	s, d, pad, clk := eersteServer(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	clk.advance(123456789 * time.Nanosecond)
	t0 := clk.now()
	stop := t0.Add(13 * time.Hour)
	naar := func(moment time.Time) { clk.advance(moment.Sub(clk.now())) }

	inGebruik, host, gast := nieuweKamer(s)
	var dicht []<-chan sluitBericht
	for _, st := range []string{host, gast} {
		c, _ := wsAan(t, ctx, d.url, inGebruik, st)
		defer c.CloseNow()
		dicht = append(dicht, leesTotDicht(ctx, c))
	}
	// een potje dat precies bij de stop twaalf uur stil is
	stil, stilHost, stilGast := nieuweKamer(s)
	var stilC []*websocket.Conn
	for _, st := range []string{stilHost, stilGast} {
		c, _ := wsAan(t, ctx, d.url, stil, st)
		stilC = append(stilC, c)
	}
	clk.advance(time.Hour)
	vertrek(t, s, stil, stilHost, stilC[0])
	vertrek(t, s, stil, stilGast, stilC[1])
	naar(stop.Add(-15 * time.Minute))
	wakker(s, inGebruik)
	nieuweKamer(s)
	naar(stop.Add(-10 * time.Minute))
	linkPost(t, s, "kort-code-een")
	busPost(t, s, busID(bewijsB), bewijsB, "kort")
	naar(stop.Add(-5 * time.Minute))
	if c := do(t, s, "POST", "/v1/link", "", jsonBody(t, map[string]string{"code": "aap-noot-mies-wim", "payload": "geheime-credentials"})).Code; c != 204 {
		t.Fatalf("testopzet: koppelcode %d", c)
	}
	if c := busPost(t, s, busID(bewijsA), bewijsA, "uitnodiging"); c != 204 {
		t.Fatalf("testopzet: uitnodiging %d", c)
	}
	pairDo(t, s, codeX, codeY)
	naar(stop.Add(-2 * time.Minute))
	pairDo(t, s, codeA, codeB)
	const mijn, hun = "matchEen01234567", "matchTwee0123456"
	pairDo(t, s, mijn, hun)
	var b, a struct{ Room, Seat string }
	json.Unmarshal(pairDo(t, s, hun, mijn).Body.Bytes(), &b)
	json.Unmarshal(pairDo(t, s, mijn, hun).Body.Bytes(), &a)
	if a.Room == "" || a.Room != b.Room {
		t.Fatalf("testopzet: de match %+v %+v", a, b)
	}
	naar(stop)

	// een oud bestand met een tweede naam: een rename laat dat staan, schrijven in het bestand zelf niet
	kopie := filepath.Join(filepath.Dir(pad), "kopie")
	schrijfBestand(t, pad, "oud")
	if err := os.Link(pad, kopie); err != nil {
		t.Fatal(err)
	}

	if err := d.stopEnWacht(t); err != nil {
		t.Errorf("de stop gaf %v, wil nil", err)
	}
	for _, ch := range dicht {
		<-ch
	}
	data, err := os.ReadFile(pad)
	if err != nil {
		t.Fatalf("geen overdracht: %v", err)
	}
	o := leesOverdrachtV1(t, data)
	if o.Versie != 1 || !o.Geschreven.Equal(stop) {
		t.Errorf("versie %d, geschreven %s; wil 1 en %s", o.Versie, tijdTekst(o.Geschreven), tijdTekst(stop))
	}
	zelfdeTafels(t, "de overdracht", tafelsUit(o), tafels{
		koppelcodes: []string{"aap-noot-mies-wim geheime-credentials " + tijdTekst(stop.Add(5*time.Minute))},
		kamers: tafels{kamers: []string{
			kamerRegel(inGebruik, host, gast, t0, stop, [2]bool{true, true}),
			kamerRegel(a.Room, a.Seat, b.Seat, stop.Add(-2*time.Minute), stop.Add(-2*time.Minute), [2]bool{}),
		}}.gesorteerd().kamers,
		paren: tafels{paren: []string{
			paarRegel(codeA+"|"+codeB, codeA, stop.Add(3*time.Minute), "", "", ""),
			paarRegel(mijn+"|"+hun, mijn, stop.Add(3*time.Minute), a.Room, a.Seat, b.Seat),
		}}.gesorteerd().paren,
		uitnodigingen: []string{busID(bewijsA) + " uitnodiging " + tijdTekst(stop.Add(5*time.Minute))},
	})
	if fi, err := os.Stat(pad); err != nil {
		t.Errorf("de overdracht na de stop: %v", err)
	} else if fi.Mode().Perm() != 0o600 {
		t.Errorf("de rechten van de overdracht: %v, wil 0600", fi.Mode().Perm())
	}
	if oud, _ := os.ReadFile(kopie); string(oud) != "oud" {
		t.Errorf("het oude bestand werd overschreven in plaats van vervangen door een rename")
	}
	namen, _ := os.ReadDir(filepath.Dir(pad))
	if len(namen) != 2 {
		var n []string
		for _, e := range namen {
			n = append(n, e.Name())
		}
		t.Errorf("in de map staan %v, wil alleen de overdracht en de kopie", n)
	}
}

func TestHandoverRoundTrip(t *testing.T) {
	t.Run("een koppelcode geeft dezelfde credentials, één keer", func(t *testing.T) {
		s1, d1, pad, clk := eersteServer(t)
		if c := do(t, s1, "POST", "/v1/link", "", jsonBody(t, map[string]string{"code": "aap-noot-mies-wim", "payload": "geheime-credentials"})).Code; c != 204 {
			t.Fatalf("testopzet: %d", c)
		}
		s2, _ := herstart(t, d1, pad, clk)
		w := do(t, s2, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{"code": "aap-noot-mies-wim"}))
		var uit struct{ Payload string }
		json.Unmarshal(w.Body.Bytes(), &uit)
		if w.Code != 200 || uit.Payload != "geheime-credentials" {
			t.Errorf("inwisselen na de herstart: %d %q, wil 200 met dezelfde credentials", w.Code, uit.Payload)
		}
		if c := do(t, s2, "POST", "/v1/link/redeem", "", jsonBody(t, map[string]string{"code": "aap-noot-mies-wim"})).Code; c != 404 {
			t.Errorf("een tweede keer inwisselen: %d, wil 404", c)
		}
	})

	t.Run("een uitnodiging geeft hetzelfde briefje", func(t *testing.T) {
		s1, d1, pad, clk := eersteServer(t)
		if c := busPost(t, s1, busID(bewijsA), bewijsA, "verzegeld-briefje"); c != 204 {
			t.Fatalf("testopzet: %d", c)
		}
		s2, _ := herstart(t, d1, pad, clk)
		if g := busCheck(t, s2, busID(bewijsA)); len(g) != 1 || g[busID(bewijsA)] != "verzegeld-briefje" {
			t.Errorf("na de herstart: %v, wil hetzelfde briefje", g)
		}
	})

	t.Run("een koppeling geeft dezelfde kamer en stoelen", func(t *testing.T) {
		s1, d1, pad, clk := eersteServer(t)
		type stoel struct {
			Room, Seat string
			Host       bool
		}
		haal := func(s *server, mijn, hun string) (int, stoel) {
			w := pairDo(t, s, mijn, hun)
			var st stoel
			json.Unmarshal(w.Body.Bytes(), &st)
			return w.Code, st
		}
		pairDo(t, s1, codeA, codeB)
		_, b := haal(s1, codeB, codeA)
		_, a := haal(s1, codeA, codeB)
		if c := pairDo(t, s1, codeX, codeY).Code; c != 204 || a.Room == "" || a.Room != b.Room {
			t.Fatalf("testopzet: %d %+v %+v", c, a, b)
		}
		s2, _ := herstart(t, d1, pad, clk)
		if c, a2 := haal(s2, codeA, codeB); c != 200 || a2 != a {
			t.Errorf("de eerste kant na de herstart: %d %+v, wil %+v", c, a2, a)
		}
		if c, b2 := haal(s2, codeB, codeA); c != 200 || b2 != b {
			t.Errorf("de tweede kant na de herstart: %d %+v, wil %+v", c, b2, b)
		}
		c, y := haal(s2, codeY, codeX)
		if c != 200 || y.Host || y.Room == "" {
			t.Errorf("de tweede helft na de herstart: %d %+v, wil een match met de helft van ervoor", c, y)
		}
		if c, x := haal(s2, codeX, codeY); c != 200 || !x.Host || x.Room != y.Room || x.Seat == y.Seat {
			t.Errorf("de eerste helft daarna: %d %+v, wil de host in dezelfde kamer", c, x)
		}
	})

	t.Run("een stoeltoken krijgt het welkom, niet onbekend", func(t *testing.T) {
		s1, d1, pad, clk := eersteServer(t)
		room, host, gast := nieuweKamer(s1)
		_, d2 := herstart(t, d1, pad, clk)
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		c1, eerste := wsAan(t, ctx, d2.url, room, host)
		defer c1.CloseNow()
		if eerste != `{"t":"welkom","peer":false}` {
			t.Errorf("de host na de herstart: %q, wil het welkom", eerste)
		}
		c2, eerste := wsAan(t, ctx, d2.url, room, gast)
		defer c2.CloseNow()
		if eerste != `{"t":"welkom","peer":true}` {
			t.Errorf("de gast na de herstart: %q, wil het welkom met de host erbij", eerste)
		}
	})

	t.Run("een kamer waar beide stoelen verbonden waren, heeft een potje: 12 uur stil en 48 uur oud", func(t *testing.T) {
		s1, d1, pad, clk := eersteServer(t)
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		begin := clk.now()
		var stilKamer, oudKamer, oudHost string
		for i := 0; i < 2; i++ {
			room, host, gast := nieuweKamer(s1)
			for _, st := range []string{host, gast} {
				c, _ := wsAan(t, ctx, d1.url, room, st)
				vertrek(t, s1, room, st, c)
			}
			if i == 0 {
				stilKamer = room
			} else {
				oudKamer, oudHost = room, host
			}
		}
		clk.advance(time.Hour)
		s2, d2 := herstart(t, d1, pad, clk)
		c, _ := wsAan(t, ctx, d2.url, oudKamer, oudHost)
		defer c.CloseNow()

		clk.advance(begin.Add(11*time.Hour + 50*time.Minute).Sub(clk.now()))
		veeg(t, s2)
		if !kamerBestaat(s2, stilKamer) {
			t.Errorf("11 uur 50 na het vertrek, waarvan 10 uur 50 na de herstart: de kamer met een potje hoort er nog te zijn")
		}
		clk.advance(20 * time.Minute)
		veeg(t, s2)
		if kamerBestaat(s2, stilKamer) {
			t.Errorf("12 uur 10 na het vertrek: de kamer hoort weg te zijn, ook al is de herstart pas 11 uur 10 geleden")
		}
		clk.advance(begin.Add(47*time.Hour + 50*time.Minute).Sub(clk.now()))
		wakker(s2, oudKamer)
		veeg(t, s2)
		if !kamerBestaat(s2, oudKamer) {
			t.Errorf("47 uur 50 na het maken, met de host erin: de kamer met een potje hoort er nog te zijn")
		}
		clk.advance(20 * time.Minute)
		veeg(t, s2)
		if kamerBestaat(s2, oudKamer) {
			t.Errorf("48 uur 10 na het maken: de kamer hoort weg te zijn, ook al is de herstart pas 47 uur 10 geleden")
		}
	})
}

func TestStartWithoutHandover(t *testing.T) {
	pad := filepath.Join(t.TempDir(), "overdracht.json")
	s, _ := newTestServer(t, metOverdracht(pad, nil))
	zelfdeTafels(t, "zonder overdracht", tafelsVan(s), tafels{})
	scrape(t, s).wil(t, leesFout, 0)
	if bestaat(pad) {
		t.Errorf("de start maakte een overdracht")
	}
}

func TestHandoverFileRemovedAfterRead(t *testing.T) {
	pad := filepath.Join(t.TempDir(), "overdracht.json")
	fixtuurOp(t, pad, nil)
	s, klok := startOp(t, pad)
	if bestaat(pad) {
		t.Errorf("de overdracht staat er nog na het lezen")
	}
	zelfdeTafels(t, "na het lezen", tafelsVan(s), fixtuurTafels)
	// zoals na een crash: de volgende start leest niets meer
	s2, _ := newTestServer(t, metOverdracht(pad, klok.now))
	zelfdeTafels(t, "de start daarna", tafelsVan(s2), tafels{})
}

func TestHandoverNotRemovedIsNotLoaded(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root haalt ook een bestand weg uit een map zonder schrijfrecht")
	}
	boek := vangLog(t)
	run := filepath.Join(t.TempDir(), "run")
	if err := os.Mkdir(run, 0o700); err != nil {
		t.Fatal(err)
	}
	pad := filepath.Join(run, "overdracht.json")
	fixtuurOp(t, pad, nil)
	if err := os.Chmod(run, 0o500); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(run, 0o700) })
	s, _ := startOp(t, pad)
	zelfdeTafels(t, "met een overdracht die niet weg kon", tafelsVan(s), tafels{})
	scrape(t, s).wil(t, leesFout, 1)
	if !bestaat(pad) {
		t.Errorf("testopzet: de overdracht is toch weggehaald")
	}
	if !strings.Contains(boek.String(), "niet geladen") {
		t.Errorf("de log zegt niet dat de overdracht niet geladen is: %q", boek.String())
	}
}

func TestHandoverDropsExpired(t *testing.T) {
	s1, d1, pad, clk := eersteServer(t)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	stop := clk.now().Add(47*time.Hour + 56*time.Minute)
	start := stop.Add(4 * time.Minute)
	naar := func(moment time.Time) { clk.advance(moment.Sub(clk.now())) }
	potje := func(blijft bool) string {
		room, host, gast := nieuweKamer(s1)
		for _, st := range []string{host, gast} {
			c, _ := wsAan(t, ctx, d1.url, room, st)
			if blijft {
				t.Cleanup(func() { c.CloseNow() })
				leesTotDicht(ctx, c)
			} else {
				vertrek(t, s1, room, st, c)
			}
		}
		return room
	}

	// bij de start 48 uur oud
	teOud := potje(true)
	naar(stop.Add(-11*time.Hour - 59*time.Minute))
	wakker(s1, teOud)
	teStil := potje(false)
	naar(stop.Add(-time.Hour))
	stilPotje := potje(false)
	naar(stop.Add(-13 * time.Minute))
	teLegeKamer, _, _ := nieuweKamer(s1)
	naar(stop.Add(-8 * time.Minute))
	legeKamer, _, _ := nieuweKamer(s1)
	linkPost(t, s1, "kort-code-een")
	busPost(t, s1, busID(bewijsA), bewijsA, "eerste")
	naar(stop.Add(-4 * time.Minute))
	linkPost(t, s1, "lang-code-twee")
	busPost(t, s1, busID(bewijsB), bewijsB, "tweede")
	naar(stop.Add(-3 * time.Minute))
	pairDo(t, s1, codeA, codeB)
	naar(stop.Add(-30 * time.Second))
	pairDo(t, s1, codeX, codeY)
	naar(stop)
	if err := d1.stopEnWacht(t); err != nil {
		t.Fatalf("de stop gaf %v, wil nil", err)
	}
	data, err := os.ReadFile(pad)
	if err != nil {
		t.Fatalf("geen overdracht: %v", err)
	}
	if o := leesOverdrachtV1(t, data); len(o.Koppelcodes) != 2 || len(o.Uitnodigingen) != 2 || len(o.Paren) != 2 || len(o.Kamers) != 5 {
		t.Fatalf("testopzet: bij de stop leefde alles, maar de overdracht heeft %d codes, %d uitnodigingen, %d paren en %d kamers",
			len(o.Koppelcodes), len(o.Uitnodigingen), len(o.Paren), len(o.Kamers))
	}

	naar(start)
	s2, _ := newTestServer(t, metOverdracht(pad, clk.now))
	sleutels := func(m map[string]bool) string {
		var l []string
		for k := range m {
			l = append(l, k)
		}
		sort.Strings(l)
		return strings.Join(l, " ")
	}
	s2.mu.Lock()
	codes, bussen, paren, kamers := map[string]bool{}, map[string]bool{}, map[string]bool{}, map[string]bool{}
	for k := range s2.links {
		codes[k] = true
	}
	for k := range s2.buses {
		bussen[k] = true
	}
	for k := range s2.pending {
		paren[k] = true
	}
	for k := range s2.rooms {
		kamers[k] = true
	}
	s2.mu.Unlock()
	for _, g := range []struct {
		wat       string
		got, want string
	}{
		{"koppelcodes", sleutels(codes), "lang-code-twee"},
		{"uitnodigingen", sleutels(bussen), busID(bewijsB)},
		{"paren", sleutels(paren), codeX + "|" + codeY},
		{"kamers", sleutels(kamers), sleutels(map[string]bool{stilPotje: true, legeKamer: true})},
	} {
		if g.got != g.want {
			t.Errorf("%s na de start: %q, wil %q", g.wat, g.got, g.want)
		}
	}
	for naam, id := range map[string]string{"het potje van 48 uur oud": teOud, "het potje dat 12 uur stil was": teStil, "de kamer zonder potje": teLegeKamer} {
		if kamers[id] {
			t.Errorf("%s verliep tussen stop en start, en is toch geladen", naam)
		}
	}
}

func onleesbareOverdracht(t *testing.T, schrijf func(pad string)) {
	t.Helper()
	boek := vangLog(t)
	pad := filepath.Join(t.TempDir(), "overdracht.json")
	schrijf(pad)
	s, _ := startOp(t, pad)
	zelfdeTafels(t, "na de start", tafelsVan(s), tafels{})
	scrape(t, s).wil(t, leesFout, 1)
	if bestaat(pad) {
		t.Errorf("de overdracht die niet te lezen is, staat er nog")
	}
	if strings.TrimSpace(boek.String()) == "" {
		t.Errorf("de log zegt niet waarom de overdracht niet geladen is")
	}
}

func TestHandoverUnreadable(t *testing.T) {
	fixtuur, err := os.ReadFile(fixtuurV1)
	if err != nil {
		t.Fatal(err)
	}
	for _, g := range []struct{ naam, inhoud string }{
		{"geen json", "{kapot"},
		{"leeg", ""},
		{"tekst na het object", string(fixtuur) + "{}"},
	} {
		t.Run(g.naam, func(t *testing.T) {
			onleesbareOverdracht(t, func(pad string) { schrijfBestand(t, pad, g.inhoud) })
		})
	}
}

func TestHandoverUnknownVersion(t *testing.T) {
	for _, g := range []struct {
		naam string
		pas  func(m map[string]any)
	}{
		{"een nieuwere versie, zoals na een rollback", func(m map[string]any) { m["versie"] = 2 }},
		{"versie 0", func(m map[string]any) { m["versie"] = 0 }},
		{"geen versie", func(m map[string]any) { delete(m, "versie") }},
	} {
		t.Run(g.naam, func(t *testing.T) {
			onleesbareOverdracht(t, func(pad string) { fixtuurOp(t, pad, g.pas) })
		})
	}
}

func TestHandoverUnknownField(t *testing.T) {
	for _, g := range []struct {
		naam string
		pas  func(m map[string]any)
	}{
		{"in het object", func(m map[string]any) { m["extra"] = true }},
		{"in een koppelcode", func(m map[string]any) { eersteIn(m, "koppelcodes")["extra"] = true }},
		{"in een kamer", func(m map[string]any) { eersteIn(m, "kamers")["extra"] = true }},
		{"in een paar", func(m map[string]any) { eersteIn(m, "paren")["extra"] = true }},
		{"in een uitnodiging", func(m map[string]any) { eersteIn(m, "uitnodigingen")["extra"] = true }},
	} {
		t.Run(g.naam, func(t *testing.T) {
			onleesbareOverdracht(t, func(pad string) { fixtuurOp(t, pad, g.pas) })
		})
	}
}

func TestHandoverDropsInvalidEntry(t *testing.T) {
	const tot = "2026-12-29T12:09:00Z"
	goedeToken, andereToken := "Cc3dDd4eEe5fFf6gGg7hHh", "Jj8kKk9lLl0mMm1nNn2oOo"
	koppelcode := func(code, inhoud string) map[string]any {
		return map[string]any{"code": code, "inhoud": inhoud, "tot": tot}
	}
	kamer := func(id, stoel0, stoel1 string) map[string]any {
		return map[string]any{"id": id, "stoelen": []any{stoel0, stoel1}, "gemaakt": "2026-12-29T11:59:00Z",
			"verlaten": "2026-12-29T11:59:00Z", "verbonden": []any{false, false}}
	}
	paar := func(sleutel, richting, kamer, stoelA, stoelB string) map[string]any {
		return map[string]any{"sleutel": sleutel, "richting": richting, "tot": "2026-12-29T12:04:00Z",
			"kamer": kamer, "stoelA": stoelA, "stoelB": stoelB}
	}
	uitnodiging := func(adres, inhoud string) map[string]any {
		return map[string]any{"adres": adres, "inhoud": inhoud, "tot": tot}
	}
	kamerOp := func(gemaakt, verlaten string) map[string]any {
		k := kamer("Kk1lLl2mMm3nNn4oOo5pPp", goedeToken, andereToken)
		k["gemaakt"], k["verlaten"] = gemaakt, verlaten
		return k
	}
	kamerMet := func(veld string, waarden ...any) map[string]any {
		k := kamer("Kk1lLl2mMm3nNn4oOo5pPp", goedeToken, andereToken)
		k[veld] = waarden
		return k
	}
	// de gematchte koppeling van de fixture wijst naar deze kamer, met de stoelen in deze volgorde
	const fixtuurKamer, fixtuurStoel0, fixtuurStoel1 = "Bv8nC3xZ6mQw1eRt4yUi7o", "Pk2jH5gF8dSa0lZx3cVb6n", "Mq9wE2rT5yUi8oPa1sDf4g"
	lo, hi := "Cc3dDd4eEe5fFf6g", "Rr7sSs8tTt9uUu0v"
	adres := busID("nog-een-bewijs-0123456789")

	for _, g := range []struct {
		naam, lijst string
		fout        map[string]any
	}{
		{"een koppelcode die codeRe weigert", "koppelcodes", koppelcode("Aap Noot", "x")},
		{"een te korte koppelcode", "koppelcodes", koppelcode("ab", "x")},
		{"een koppelcode zonder credentials", "koppelcodes", koppelcode("kat-vis-boom-lamp", "")},
		{"credentials boven maxPayload", "koppelcodes", koppelcode("kat-vis-boom-lamp", strings.Repeat("x", maxPayload+1))},
		{"een kamer-id dat idRe weigert", "kamers", kamer("kort", goedeToken, andereToken)},
		{"een kamer-id met een pad erin", "kamers", kamer("../../etc/passwd", goedeToken, andereToken)},
		{"een kamer zonder tweede stoel", "kamers", kamer("Kk1lLl2mMm3nNn4oOo5pPp", goedeToken, "")},
		{"een stoeltoken dat idRe weigert", "kamers", kamer("Kk1lLl2mMm3nNn4oOo5pPp", "met spatie erin", andereToken)},
		{"een sleutel zonder streep", "paren", paar(lo+hi, lo, "", "", "")},
		{"een helft die idRe weigert", "paren", paar("Aa1|"+hi, hi, "", "", "")},
		{"helften in de verkeerde volgorde", "paren", paar(hi+"|"+lo, lo, "", "", "")},
		{"twee dezelfde helften", "paren", paar(lo+"|"+lo, lo, "", "", "")},
		{"een richting die geen van de helften is", "paren", paar(lo+"|"+hi, "Zz9yYy8xXx7wWw6v", "", "", "")},
		{"een match zonder stoel voor de ander", "paren", paar(lo+"|"+hi, lo, "Kk1lLl2mMm3nNn4oOo5pPp", goedeToken, "")},
		{"een match met een kamer-id dat idRe weigert", "paren", paar(lo+"|"+hi, lo, "kort", goedeToken, andereToken)},
		{"een adres in hoofdletters", "uitnodigingen", uitnodiging(strings.ToUpper(adres), "x")},
		{"een te kort adres", "uitnodigingen", uitnodiging(adres[:63], "x")},
		{"een uitnodiging zonder briefje", "uitnodigingen", uitnodiging(adres, "")},
		{"een briefje boven maxBusBlob", "uitnodigingen", uitnodiging(adres, strings.Repeat("x", maxBusBlob+1))},
		// de klok van de test is 12:00:30: een verzoek van nu verloopt hoogstens om 12:10:30, een paar om 12:05:30
		{"een koppelcode die later verloopt dan een verzoek kan", "koppelcodes", map[string]any{"code": "kat-vis-boom-lamp", "inhoud": "x", "tot": "2026-12-29T12:10:31Z"}},
		{"een uitnodiging die later verloopt dan een verzoek kan", "uitnodigingen", map[string]any{"adres": adres, "inhoud": "x", "tot": "2026-12-29T12:10:31Z"}},
		{"een paar dat later verloopt dan een verzoek kan", "paren", map[string]any{"sleutel": lo + "|" + hi, "richting": lo, "tot": "2026-12-29T12:05:31Z",
			"kamer": "", "stoelA": "", "stoelB": ""}},
		{"een kamer die na nu gemaakt is", "kamers", kamerOp("2026-12-29T12:00:31Z", "2026-12-29T12:00:31Z")},
		{"een kamer die na nu verlaten is", "kamers", kamerOp("2026-12-29T11:59:00Z", "2026-12-29T12:00:31Z")},
		{"een kamer die verlaten is voor hij gemaakt werd", "kamers", kamerOp("2026-12-29T11:59:30Z", "2026-12-29T11:59:00Z")},
		{"een kamer met twee dezelfde stoelen", "kamers", kamer("Kk1lLl2mMm3nNn4oOo5pPp", goedeToken, goedeToken)},
		{"een tweede koppelcode met dezelfde code", "koppelcodes", koppelcode("aap-noot-mies-wim", "andere-credentials")},
		{"een tweede kamer met hetzelfde id", "kamers", kamer("q7Wm2kRtX0bN9vLc4pHs8A", goedeToken, andereToken)},
		{"een tweede paar met dezelfde sleutel", "paren", paar("Aq1sWd2eFr3gTh4yJu5kLo|Zx9cVb8nMm7lKj6hGf5dSa", "Zx9cVb8nMm7lKj6hGf5dSa", "", "", "")},
		{"een tweede uitnodiging op hetzelfde adres", "uitnodigingen", uitnodiging("95bb5b51dd8b0878b6148d102c09bc8914c61ce54250f83a10e41f0176e534ab", "een-ander-briefje")},
		{"een kamer met drie stoelen", "kamers", kamerMet("stoelen", goedeToken, andereToken, "Ss1tTt2uUu3vVv4wWw5xXx")},
		{"een kamer met één stoel", "kamers", kamerMet("stoelen", goedeToken)},
		{"een kamer met drie keer verbonden", "kamers", kamerMet("verbonden", false, false, false)},
		{"een kamer met één keer verbonden", "kamers", kamerMet("verbonden", false)},
		{"een match met de stoelen van zijn kamer omgedraaid", "paren", paar(lo+"|"+hi, lo, fixtuurKamer, fixtuurStoel1, fixtuurStoel0)},
		{"een match met een stoel van een andere kamer", "paren", paar(lo+"|"+hi, lo, fixtuurKamer, fixtuurStoel0, "Lr6sT9uB4eWq7nMz0aJd3g")},
	} {
		t.Run(g.naam, func(t *testing.T) {
			pad := filepath.Join(t.TempDir(), "overdracht.json")
			fixtuurOp(t, pad, func(m map[string]any) { m[g.lijst] = append(lijstIn(m, g.lijst), g.fout) })
			s, _ := startOp(t, pad)
			zelfdeTafels(t, "zonder de entry die geen verzoek kon maken", tafelsVan(s), fixtuurTafels)
			scrape(t, s).wil(t, leesFout, 0)
		})
	}

	// zoals evictRoomLocked een koppeling achterlaat waarvan de kamer weg is
	t.Run("een match waarvan de kamer er niet is, blijft", func(t *testing.T) {
		const zonderKamer = "Ww1xXx2yYy3zZz4aAa5bBb"
		pad := filepath.Join(t.TempDir(), "overdracht.json")
		fixtuurOp(t, pad, func(m map[string]any) {
			m["paren"] = append(lijstIn(m, "paren"), paar(lo+"|"+hi, lo, zonderKamer, goedeToken, andereToken))
		})
		s, _ := startOp(t, pad)
		want := fixtuurTafels
		want.paren = append(slices.Clone(want.paren),
			paarRegel(lo+"|"+hi, lo, time.Date(2026, 12, 29, 12, 4, 0, 0, time.UTC), zonderKamer, goedeToken, andereToken))
		zelfdeTafels(t, "met de koppeling zonder kamer", tafelsVan(s), want.gesorteerd())
		scrape(t, s).wil(t, leesFout, 0)
	})
}

func TestStopWriteFails(t *testing.T) {
	boek := vangLog(t)
	run := filepath.Join(t.TempDir(), "run")
	if err := os.Mkdir(run, 0o700); err != nil {
		t.Fatal(err)
	}
	s, d, _, _ := eersteServer(t, func(c *config) { c.overdracht = filepath.Join(run, "overdracht.json") })
	if c := linkPost(t, s, "aap-noot-mies-wim"); c != 204 {
		t.Fatalf("testopzet: %d", c)
	}
	// waar de overdracht moet komen, staat nu een bestand in plaats van een map
	if err := os.Remove(run); err != nil {
		t.Fatal(err)
	}
	schrijfBestand(t, run, "geen map")
	if err := d.stopEnWacht(t); err != nil {
		t.Errorf("de stop gaf %v, wil nil: ook zonder overdracht stopt de server gewoon", err)
	}
	if !strings.Contains(boek.String(), "overdracht") {
		t.Errorf("de log zegt niet dat de overdracht mislukte: %q", boek.String())
	}
}

func TestStopDoesNotWaitPastTheLimit(t *testing.T) {
	s, d, pad, _ := eersteServer(t, func(c *config) {
		c.redeemDelay = 3 * time.Second
		c.stopWacht = 200 * time.Millisecond
	})
	go func() {
		vraag(d.url, "POST", "/v1/link", map[string]string{"code": "aap-noot-mies-wim", "payload": "geheime-credentials"})
	}()
	wachtTot(t, "het verzoek bereikte de server", func() bool { return len(s.linkC) == 1 })
	begin := time.Now()
	if err := d.stopEnWacht(t); err != nil {
		t.Errorf("de stop gaf %v, wil nil", err)
	}
	if duur := time.Since(begin); duur > 2*time.Second {
		t.Errorf("de stop wachtte %v op een verzoek dat langer liep dan stopWacht", duur)
	}
	if !bestaat(pad) {
		t.Errorf("geen overdracht na een stop die een verzoek afkapte")
	}
}

func TestHandoverFixtureV1(t *testing.T) {
	data, err := os.ReadFile(fixtuurV1)
	if err != nil {
		t.Fatal(err)
	}
	o := leesOverdrachtV1(t, data)
	if o.Versie != 1 || tijdTekst(o.Geschreven) != "2026-12-29T12:00:00Z" {
		t.Errorf("versie %d, geschreven %s", o.Versie, tijdTekst(o.Geschreven))
	}
	zelfdeTafels(t, "de typen van versie 1 lezen de fixture", tafelsUit(o), fixtuurTafels)
	for _, tot := range []time.Time{o.Koppelcodes[0].Tot, o.Paren[0].Tot, o.Paren[1].Tot, o.Uitnodigingen[0].Tot} {
		if !fixtuurKlok.Before(tot) {
			t.Fatalf("testopzet: de klok van de test %s staat niet voor %s", tijdTekst(fixtuurKlok), tijdTekst(tot))
		}
	}

	pad := filepath.Join(t.TempDir(), "overdracht.json")
	fixtuurOp(t, pad, nil)
	s, _ := startOp(t, pad)
	zelfdeTafels(t, "de fixture geladen", tafelsVan(s), fixtuurTafels)
	s.mu.Lock()
	for id, r := range s.rooms {
		if r.occupied() {
			t.Errorf("kamer %s: een stoel telt als verbonden", id)
		}
	}
	s.mu.Unlock()
}

func TestCapacityIsTheSettings(t *testing.T) {
	capaciteit := func(t *testing.T, s *server, want map[string]float64) {
		t.Helper()
		m := scrape(t, s)
		for tabel, n := range want {
			m.wil(t, meetSleutel("schaakheld_capacity", "table", tabel), n)
		}
	}
	t.Run("zonder instelling de standaard", func(t *testing.T) {
		s, err := newServer(config{dataDir: t.TempDir()})
		if err != nil {
			t.Fatal(err)
		}
		capaciteit(t, s, map[string]float64{"rooms": 1024, "websockets": 2048, "pending": 1024, "buses": 8192,
			"potjes": 16384, "accounts": 65536, "links": 8192})
	})
	t.Run("de instellingen", func(t *testing.T) {
		s, _ := newTestServer(t, func(c *config) {
			c.maxRooms, c.maxWs, c.maxPending, c.maxBuses, c.maxPotjes, c.maxAccounts, c.maxLinks = 3, 4, 5, 6, 7, 8, 9
		})
		capaciteit(t, s, map[string]float64{"rooms": 3, "websockets": 4, "pending": 5, "buses": 6, "potjes": 7, "accounts": 8, "links": 9})
	})
	t.Run("een kleine instelling vult de tabel", func(t *testing.T) {
		s, _ := newTestServer(t, func(c *config) { c.maxRooms, c.maxWs, c.maxPending, c.maxBuses, c.maxPotjes = 2, 1, 2, 2, 2 })
		nieuweKamer(s)
		nieuweKamer(s)
		if c := do(t, s, "POST", "/v1/room", "", nil).Code; c != 429 {
			t.Errorf("een derde kamer bij twee verse: %d, wil 429", c)
		}
		s.wsActive.Store(1)
		if c := do(t, s, "GET", "/v1/room/ws", "", nil).Code; c != 429 {
			t.Errorf("een tweede websocket bij een grens van een: %d, wil 429", c)
		}
		s.wsActive.Store(0)
		for i := 0; i < 3; i++ {
			pairDo(t, s, fmt.Sprintf("mijn-%08d", i), fmt.Sprintf("hun-%09d", i))
		}
		for i := 0; i < 2; i++ {
			b := fmt.Sprintf("vulling-%04d-0123456789abcdef", i)
			if c := busPost(t, s, busID(b), b, "x"); c != 204 {
				t.Errorf("uitnodiging %d: %d, wil 204", i, c)
			}
		}
		if c := busPost(t, s, busID(bewijsA), bewijsA, "x"); c != 429 {
			t.Errorf("een derde uitnodiging: %d, wil 429", c)
		}
		for i := 0; i < 3; i++ {
			b, id := potjeBus(fmt.Sprintf("v%04d", i))
			schrijfPotje(s, b, id, "x")
		}
		m := scrape(t, s)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "pending"), 2)
		m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "pending"), 1)
		m.wil(t, meetSleutel("schaakheld_entries", "table", "potjes"), 2)
		m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "potjes"), 0)
		m.wil(t, meetSleutel("schaakheld_full_total", "table", "potjes"), 1)
	})
}

func TestHandoverAboveLimitKeepsEntries(t *testing.T) {
	pad := filepath.Join(t.TempDir(), "overdracht.json")
	extraAdres := busID("nog-een-bewijs-0123456789")
	fixtuurOp(t, pad, func(m map[string]any) {
		m["koppelcodes"] = append(lijstIn(m, "koppelcodes"), map[string]any{"code": "kat-vis-boom-lamp", "inhoud": "nog-een", "tot": "2026-12-29T12:09:00Z"})
		m["uitnodigingen"] = append(lijstIn(m, "uitnodigingen"), map[string]any{"adres": extraAdres, "inhoud": "nog-een", "tot": "2026-12-29T12:09:00Z"})
	})
	s, klok := startOp(t, pad, func(c *config) { c.maxLinks, c.maxRooms, c.maxPending, c.maxBuses = 1, 1, 1, 1 })
	tf := tafelsVan(s)
	if len(tf.koppelcodes) != 2 || len(tf.kamers) != 2 || len(tf.paren) != 2 || len(tf.uitnodigingen) != 2 {
		t.Errorf("boven een grens van een: %d codes, %d kamers, %d paren, %d uitnodigingen; wil van elk alle twee",
			len(tf.koppelcodes), len(tf.kamers), len(tf.paren), len(tf.uitnodigingen))
	}
	m := scrape(t, s)
	for _, tabel := range meetWeg {
		m.wil(t, meetSleutel("schaakheld_evictions_total", "table", tabel), 0)
	}
	if c := linkPost(t, s, "boom-roos-vis-vuur"); c != 429 {
		t.Errorf("een nieuwe koppelcode boven de grens: %d, wil 429", c)
	}
	if c := busPost(t, s, busID(bewijsA), bewijsA, "x"); c != 429 {
		t.Errorf("een nieuwe uitnodiging boven de grens: %d, wil 429", c)
	}
	// kamers en koppelingen maken plaats zoals in elke volle tabel: de lege kamer zonder potje en de oudste koppeling wijken
	if c := do(t, s, "POST", "/v1/room", "", nil).Code; c != 200 {
		t.Errorf("een nieuwe kamer boven de grens: %d, wil 200", c)
	}
	if c := pairDo(t, s, "nieuw-mijn-0123", "nieuw-hun-01234").Code; c != 204 {
		t.Errorf("een nieuwe koppeling boven de grens: %d, wil 204", c)
	}
	s.mu.Lock()
	_, potjeBlijft := s.rooms["q7Wm2kRtX0bN9vLc4pHs8A"]
	_, zonderPotjeBlijft := s.rooms["Bv8nC3xZ6mQw1eRt4yUi7o"]
	_, jongsteBlijft := s.pending["Gk4tWq9zLm2xVb7nRc5yHs|Tz6wQe3rYu9iOp2aSd5fGh"]
	_, oudsteBlijft := s.pending["Aq1sWd2eFr3gTh4yJu5kLo|Zx9cVb8nMm7lKj6hGf5dSa"]
	kamers, paren := len(s.rooms), len(s.pending)
	s.mu.Unlock()
	if kamers != 2 || !potjeBlijft || zonderPotjeBlijft {
		t.Errorf("na een nieuwe kamer: %d kamers, het potje %v, de kamer zonder potje %v; wil 2, het potje blijft en de kamer zonder potje wijkt",
			kamers, potjeBlijft, zonderPotjeBlijft)
	}
	if paren != 2 || !jongsteBlijft || oudsteBlijft {
		t.Errorf("na een nieuwe koppeling: %d koppelingen, de jongste %v, de oudste %v; wil 2, de jongste blijft en de oudste wijkt",
			paren, jongsteBlijft, oudsteBlijft)
	}
	m = scrape(t, s)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "rooms"), 1)
	m.wil(t, meetSleutel("schaakheld_evictions_total", "table", "pending"), 1)
	klok.advance(10 * time.Minute)
	if c := linkPost(t, s, "boom-roos-vis-vuur"); c != 204 {
		t.Errorf("een nieuwe koppelcode nadat de geladen verliepen: %d, wil 204", c)
	}
	if c := busPost(t, s, busID(bewijsA), bewijsA, "x"); c != 204 {
		t.Errorf("een nieuwe uitnodiging nadat de geladen verliepen: %d, wil 204", c)
	}
}

func TestSystemdListenerNames(t *testing.T) {
	const eigen = 4242
	omgeving := func(kv ...string) func(string) string {
		m := map[string]string{}
		for i := 0; i < len(kv); i += 2 {
			m[kv[i]] = kv[i+1]
		}
		return func(k string) string { return m[k] }
	}
	systemd := func(pid, fds, namen string) func(string) string {
		return omgeving("LISTEN_PID", pid, "LISTEN_FDS", fds, "LISTEN_FDNAMES", namen)
	}
	for _, g := range []struct {
		naam string
		env  func(string) string
		want map[string]int
	}{
		{"zonder systemd", omgeving(), nil},
		{"app en metrics", systemd("4242", "2", "app:metrics"), map[string]int{"app": 3, "metrics": 4}},
		{"de namen in de andere volgorde", systemd("4242", "2", "metrics:app"), map[string]int{"metrics": 3, "app": 4}},
		{"alleen app", systemd("4242", "1", "app"), map[string]int{"app": 3}},
		{"de sockets zijn voor een ander proces", systemd("4243", "2", "app:metrics"), nil},
		{"zonder LISTEN_PID", omgeving("LISTEN_FDS", "2", "LISTEN_FDNAMES", "app:metrics"), nil},
	} {
		got, err := systemdSockets(g.env, eigen)
		zelfde := err == nil && len(got) == len(g.want)
		for k, v := range g.want {
			if n, ok := got[k]; !ok || n != v {
				zelfde = false
			}
		}
		if !zelfde {
			t.Errorf("%s: %v, %v; wil %v zonder fout", g.naam, got, err, g.want)
		}
	}
	for _, g := range []struct {
		naam string
		env  func(string) string
	}{
		{"LISTEN_FDS is geen getal", systemd("4242", "twee", "app:metrics")},
		{"LISTEN_FDS is negatief", systemd("4242", "-1", "")},
		{"LISTEN_PID is geen getal", systemd("vier", "2", "app:metrics")},
		{"minder namen dan sockets", systemd("4242", "2", "app")},
		{"meer namen dan sockets", systemd("4242", "1", "app:metrics")},
		{"sockets zonder namen", systemd("4242", "2", "")},
		{"een naam twee keer", systemd("4242", "2", "app:app")},
	} {
		if got, err := systemdSockets(g.env, eigen); err == nil {
			t.Errorf("%s: %v zonder fout, wil een fout", g.naam, got)
		}
	}
}

// de stilte van een kamer na een herstart telt vanaf het vertrek dat de overdracht kent, niet vanaf nul
func TestHandoverKamerStilteTeltVanafVerlaten(t *testing.T) {
	s1, d1, pad, clk := eersteServer(t)
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	room, host, gast := nieuweKamer(s1)
	c, _ := wsAan(t, ctx, d1.url, room, host)
	vertrek(t, s1, room, host, c)
	cg, _ := wsAan(t, ctx, d1.url, room, gast)
	clk.advance(time.Hour)
	vertrek(t, s1, room, gast, cg)
	verlaten := clk.now()
	clk.advance(2 * time.Hour)
	s2, _ := herstart(t, d1, pad, clk)
	s2.mu.Lock()
	r := s2.rooms[room]
	s2.mu.Unlock()
	if r == nil {
		t.Fatal("de kamer is niet geladen")
	}
	if got := time.Unix(0, r.bericht.Load()); !got.Equal(verlaten) {
		t.Fatalf("laatste bericht na laden %s, wil het vertrek %s", got, verlaten)
	}
}
