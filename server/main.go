// SchaakHeld-server: koppelcodes en profiel-sync (endpoints 1-3 uit het
// multiplayer-memo). Draait als statische binary, achter Traefik op de
// homelab (die doet TLS en logging). Later ook als Nanos-unikernel.
package main

import (
	"flag"
	"log"
	"net/http"
	"time"
)

func main() {
	addr := flag.String("addr", ":8484", "listen-adres")
	data := flag.String("data", "./data", "map voor profielblobs")
	origin := flag.String("origin", standaardOrigins, "toegestane origins voor CORS en de relay, met komma's ertussen")
	delay := flag.Duration("delay", defaultDelay, "vaste vertraging op inwissel-antwoorden")
	slots := flag.Int("redeem-slots", defaultSlots, "max gelijktijdige inwisselpogingen")
	maxLinks := flag.Int("max-links", defaultMaxLinks, "max openstaande koppelcodes")
	maxAccounts := flag.Int("max-accounts", 64, "max profielen op schijf")
	metricsAddr := flag.String("metrics-addr", "", "adres voor GET /metrics; leeg is geen metrics")
	flag.Parse()
	origins, err := leesOrigins(*origin)
	if err != nil {
		log.Fatal(err)
	}
	if linkTabelTeKlein(*delay, *slots, *maxLinks) {
		log.Printf("waarschuwing: met -delay %v en -redeem-slots %d houdt een spuiter -max-links %d vol; een echt kind krijgt dan 429 op zijn koppelcode",
			*delay, *slots, *maxLinks)
	}
	if kamerTabelTeKlein(*delay, *slots) {
		log.Printf("waarschuwing: met -delay %v en -redeem-slots %d kunnen er in %v meer dan %d kamers bijkomen; een vloed van nieuwe kamers geeft dan iedereen 429",
			*delay, *slots, evictMinAge, maxRooms)
	}

	srv, err := newServer(config{
		dataDir:     *data,
		origins:     origins,
		redeemDelay: *delay,
		redeemSlots: *slots,
		maxLinks:    *maxLinks,
		maxAccounts: *maxAccounts,
	})
	if err != nil {
		log.Fatal(err)
	}
	// ReadTimeout/WriteTimeout gelden voor gewone requests. Ze raken de
	// websocket-relay NIET: websocket.Accept hijackt de verbinding en zet
	// de deadlines terug op nul, dus een lang potje wordt hier niet na 30s
	// afgekapt. Niet "opschonen" naar een kortere timeout in de veronder-
	// stelling dat de relay meelift; dat breekt juist het samenspelen.
	s := &http.Server{
		Addr:              *addr,
		Handler:           srv,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
	}
	if *metricsAddr != "" {
		ms := &http.Server{
			Addr:              *metricsAddr,
			Handler:           srv.metricsHandler(),
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       30 * time.Second,
			WriteTimeout:      30 * time.Second,
		}
		go func() {
			log.Printf("metrics op %s", *metricsAddr)
			log.Fatal(ms.ListenAndServe())
		}()
	}
	log.Printf("schaakheld-server luistert op %s", *addr)
	log.Fatal(s.ListenAndServe())
}
