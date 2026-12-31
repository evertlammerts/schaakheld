// SchaakHeld-server: koppelcodes en profiel-sync (endpoints 1-3 uit het
// multiplayer-memo). Draait als statische binary, achter nginx op de
// Hetzner-machine (die doet TLS en logging). Later ook als Nanos-unikernel.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
)

func main() {
	addr := flag.String("addr", ":8484", "listen-adres, als systemd geen socket app doorgeeft")
	data := flag.String("data", "./data", "map voor profielblobs")
	origin := flag.String("origin", standaardOrigins, "toegestane origins voor CORS en de relay, met komma's ertussen")
	delay := flag.Duration("delay", defaultDelay, "vaste vertraging op inwissel-antwoorden")
	slots := flag.Int("redeem-slots", defaultSlots, "max gelijktijdige inwisselpogingen")
	maxLinks := flag.Int("max-links", defaultMaxLinks, "max openstaande koppelcodes")
	maxAccounts := flag.Int("max-accounts", defaultMaxAccounts, "max profielen op schijf")
	maxRooms := flag.Int("max-rooms", defaultMaxRooms, "max kamers tegelijk")
	maxWs := flag.Int("max-ws", defaultMaxWs, "max websocket-verbindingen tegelijk")
	maxPending := flag.Int("max-pending", defaultMaxPending, "max koppelingen met woordcodes tegelijk")
	maxBuses := flag.Int("max-buses", defaultMaxBuses, "max uitnodigingen tegelijk")
	maxPotjes := flag.Int("max-potjes", defaultMaxPotjes, "max staten van een paar")
	maxVerhuis := flag.Int("max-verhuis", defaultMaxVerhuis, "max verhuisdozen tegelijk")
	metricsAddr := flag.String("metrics-addr", "", "adres voor GET /metrics, als systemd geen socket metrics doorgeeft; leeg is geen metrics")
	overdracht := flag.String("overdracht", "", "bestand waarin een stop de kamers, koppelingen, uitnodigingen en koppelcodes aan de volgende start doorgeeft; leeg is geen overdracht")
	stopWacht := flag.Duration("stop-wacht", defaultStopWacht, "hoe lang een stop op lopende verzoeken wacht")
	flag.Parse()
	origins, err := leesOrigins(*origin)
	if err != nil {
		log.Fatal(err)
	}
	if linkTabelTeKlein(*delay, *slots, *maxLinks) {
		log.Printf("waarschuwing: met -delay %v en -redeem-slots %d houdt een spuiter -max-links %d vol; een echt kind krijgt dan 429 op zijn koppelcode",
			*delay, *slots, *maxLinks)
	}
	if kamerTabelTeKlein(*delay, *slots, *maxRooms) {
		log.Printf("waarschuwing: met -delay %v en -redeem-slots %d kunnen er in %v meer dan %d kamers bijkomen; een vloed van nieuwe kamers geeft dan iedereen 429",
			*delay, *slots, evictMinAge, *maxRooms)
	}

	if busTabelTeKlein(*delay, *slots, *maxBuses) {
		log.Printf("waarschuwing: met -delay %v en -redeem-slots %d kan een spuiter -max-buses %d binnen %v vol zetten; een echte uitnodiging krijgt dan 429",
			*delay, *slots, *maxBuses, busTTL)
	}

	// eerst de sockets, dan de overdracht: een start die niet kan luisteren, laat het bestand staan
	app, metrics, err := luisteraars(*addr, *metricsAddr)
	if err != nil {
		log.Fatal(err)
	}
	srv, err := newServer(config{
		dataDir:     *data,
		origins:     origins,
		redeemDelay: *delay,
		redeemSlots: *slots,
		maxLinks:    *maxLinks,
		maxAccounts: *maxAccounts,
		maxRooms:    *maxRooms,
		maxWs:       *maxWs,
		maxPending:  *maxPending,
		maxBuses:    *maxBuses,
		maxPotjes:   *maxPotjes,
		maxVerhuis:  *maxVerhuis,
		overdracht:  *overdracht,
		stopWacht:   *stopWacht,
	})
	if err != nil {
		log.Fatal(err)
	}
	if vrij, err := vrijeSchijfruimte(*data); err == nil && schijfTeKlein(vrij, *maxAccounts) {
		log.Printf("waarschuwing: onder %s is %d MB vrij, minder dan -max-accounts %d profielen van de grootste soort nodig hebben (%d MB)",
			*data, vrij>>20, *maxAccounts, uint64(*maxAccounts)*profielBytesMax>>20)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	log.Printf("schaakheld-server luistert op %s", app.Addr())
	if metrics != nil {
		log.Printf("metrics op %s", metrics.Addr())
	}
	if err := srv.serve(ctx, app, metrics); err != nil {
		log.Printf("schaakheld-server gestopt door een fout: %v", err)
		os.Exit(1)
	}
	log.Printf("schaakheld-server gestopt")
}

// luisteraars neemt de sockets van systemd als die er zijn, zodat ze over een
// herstart open blijven, en luistert anders zelf op addr en metricsAddr.
func luisteraars(addr, metricsAddr string) (app, metrics net.Listener, err error) {
	fds, err := systemdSockets(os.Getenv, os.Getpid())
	if err != nil {
		return nil, nil, err
	}
	if len(fds) == 0 {
		if app, err = net.Listen("tcp", addr); err != nil || metricsAddr == "" {
			return app, nil, err
		}
		metrics, err = net.Listen("tcp", metricsAddr)
		return app, metrics, err
	}
	fd, ok := fds["app"]
	if !ok {
		return nil, nil, errors.New("systemd gaf sockets, maar geen met de naam app")
	}
	if app, err = vanSystemd(fd, "app"); err != nil {
		return nil, nil, err
	}
	if fd, ok := fds["metrics"]; ok {
		metrics, err = vanSystemd(fd, "metrics")
	}
	return app, metrics, err
}

func vanSystemd(fd int, naam string) (net.Listener, error) {
	f := os.NewFile(uintptr(fd), naam)
	defer f.Close()
	l, err := net.FileListener(f)
	if err != nil {
		return nil, fmt.Errorf("de socket %s van systemd: %w", naam, err)
	}
	return l, nil
}

// systemdSockets leest uit de omgeving welke sockets systemd doorgaf: per
// naam uit LISTEN_FDNAMES het nummer van de descriptor. Geen sockets voor dit
// proces is geen fout.
func systemdSockets(getenv func(string) string, pid int) (map[string]int, error) {
	fdsTekst, pidTekst := getenv("LISTEN_FDS"), getenv("LISTEN_PID")
	if fdsTekst == "" || pidTekst == "" {
		return nil, nil
	}
	p, err := strconv.Atoi(pidTekst)
	if err != nil {
		return nil, fmt.Errorf("LISTEN_PID %q is geen getal", pidTekst)
	}
	if p != pid {
		return nil, nil
	}
	n, err := strconv.Atoi(fdsTekst)
	if err != nil || n < 0 {
		return nil, fmt.Errorf("LISTEN_FDS %q is geen aantal", fdsTekst)
	}
	var namen []string
	if t := getenv("LISTEN_FDNAMES"); t != "" {
		namen = strings.Split(t, ":")
	}
	if len(namen) != n {
		return nil, fmt.Errorf("%d namen in LISTEN_FDNAMES voor %d sockets", len(namen), n)
	}
	uit := make(map[string]int, n)
	for i, naam := range namen {
		if _, dubbel := uit[naam]; dubbel {
			return nil, fmt.Errorf("de naam %q staat twee keer in LISTEN_FDNAMES", naam)
		}
		// systemd geeft de sockets vanaf descriptor 3 (SD_LISTEN_FDS_START)
		uit[naam] = 3 + i
	}
	return uit, nil
}
