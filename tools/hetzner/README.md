# SchaakHeld op een Hetzner-server

De server (koppelcodes, profiel-sync, de relay van de kamers) draait op een
Hetzner Cloud CX23 met Debian 13. Alles wat op de machine staat komt uit deze
map: elke uitrol zet de gecommitte binary en alle bestanden uit `bestanden/`
neer. Met de hand staan er alleen het token in de sleutelhanger van de Mac en
de DNS-records.

## Wat er draait

- `schaakheld` (systemd, eigen gebruiker, dezelfde afscherming als op de
  homelab) op `127.0.0.1:8484`, de metrics op `127.0.0.1:9484`.
- nginx op 80 en 443: certificaat van Let's Encrypt (certbot), HSTS, een
  limiet van gemiddeld 10 verzoeken per seconde per adres (uitschieters tot
  30, daarboven 429), en de relay met een uur de tijd per verbinding.
- `/metrics` (de server) en `/node-metrics` (node_exporter) alleen met
  `Authorization: Bearer <token>`; zonder token is het een gewone 404.
- CrowdSec leest de logs van nginx en ssh en blokkeert via nftables.
- Automatische beveiligingsupdates, met een herstart om 04:00 als dat moet.
- ssh alleen met sleutels. De firewall van Hetzner laat alleen 80, 443 en
  ping door; poort 22 gaat alleen open tijdens een uitrol, voor het adres van
  deze Mac.
- Dagelijkse reservekopieen door Hetzner (backups staan aan).

## Eenmalig

1. Maak een Hetzner-account en een project, en daarin een API-token met
   lees- en schrijfrechten (Security, API tokens).
2. Zet het token in de sleutelhanger van de Mac. Typ het niet in een
   commando; het vraagt er zelf om:

       security add-generic-password -s hcloud-schaakheld -a schaakheld -w

3. `tools/hetzner/maak.sh` maakt de sleutel, de twee vaste adressen, de
   firewall en de server, en drukt de twee adressen af. Opnieuw draaien maakt
   niets dubbel en verwijdert niets. Instellingen: `SCHAAK_SSH_SLEUTEL`
   (standaard `~/.ssh/id_ed25519.pub`), `SCHAAK_PLEK` (standaard `nbg1`),
   `SCHAAK_TYPE` (standaard `cx23`; een CAX is arm64 en werkt ook).
4. Zet bij je DNS een A-record en een AAAA-record met die adressen voor de
   naam van de server.
5. Rol uit; dat wacht zelf tot de eerste start van de machine klaar is:

       tools/hetzner/uitrol.sh NAAM

## Uitrollen

    tools/hetzner/uitrol.sh [--vuil] [NAAM...]

Weigert met niet-gecommitte wijzigingen in `server/` of `tools/hetzner/`
(`--vuil` staat ze toe), draait `go vet` en de Go-tests, bouwt voor de
architectuur van de machine, zet alles neer, herstart de service en controleert
dat de metrics de zojuist gebouwde commit melden en dat `https://NAAM/healthz`
`ok` zegt. De namen blijven bewaard in `/etc/schaakheld/namen`; zonder naam
gebruikt nginx een zelfondertekend certificaat. Een naam die (nog) niet naar
de machine wijst, wordt overgeslagen en genoemd.

Op een machine zonder Hetzner, zoals een Lima-VM, werkt
`SCHAAK_DOEL=user@host[:poort]` en blijft de firewall ongemoeid;
`SCHAAK_SSH_OPTIES` geeft extra ssh-opties mee.

## Rooktest

    node tools/hetzner/rook.mjs https://NAAM [--onveilig] [--met-profiel]

Controleert healthz, de CORS-origins, een koppelcode, een kamer met twee
websockets (ook na 70 seconden stilte) en dat `/metrics` zonder token 404 is.
`--onveilig` accepteert een zelfondertekend certificaat. `--met-profiel` zet
ook een profiel en leest het terug; dat neemt voorgoed een van de 64
accountplekken, dus gebruik het zuinig.

## ssh naar de machine

    tools/hetzner/ssh.sh [COMMANDO...]

Opent poort 22 voor het adres van deze Mac, draait het commando (zonder
commando een shell) en sluit de poort weer, ook bij een fout of Ctrl-C.

## De metrics lezen

Het token staat alleen op de machine, en je leest het zelf:

    tools/hetzner/ssh.sh cat /etc/schaakheld/metrics-token

Daarmee: `curl -H "Authorization: Bearer $TOKEN" https://NAAM/metrics` en
`.../node-metrics`.

## De data van de homelab overzetten

Bij de echte verhuizing stop je eerst met de hand de service op de homelab;
bij een oefening blijft hij draaien. Dan:

    tools/hetzner/data-overzetten.sh --ja

Dat haalt `/var/lib/schaakheld` van de homelab binnen, stopt de service hier,
maakt de map leeg, zet de kopie erin, start de service weer en drukt het
aantal accounts af. Wat alleen op de machine stond (de profielen van een
rooktest, oefenpotjes) is daarna weg.

## Als de machine niet meer bereikbaar is

Poort 22 is alleen open tijdens `uitrol.sh`, `ssh.sh` en `data-overzetten.sh`.
Is ssh stuk, dan is de console van de server in de Hetzner Cloud Console de
noodingang (of de rescue-modus).

De twee vaste adressen en de server staan op "niet verwijderen" (`maak.sh`
zet dat elke keer opnieuw). Wil je de server echt verwijderen, haal dan eerst
zijn bescherming weg (`hcloud server disable-protection schaak delete rebuild`);
de adressen blijven dan bestaan. Een kapotte machine bouw je opnieuw op door
hem te verwijderen, `maak.sh` te draaien en uit te rollen; de data komt dan uit
de reservekopie of van de homelab.
